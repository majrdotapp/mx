import { db } from 'src/lib/db'
import { enqueueEncode } from 'src/lib/mediaEncoding'
import * as uploadsService from 'src/services/uploads/uploads'

import { handler } from './filedrop'

// Integration-level: real DB, real classifier (isAmbiguousEnqueueFailure), and the real uploads
// service (markProcessing + the terminal compare-and-set). Only the outbound HTTP enqueue and
// JWT auth are stubbed.
jest.mock('jsonwebtoken', () => ({
  verify: (_token: string, _secret: string, cb: (e: unknown) => void) =>
    cb(null),
}))
jest.mock('src/lib/mediaEncoding', () => ({
  ...jest.requireActual('src/lib/mediaEncoding'),
  enqueueEncode: jest.fn(), // only the outbound POST is stubbed; the classifier stays real
}))
jest.mock('src/lib/sentry', () => ({
  __esModule: true,
  default: { captureException: jest.fn() },
  // identity: the handler is exported wrapped, tests exercise it unwrapped
  sentryWrapper: (handler: unknown) => handler,
}))
jest.mock('src/lib/logger', () => {
  // db.ts calls logger.child() at import; expose the pino surface it touches.
  const stub: Record<string, jest.Mock> = {
    warn: jest.fn(),
    info: jest.fn(),
    error: jest.fn(),
    debug: jest.fn(),
    trace: jest.fn(),
    fatal: jest.fn(),
  }
  stub.child = jest.fn(() => stub)
  return { logger: stub }
})

const enqueueMock = enqueueEncode as jest.Mock

const createdIds: string[] = []
const seedUpload = async (
  status: 'PENDING' | 'PROCESSING' | 'PROCESSED' | 'FAILED'
) => {
  const created = await db.upload.create({
    data: {
      filename: 'f',
      fileExtension: 'mp4',
      contentType: 'video/mp4',
      status,
    },
  })
  createdIds.push(created.id)
  return created
}

const event = (uploadId: string, contentType?: string) =>
  ({
    headers: { authorization: 'Bearer token' },
    body: JSON.stringify({
      Records: [
        {
          s3: {
            bucket: { name: 'uploads' },
            object: { key: `${uploadId}.mp4`, contentType },
          },
        },
      ],
    }),
  } as never)

// An AxiosError whose request never left the process (malformed/unsupported service URL): the
// documented setup-error shape — isAxiosError, no response, no request.
const axiosSetupError = () => ({ isAxiosError: true, code: 'ERR_INVALID_URL' })
// An AxiosError that was dispatched but got no answer (timeout / socket hang up): request present.
const axiosDispatchedError = () => ({
  isAxiosError: true,
  request: {},
  code: 'ECONNRESET',
})

const statusOf = async (id: string) =>
  (await db.upload.findUnique({ where: { id } }))?.status

describe('filedrop — media-encoding service path, real DB + real classifier', () => {
  beforeEach(() => jest.clearAllMocks())
  afterEach(async () => {
    jest.restoreAllMocks()
    if (createdIds.length) {
      await db.upload.deleteMany({ where: { id: { in: createdIds } } })
      createdIds.length = 0
    }
  })

  it('enqueues and atomically marks the upload PROCESSING on success', async () => {
    const u = await seedUpload('PENDING')
    enqueueMock.mockResolvedValue(undefined)

    const res = await handler(event(u.id, 'video/mp4'), {} as never)

    expect(res.statusCode).toBe(200)
    expect(enqueueMock).toHaveBeenCalledWith(
      expect.objectContaining({ uploadId: u.id, contentType: 'video/mp4' })
    )
    expect(await statusOf(u.id)).toBe('PROCESSING')
  })

  it('fails fast (FAILED) on a deterministic local config error — real classifier, non-axios', async () => {
    const u = await seedUpload('PENDING')
    enqueueMock.mockRejectedValue(
      new Error('media-encoding service misconfigured; missing env: ...')
    )

    await handler(event(u.id, 'video/mp4'), {} as never)

    expect(await statusOf(u.id)).toBe('FAILED')
  })

  it('fails fast (FAILED) on an Axios setup error and does NOT mark PROCESSING — real classifier', async () => {
    // The same failure through the real filedrop path: an AxiosError with no response AND no request is a
    // setup/config failure (no service job exists), so it must terminate, not stay PROCESSING.
    const markSpy = jest.spyOn(uploadsService, 'markProcessing')
    const u = await seedUpload('PENDING')
    enqueueMock.mockRejectedValue(axiosSetupError())

    await handler(event(u.id, 'video/mp4'), {} as never)

    expect(await statusOf(u.id)).toBe('FAILED')
    expect(markSpy).not.toHaveBeenCalled()
  })

  it('keeps the upload reconcilable (PROCESSING) on an ambiguous dispatched failure — real classifier', async () => {
    const u = await seedUpload('PENDING')
    enqueueMock.mockRejectedValue(axiosDispatchedError())

    await handler(event(u.id, 'video/mp4'), {} as never)

    expect(await statusOf(u.id)).toBe('PROCESSING')
  })

  it('a duplicate deterministic failure CANNOT change an already-PROCESSED upload to FAILED', async () => {
    // The deterministic FAILED write is a compare-and-set scoped to PENDING, so a
    // duplicate/retried filedrop that hits a deterministic error after the upload is already
    // terminal is a no-op — the PROCESSED result is preserved.
    const u = await seedUpload('PROCESSED')
    enqueueMock.mockRejectedValue(
      new Error('media-encoding service misconfigured; missing env: ...')
    )

    const res = await handler(event(u.id, 'video/mp4'), {} as never)

    expect(res.statusCode).toBe(200)
    expect(await statusOf(u.id)).toBe('PROCESSED')
  })

  it('does not fail an accepted upload when the post-enqueue markProcessing write throws', async () => {
    // Round-3 invariant, re-proved against the real service: an accepted enqueue whose PROCESSING
    // bookkeeping throws must stay reconcilable (PENDING), never FAILED.
    const u = await seedUpload('PENDING')
    enqueueMock.mockResolvedValue(undefined)
    jest
      .spyOn(uploadsService, 'markProcessing')
      .mockRejectedValueOnce(new Error('db connection lost'))

    const res = await handler(event(u.id, 'video/mp4'), {} as never)

    expect(res.statusCode).toBe(200)
    expect(await statusOf(u.id)).toBe('PENDING') // reconcilable, not terminal
  })

  it('records enqueuedAt when the enqueue is accepted (durable hand-off marker)', async () => {
    const u = await seedUpload('PENDING')
    enqueueMock.mockResolvedValue(undefined)

    await handler(event(u.id, 'video/mp4'), {} as never)

    const row = await db.upload.findUnique({ where: { id: u.id } })
    expect(row?.status).toBe('PROCESSING')
    expect(row?.enqueuedAt).not.toBeNull()
  })

  it('a deterministic failure does NOT fail an accepted-but-PENDING upload (enqueuedAt set)', async () => {
    // Finding A: an accepted enqueue whose PROCESSING write threw is left PENDING WITH enqueuedAt.
    // A later duplicate S3 event that fails its own enqueue must not clobber it — the accepted
    // service job may still complete and call back.
    const u = await db.upload.create({
      data: {
        filename: 'f',
        fileExtension: 'mp4',
        contentType: 'video/mp4',
        status: 'PENDING',
        enqueuedAt: new Date(),
      },
    })
    createdIds.push(u.id)
    enqueueMock.mockRejectedValue(
      new Error('media-encoding service misconfigured; missing env: ...')
    )

    await handler(event(u.id, 'video/mp4'), {} as never)

    expect(await statusOf(u.id)).toBe('PENDING') // preserved, not FAILED
  })

  it('a deterministic failure DOES fail a never-enqueued PENDING upload (enqueuedAt null)', async () => {
    const u = await seedUpload('PENDING') // enqueuedAt null
    enqueueMock.mockRejectedValue(
      new Error('media-encoding service misconfigured; missing env: ...')
    )

    await handler(event(u.id, 'video/mp4'), {} as never)

    expect(await statusOf(u.id)).toBe('FAILED')
  })

  it('falls back to the key extension when contentType is missing', async () => {
    const u = await seedUpload('PENDING')
    enqueueMock.mockResolvedValue(undefined)

    await handler(event(u.id, undefined), {} as never)

    expect(enqueueMock).toHaveBeenCalledWith(
      expect.objectContaining({ contentType: 'video/mp4' })
    )
  })
})
