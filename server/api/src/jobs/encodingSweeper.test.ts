import { db } from 'src/lib/db'
import {
  getJobStatus,
  reconcileUploadTerminalResult,
} from 'src/lib/mediaEncoding'
import {
  post,
  refreshStatus as refreshPostStatus,
} from 'src/services/posts/posts'

import { sweepStuckUploads } from './encodingSweeper'

// Keep the module's top-level `new Queue`/`new IORedis` from opening a Redis connection;
// the sweep logic under test never touches them.
jest.mock('bullmq', () => ({ Queue: jest.fn(), Worker: jest.fn() }))
// The module attaches an 'error' listener to the connection at load, so the mock instance
// needs an .on().
// Stateful in-memory redis so the resume cursor persists across sweepStuckUploads() calls (the
// fairness mechanism). __store is exposed so beforeEach can reset it between tests.
jest.mock('ioredis', () => {
  const store: Record<string, string> = {}
  const IORedis = jest.fn(() => ({
    on: jest.fn(),
    get: jest.fn(async (key: string) => store[key] ?? null),
    set: jest.fn(async (key: string, value: string) => {
      store[key] = value
    }),
    del: jest.fn(async (key: string) => {
      delete store[key]
    }),
  }))
  ;(IORedis as unknown as { __store: Record<string, string> }).__store = store
  return IORedis
})

jest.mock('src/lib/db', () => ({
  db: { upload: { findMany: jest.fn(), updateMany: jest.fn() } },
}))
jest.mock('src/lib/mediaEncoding', () => ({
  getJobStatus: jest.fn(),
  reconcileUploadTerminalResult: jest.fn(),
}))
jest.mock('src/services/posts/posts', () => ({
  post: jest.fn(),
  refreshStatus: jest.fn(),
}))
jest.mock('src/services/tracks/tracks', () => ({
  track: jest.fn(),
  refreshStatus: jest.fn(),
}))
jest.mock('src/lib/logger', () => ({
  logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn() },
}))
jest.mock('src/lib/sentry', () => ({
  __esModule: true,
  default: { captureException: jest.fn() },
}))

const findMany = db.upload.findMany as jest.Mock
const updateMany = db.upload.updateMany as jest.Mock
const getJobStatusMock = getJobStatus as jest.Mock
const reconcileMock = reconcileUploadTerminalResult as jest.Mock
const postMock = post as jest.Mock
const refreshPostMock = refreshPostStatus as jest.Mock
const ioredisStore = (
  jest.requireMock('ioredis') as unknown as { __store: Record<string, string> }
).__store

const OLD = new Date('2020-01-01T00:00:00Z') // well past any SLA/max ceiling

const makeUpload = (overrides: Record<string, unknown> = {}) => ({
  id: 'u1',
  status: 'PROCESSING',
  postId: 'p1',
  trackId: null,
  createdAt: OLD,
  updatedAt: OLD,
  ...overrides,
})

describe('encodingSweeper.sweepStuckUploads', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    // Reset the persisted resume cursor so tests don't leak state to one another.
    Object.keys(ioredisStore).forEach((k) => delete ioredisStore[k])
    // Default: the row is still non-terminal, so a fail-write lands.
    updateMany.mockResolvedValue({ count: 1 })
    postMock.mockResolvedValue({ id: 'p1', status: 'PENDING' })
    // Single page by default (one query then the loop ends).
    findMany.mockResolvedValue([])
  })

  it('only scopes the query to non-terminal, non-deleted uploads', async () => {
    await sweepStuckUploads()

    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          deletedAt: null,
          status: { in: ['PENDING', 'PROCESSING'] },
        }),
      })
    )
  })

  it('recovers a stuck upload the service reports as SUCCEEDED', async () => {
    findMany.mockResolvedValueOnce([makeUpload()])
    getJobStatusMock.mockResolvedValue({
      jobId: 'u1',
      status: 'SUCCEEDED',
      manifest: {
        type: 'image',
        primary: { path: 'u1/x.webp', aspectRatio: 1 },
      },
    })
    reconcileMock.mockResolvedValue('PROCESSED')

    const summary = await sweepStuckUploads()

    expect(reconcileMock).toHaveBeenCalledWith(
      expect.objectContaining({ uploadId: 'u1' })
    )
    expect(summary.recovered).toBe(1)
    expect(summary.scanned).toBe(1)
    expect(updateMany).not.toHaveBeenCalled()
  })

  it('marks FAILED and refreshes the parent when the service reports FAILED', async () => {
    findMany.mockResolvedValueOnce([makeUpload()])
    getJobStatusMock.mockResolvedValue({
      jobId: 'u1',
      status: 'FAILED',
      error: 'boom',
      manifest: null,
    })
    reconcileMock.mockResolvedValue('FAILED')

    const summary = await sweepStuckUploads()

    expect(reconcileMock).toHaveBeenCalled()
    expect(summary.failed).toBe(1)
    // reconcile's setStatus(FAILED) doesn't fan out — the sweeper must refresh the parent.
    expect(postMock).toHaveBeenCalledWith({ id: 'p1' })
    expect(refreshPostMock).toHaveBeenCalled()
  })

  it('counts a reconcile NOOP as raced (a callback terminalized it first) and leaves the parent alone', async () => {
    // reconcile returns NOOP when its terminal compare-and-set matched zero rows — the upload went
    // terminal between our poll and the write. The sweep must not double-count it or touch the parent.
    findMany.mockResolvedValueOnce([makeUpload()])
    getJobStatusMock.mockResolvedValue({
      jobId: 'u1',
      status: 'SUCCEEDED',
      manifest: { type: 'image', primary: { path: 'u1/x.webp', aspectRatio: 1 } },
    })
    reconcileMock.mockResolvedValue('NOOP')

    const summary = await sweepStuckUploads()

    expect(summary.raced).toBe(1)
    expect(summary.recovered).toBe(0)
    expect(summary.failed).toBe(0)
    expect(refreshPostMock).not.toHaveBeenCalled()
  })

  it('conditionally fails (and refreshes the parent) when the service has no record', async () => {
    findMany.mockResolvedValueOnce([makeUpload()])
    getJobStatusMock.mockResolvedValue(null)

    const summary = await sweepStuckUploads()

    expect(updateMany).toHaveBeenCalledWith({
      where: { id: 'u1', status: { in: ['PENDING', 'PROCESSING'] } },
      data: { status: 'FAILED', error: 'encode job not found on service' },
    })
    expect(reconcileMock).not.toHaveBeenCalled()
    expect(refreshPostMock).toHaveBeenCalled()
    expect(summary.failed).toBe(1)
  })

  it('does NOT clobber a row that went terminal between poll and write (race)', async () => {
    findMany.mockResolvedValueOnce([makeUpload()])
    getJobStatusMock.mockResolvedValue(null)
    updateMany.mockResolvedValue({ count: 0 }) // a callback won the race first

    const summary = await sweepStuckUploads()

    expect(summary.failed).toBe(0)
    expect(summary.raced).toBe(1)
    expect(refreshPostMock).not.toHaveBeenCalled()
  })

  it('leaves a still-running job that is within the max ceiling', async () => {
    findMany.mockResolvedValueOnce([makeUpload({ updatedAt: new Date() })])
    getJobStatusMock.mockResolvedValue({ jobId: 'u1', status: 'RUNNING' })

    const summary = await sweepStuckUploads()

    expect(updateMany).not.toHaveBeenCalled()
    expect(reconcileMock).not.toHaveBeenCalled()
    expect(summary.pending).toBe(1)
  })

  it('fails a still-running job that has blown past the max ceiling', async () => {
    findMany.mockResolvedValueOnce([makeUpload({ updatedAt: OLD })])
    getJobStatusMock.mockResolvedValue({ jobId: 'u1', status: 'RUNNING' })

    const summary = await sweepStuckUploads()

    expect(updateMany).toHaveBeenCalledWith({
      where: { id: 'u1', status: { in: ['PENDING', 'PROCESSING'] } },
      data: { status: 'FAILED', error: expect.stringContaining('exceeded') },
    })
    expect(summary.failed).toBe(1)
  })

  it('pages through the whole stuck set so a full first page does not starve the rest', async () => {
    process.env.ENCODE_SWEEP_BATCH = '2'
    // A full first page (2 rows) then an empty page → the loop must query twice.
    findMany
      .mockResolvedValueOnce([
        makeUpload({ id: 'u1', updatedAt: new Date() }),
        makeUpload({ id: 'u2', updatedAt: new Date() }),
      ])
      .mockResolvedValueOnce([])
    getJobStatusMock.mockResolvedValue({ jobId: 'x', status: 'RUNNING' })

    const summary = await sweepStuckUploads()

    delete process.env.ENCODE_SWEEP_BATCH

    expect(findMany).toHaveBeenCalledTimes(2)
    // The second page advances a compound (createdAt, id) keyset past the first page's last
    // row (u2 @ OLD), including the same-createdAt tie-breaker on id.
    expect(findMany.mock.calls[1][0].where.AND).toEqual(
      expect.arrayContaining([
        {
          OR: [{ createdAt: { gt: OLD } }, { createdAt: OLD, id: { gt: 'u2' } }],
        },
      ])
    )
    expect(summary.scanned).toBe(2)
    expect(summary.pending).toBe(2)
  })

  it('advances a (createdAt, id) keyset so same-millisecond rows beyond a page are not skipped', async () => {
    process.env.ENCODE_SWEEP_BATCH = '2'
    const T = new Date('2021-05-05T05:05:05.000Z')
    // Three stuck uploads share the SAME millisecond createdAt across two pages; only id
    // distinguishes them. A createdAt-only `gt` cursor would skip 'c' after the first page.
    findMany
      .mockResolvedValueOnce([
        makeUpload({ id: 'a', createdAt: T, updatedAt: new Date() }),
        makeUpload({ id: 'b', createdAt: T, updatedAt: new Date() }),
      ])
      .mockResolvedValueOnce([
        makeUpload({ id: 'c', createdAt: T, updatedAt: new Date() }),
      ])
    getJobStatusMock.mockResolvedValue({ jobId: 'x', status: 'RUNNING' })

    const summary = await sweepStuckUploads()

    delete process.env.ENCODE_SWEEP_BATCH

    // The 2nd page keys off (createdAt, id) of row 'b' — the id tie-breaker keeps same-createdAt
    // rows in range — so 'c' is scanned, not skipped.
    expect(findMany.mock.calls[1][0].where.AND).toEqual(
      expect.arrayContaining([
        {
          OR: [{ createdAt: { gt: T } }, { createdAt: T, id: { gt: 'b' } }],
        },
      ])
    )
    expect(summary.scanned).toBe(3)
    expect(summary.pending).toBe(3)
  })

  it('counts a transient service error as errored without touching the upload, and keeps going', async () => {
    findMany.mockResolvedValueOnce([
      makeUpload({ id: 'u1' }),
      makeUpload({ id: 'u2' }),
    ])
    getJobStatusMock
      .mockRejectedValueOnce(new Error('service unreachable'))
      .mockResolvedValueOnce(null)

    const summary = await sweepStuckUploads()

    // First upload errored (left untouched); the sweep still processed the second.
    expect(summary.errored).toBe(1)
    expect(summary.failed).toBe(1)
    expect(updateMany).toHaveBeenCalledTimes(1)
    expect(updateMany).toHaveBeenCalledWith({
      where: { id: 'u2', status: { in: ['PENDING', 'PROCESSING'] } },
      data: { status: 'FAILED', error: 'encode job not found on service' },
    })
  })

  it('resumes across runs so a backlog beyond max-scan is eventually fully covered', async () => {
    // Regression: with the cursor reset every run, a capped run rescans the same
    // oldest prefix and rows past the cap starve. Persisting the cursor round-robins the windows.
    process.env.ENCODE_SWEEP_MAX_SCAN = '2'
    process.env.ENCODE_SWEEP_BATCH = '2'
    // 4 stuck rows with distinct createdAt, all still RUNNING (stay nonterminal across runs).
    const backlog = ['a', 'b', 'c', 'd'].map((id, i) =>
      makeUpload({
        id,
        createdAt: new Date(2021, 0, 1, 0, 0, i),
        updatedAt: new Date(),
      })
    )
    // findMany honors the (createdAt, id) keyset cursor built into where.AND.
    findMany.mockImplementation(async ({ where, take }) => {
      const keyset = (where.AND || []).find(
        (c: { OR?: Array<{ createdAt?: { gt?: Date } }> }) =>
          c?.OR?.[0]?.createdAt?.gt
      )
      let rows = backlog
      if (keyset) {
        const gt = keyset.OR[0].createdAt.gt
        rows = backlog.filter((r) => r.createdAt.getTime() > gt.getTime())
      }
      return rows.slice(0, take)
    })
    getJobStatusMock.mockResolvedValue({ jobId: 'x', status: 'RUNNING' })

    // Run 1: scans the oldest 2 (a, b), hits the max-scan cap, persists a cursor.
    const run1 = await sweepStuckUploads()
    expect(run1.scanned).toBe(2)
    expect(getJobStatusMock.mock.calls.map((c) => c[0])).toEqual(['a', 'b'])

    getJobStatusMock.mockClear()

    // Run 2: resumes past b and scans the next window (c, d) — the rows a capped run would
    // otherwise starve indefinitely.
    const run2 = await sweepStuckUploads()
    expect(run2.scanned).toBe(2)
    expect(getJobStatusMock.mock.calls.map((c) => c[0])).toEqual(['c', 'd'])

    delete process.env.ENCODE_SWEEP_MAX_SCAN
    delete process.env.ENCODE_SWEEP_BATCH
  })
})
