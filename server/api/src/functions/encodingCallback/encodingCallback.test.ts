import { createHmac } from 'crypto'

import { db } from 'src/lib/db'
import { reconcileUploadTerminalResult } from 'src/lib/mediaEncoding'
import { refreshUploadParent } from 'src/services/uploads/uploads'

import { handler } from './encodingCallback'

// The callback's own responsibilities are: verify the HMAC signature, parse the body, apply the
// idempotency read-guard (skip already-terminal uploads), and delegate to reconcile. reconcile
// itself — the terminal compare-and-set, manifest application, and the concurrency races — is
// covered against a real DB in mediaEncoding.test.ts, so it is mocked here.
jest.mock('src/lib/db', () => ({
  db: { upload: { findUnique: jest.fn() } },
}))
jest.mock('src/lib/mediaEncoding', () => ({
  reconcileUploadTerminalResult: jest.fn(),
}))
jest.mock('src/services/uploads/uploads', () => ({
  refreshUploadParent: jest.fn(),
}))
jest.mock('src/lib/logger', () => ({
  logger: { warn: jest.fn(), error: jest.fn(), info: jest.fn() },
}))

const SECRET = 'test-callback-secret'
const findUnique = db.upload.findUnique as jest.Mock
const reconcile = reconcileUploadTerminalResult as jest.Mock
const refreshParent = refreshUploadParent as jest.Mock

const sign = (body: string) =>
  'sha256=' + createHmac('sha256', SECRET).update(body).digest('hex')

const makeEvent = (payload: unknown, signatureOverride?: string) => {
  const body = JSON.stringify(payload)
  return {
    body,
    headers: { 'x-majr-signature': signatureOverride ?? sign(body) },
  } as never
}

const successPayload = {
  jobId: 'u1',
  caller: 'majr',
  status: 'SUCCEEDED',
  error: null,
  manifest: {
    type: 'video',
    primary: { path: 'u1/playlist.m3u8', aspectRatio: 1.77, durationSec: 10 },
    poster: { path: 'u1/poster.webp', aspectRatio: 1.77 },
  },
}

describe('encodingCallback', () => {
  beforeAll(() => {
    process.env.MEDIA_ENCODING_CALLBACK_SECRET = SECRET
  })
  beforeEach(() => {
    jest.clearAllMocks()
  })

  it('rejects an invalid signature with 401 and does not touch the upload', async () => {
    const res = await handler(
      makeEvent(successPayload, 'sha256=deadbeef'),
      {} as never
    )
    expect(res.statusCode).toBe(401)
    expect(findUnique).not.toHaveBeenCalled()
    expect(reconcile).not.toHaveBeenCalled()
  })

  it('returns 200 (ignored) for an unknown upload without reconciling', async () => {
    findUnique.mockResolvedValue(null)

    const res = await handler(makeEvent(successPayload), {} as never)

    expect(res.statusCode).toBe(200)
    expect(reconcile).not.toHaveBeenCalled()
  })

  it.each(['PROCESSED', 'FAILED'])(
    'is a read-guarded no-op when the upload is already %s (does not reconcile) but still heals the parent',
    async (status) => {
      findUnique.mockResolvedValue({
        id: 'u1',
        status,
        postId: 'p1',
        trackId: null,
      })

      const res = await handler(makeEvent(successPayload), {} as never)

      expect(res.statusCode).toBe(200)
      expect(reconcile).not.toHaveBeenCalled()
      // Finding B: a retried callback is the only path that re-reaches a terminal upload, so it
      // re-runs the idempotent parent refresh to heal a parent a prior reconcile left stale.
      expect(refreshParent).toHaveBeenCalledWith('u1')
    }
  )

  it.each(['PENDING', 'PROCESSING'])(
    'delegates a %s upload to reconcile and returns its outcome',
    async (status) => {
      findUnique.mockResolvedValue({
        id: 'u1',
        status,
        postId: 'p1',
        trackId: null,
      })
      reconcile.mockResolvedValue('PROCESSED')

      const res = await handler(makeEvent(successPayload), {} as never)

      expect(reconcile).toHaveBeenCalledWith(
        expect.objectContaining({
          uploadId: 'u1',
          result: expect.objectContaining({ status: 'SUCCEEDED' }),
        })
      )
      expect(res.statusCode).toBe(200)
      expect(JSON.parse(res.body)).toEqual({ status: 'PROCESSED' })
    }
  )

  it('surfaces a reconcile NOOP as a 200 (idempotent) response', async () => {
    findUnique.mockResolvedValue({
      id: 'u1',
      status: 'PROCESSING',
      postId: 'p1',
      trackId: null,
    })
    reconcile.mockResolvedValue('NOOP')

    const res = await handler(makeEvent(successPayload), {} as never)

    expect(res.statusCode).toBe(200)
    expect(JSON.parse(res.body)).toEqual({ status: 'NOOP' })
  })

  it('returns 500 when reconcile throws (so the service retries the callback)', async () => {
    findUnique.mockResolvedValue({
      id: 'u1',
      status: 'PENDING',
      postId: 'p1',
      trackId: null,
    })
    reconcile.mockRejectedValue(new Error('db down'))

    const res = await handler(makeEvent(successPayload), {} as never)

    expect(res.statusCode).toBe(500)
  })
})
