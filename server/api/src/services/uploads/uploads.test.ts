import { db } from 'src/lib/db'
import * as Post from 'src/services/posts/posts'
import * as Track from 'src/services/tracks/tracks'

import {
  setStatus,
  markProcessing,
  transitionUploadStatus,
  markEnqueued,
  failNeverEnqueuedUpload,
} from './uploads'

// Finding #2: setStatus must re-check the gating Post/Track after ANY terminal
// transition, not only PROCESSED — otherwise a FAILED encode leaves the parent stuck PENDING.
// These unit tests mock the DB + parent services module-wide. Scenario-backed CRUD coverage
// needs the real client, so it lives in uploads.crud.test.ts — a hoisted jest.mock cannot be
// scoped to part of a file.
jest.mock('src/lib/db', () => ({
  db: {
    upload: {
      update: jest.fn(),
      updateMany: jest.fn(),
      findUnique: jest.fn(),
    },
  },
}))
jest.mock('src/services/posts/posts', () => ({
  post: jest.fn(),
  refreshStatus: jest.fn(),
}))
jest.mock('src/services/tracks/tracks', () => ({
  track: jest.fn(),
  refreshStatus: jest.fn(),
}))

describe('uploads.setStatus parent fan-out', () => {
  const update = db.upload.update as jest.Mock
  const postMock = Post.post as jest.Mock
  const trackMock = Track.track as jest.Mock
  const refreshPost = Post.refreshStatus as jest.Mock
  const refreshTrack = Track.refreshStatus as jest.Mock

  beforeEach(() => {
    jest.clearAllMocks()
    postMock.mockResolvedValue({ id: 'p1', status: 'PENDING' })
    trackMock.mockResolvedValue({ id: 't1', status: 'PENDING' })
  })

  it('refreshes the parent post after a terminal FAILED transition', async () => {
    update.mockResolvedValue({ id: 'u1', postId: 'p1', trackId: null })
    await setStatus({ id: 'u1' }, 'FAILED', 'boom')
    expect(postMock).toHaveBeenCalledWith({ id: 'p1' })
    expect(refreshPost).toHaveBeenCalled()
  })

  it('refreshes the parent track after a terminal FAILED transition', async () => {
    update.mockResolvedValue({ id: 'u1', postId: null, trackId: 't1' })
    await setStatus({ id: 'u1' }, 'FAILED', 'boom')
    expect(trackMock).toHaveBeenCalledWith({ id: 't1' })
    expect(refreshTrack).toHaveBeenCalled()
  })

  it('still refreshes the parent on PROCESSED', async () => {
    update.mockResolvedValue({ id: 'u1', postId: 'p1', trackId: null })
    await setStatus({ id: 'u1' }, 'PROCESSED')
    expect(refreshPost).toHaveBeenCalled()
  })

  it('does NOT fan out on a nonterminal transition (PROCESSING)', async () => {
    update.mockResolvedValue({ id: 'u1', postId: 'p1', trackId: null })
    await setStatus({ id: 'u1' }, 'PROCESSING')
    expect(postMock).not.toHaveBeenCalled()
    expect(refreshPost).not.toHaveBeenCalled()
  })
})

describe('uploads.markProcessing', () => {
  const updateMany = db.upload.updateMany as jest.Mock

  it('atomically transitions only a PENDING upload and reports the claim (count > 0 → true)', async () => {
    // Regression: a fast PROCESSED/FAILED callback must not be overwritten by a
    // PROCESSING write. Scoping the update to status=PENDING means a terminal (non-PENDING)
    // upload is never touched — the DB simply matches zero rows.
    updateMany.mockResolvedValue({ count: 1 })

    const claimed = await markProcessing({ id: 'u1' })

    expect(updateMany).toHaveBeenCalledWith({
      where: { id: 'u1', status: 'PENDING' },
      data: { status: 'PROCESSING' },
    })
    expect(claimed).toBe(true)
  })

  it('returns false when the CAS matches nothing (row deleted or already left PENDING)', async () => {
    // Regression: updateMany does not throw when the row is gone. The legacy encoder
    // relies on this boolean to abort before encoder.encode writes derived media for an upload it
    // no longer owns (a member removed the pending upload after the worker read it).
    updateMany.mockResolvedValue({ count: 0 })

    const claimed = await markProcessing({ id: 'u1' })

    expect(claimed).toBe(false)
  })
})

describe('uploads.transitionUploadStatus (terminal compare-and-set)', () => {
  const updateMany = db.upload.updateMany as jest.Mock
  const findUnique = db.upload.findUnique as jest.Mock
  const postMock = Post.post as jest.Mock
  const refreshPost = Post.refreshStatus as jest.Mock

  beforeEach(() => {
    jest.clearAllMocks()
    postMock.mockResolvedValue({ id: 'p1', status: 'PENDING' })
  })

  it('checks the source state and writes the terminal status in ONE updateMany (not a prior read)', async () => {
    updateMany.mockResolvedValue({ count: 1 })
    findUnique.mockResolvedValue({ postId: 'p1', trackId: null })

    const changed = await transitionUploadStatus({ id: 'u1' }, 'FAILED', {
      error: 'boom',
    })

    // The allowed source states and the write are one atomic statement — the invariant is enforced
    // at the DB write boundary. Default source = both nonterminal states.
    expect(updateMany).toHaveBeenCalledWith({
      where: { id: 'u1', status: { in: ['PENDING', 'PROCESSING'] } },
      data: { status: 'FAILED', error: 'boom' },
    })
    expect(changed).toBe(true)
    expect(refreshPost).toHaveBeenCalled()
  })

  it('fans out to the parent track on a PROCESSED transition', async () => {
    updateMany.mockResolvedValue({ count: 1 })
    findUnique.mockResolvedValue({ postId: null, trackId: 't1' })
    const trackMock = Track.track as jest.Mock
    const refreshTrack = Track.refreshStatus as jest.Mock
    trackMock.mockResolvedValue({ id: 't1', status: 'PENDING' })

    const changed = await transitionUploadStatus({ id: 'u1' }, 'PROCESSED')

    expect(changed).toBe(true)
    expect(refreshTrack).toHaveBeenCalled()
  })

  it('is an idempotent no-op when the compare-and-set matches zero rows (already terminal)', async () => {
    // The deliberate zero-row contract: return false, do NOT fan out, preserve the winning
    // terminal result. A zero-row CAS is a normal outcome, not an error.
    updateMany.mockResolvedValue({ count: 0 })

    const changed = await transitionUploadStatus({ id: 'u1' }, 'FAILED', {
      error: 'boom',
    })

    expect(changed).toBe(false)
    expect(findUnique).not.toHaveBeenCalled()
    expect(refreshPost).not.toHaveBeenCalled()
  })

  it('honors a narrowed source set so a transition can be scoped (e.g. filedrop → PENDING only)', async () => {
    updateMany.mockResolvedValue({ count: 0 })

    await transitionUploadStatus({ id: 'u1' }, 'FAILED', {
      from: ['PENDING'],
      error: 'failed to enqueue media encoding',
    })

    expect(updateMany).toHaveBeenCalledWith({
      where: { id: 'u1', status: { in: ['PENDING'] } },
      data: { status: 'FAILED', error: 'failed to enqueue media encoding' },
    })
  })
})

describe('uploads.markEnqueued', () => {
  it('records enqueuedAt once, scoped to a not-yet-enqueued upload (first-write-wins, no status touch)', async () => {
    const updateMany = db.upload.updateMany as jest.Mock
    updateMany.mockResolvedValue({ count: 1 })

    await markEnqueued({ id: 'u1' })

    expect(updateMany).toHaveBeenCalledWith({
      where: { id: 'u1', enqueuedAt: null },
      data: { enqueuedAt: expect.any(Date) },
    })
  })
})

describe('uploads.failNeverEnqueuedUpload', () => {
  const updateMany = db.upload.updateMany as jest.Mock
  const findUnique = db.upload.findUnique as jest.Mock
  const postMock = Post.post as jest.Mock
  const refreshPost = Post.refreshStatus as jest.Mock

  beforeEach(() => {
    jest.clearAllMocks()
    postMock.mockResolvedValue({ id: 'p1', status: 'PENDING' })
  })

  it('fails ONLY a PENDING, never-enqueued upload — status PENDING AND enqueuedAt null, in one CAS', async () => {
    updateMany.mockResolvedValue({ count: 1 })
    findUnique.mockResolvedValue({ postId: 'p1', trackId: null })

    const changed = await failNeverEnqueuedUpload({ id: 'u1' }, 'boom')

    expect(updateMany).toHaveBeenCalledWith({
      where: { id: 'u1', status: 'PENDING', enqueuedAt: null },
      data: { status: 'FAILED', error: 'boom' },
    })
    expect(changed).toBe(true)
    expect(refreshPost).toHaveBeenCalled()
  })

  it('is an idempotent no-op (no fan-out) when the upload was already enqueued or is terminal', async () => {
    // enqueuedAt set (possibly-accepted, left PENDING) OR already terminal → zero rows → preserved.
    updateMany.mockResolvedValue({ count: 0 })

    const changed = await failNeverEnqueuedUpload({ id: 'u1' }, 'boom')

    expect(changed).toBe(false)
    expect(findUnique).not.toHaveBeenCalled()
    expect(refreshPost).not.toHaveBeenCalled()
  })
})
