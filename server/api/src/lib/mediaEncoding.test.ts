import { db } from 'src/lib/db'

import {
  isAmbiguousEnqueueFailure,
  reconcileUploadTerminalResult,
} from './mediaEncoding'

// axios.isAxiosError only checks `payload.isAxiosError === true`, so a plain object carrying that
// flag is a faithful stand-in for a thrown AxiosError. We model the three shapes the axios error
// taxonomy defines, because the classifier keys off exactly that structure:
//   - a response (the server answered),
//   - a request but no response (dispatched, no answer — network/timeout), and
//   - neither (thrown during setup, before the request was dispatched).
const withResponse = (status: number) => ({
  isAxiosError: true,
  request: {}, // a real answered request also carries the ClientRequest object
  response: { status },
})
const dispatchedNoResponse = (code?: string) => ({
  isAxiosError: true,
  request: {}, // http.ClientRequest — evidence the request left the process
  ...(code ? { code } : {}),
})
const setupError = (code?: string) => ({
  isAxiosError: true,
  // no request, no response — thrown while building the request (bad/unsupported URL, adapter
  // or config failure), so nothing was ever dispatched
  ...(code ? { code } : {}),
})

describe('isAmbiguousEnqueueFailure', () => {
  it.each([500, 502, 503, 408, 429])(
    'treats a %s remote response as ambiguous (recoverable — service may have accepted the job)',
    (status) => {
      expect(isAmbiguousEnqueueFailure(withResponse(status))).toBe(true)
    }
  )

  it.each([400, 401, 403, 404, 415, 422])(
    'treats a deterministic %s rejection as NOT ambiguous (fail fast — no job can exist)',
    (status) => {
      expect(isAmbiguousEnqueueFailure(withResponse(status))).toBe(false)
    }
  )

  it('treats a timeout (request dispatched, no response) as ambiguous', () => {
    expect(isAmbiguousEnqueueFailure(dispatchedNoResponse('ECONNABORTED'))).toBe(
      true
    )
  })

  it('treats a network interruption (request dispatched, no response) as ambiguous', () => {
    // A socket hang up / reset / connection refused: the request may have reached the service.
    expect(isAmbiguousEnqueueFailure(dispatchedNoResponse('ECONNRESET'))).toBe(
      true
    )
  })

  it('treats a setup/config AxiosError (malformed URL — no request left the process) as NOT ambiguous', () => {
    // Regression: axios throws a no-RESPONSE AxiosError before dispatch on a bad or
    // unsupported URL / adapter failure. Classifying that as ambiguous would strand the upload at
    // PROCESSING — the sweeper's poll uses the same client and throws every pass, so it could
    // never reconcile. `err.request` is absent here, so it must be deterministic.
    expect(isAmbiguousEnqueueFailure(setupError('ERR_INVALID_URL'))).toBe(false)
    expect(isAmbiguousEnqueueFailure(setupError('ERR_UNSUPPORTED_PROTOCOL'))).toBe(
      false
    )
    expect(isAmbiguousEnqueueFailure(setupError())).toBe(false)
  })

  it('treats a local/preflight config error (non-axios) as NOT ambiguous — no request was made', () => {
    // e.g. requireServiceConfig() throwing on a missing MEDIA_ENCODING_SERVICE_URL / token /
    // callback URL / secret: a plain Error, before any POST, so no service job exists.
    expect(
      isAmbiguousEnqueueFailure(
        new Error('media-encoding service misconfigured; missing env: ...')
      )
    ).toBe(false)
    expect(isAmbiguousEnqueueFailure(undefined)).toBe(false)
    expect(isAmbiguousEnqueueFailure(null)).toBe(false)
  })
})

// Real-DB tests for the terminal compare-and-set and manifest/state consistency under the races
// the sweeper (pull) and callback (push) create. The classifier tests above are pure; these hit
// the test database, so each seeds its own upload and tears down the rows it created.
describe('reconcileUploadTerminalResult (terminal CAS + manifest consistency)', () => {
  const createdUploadIds: string[] = []
  const createdPostIds: string[] = []

  const seedUpload = async (
    status: 'PENDING' | 'PROCESSING' | 'PROCESSED' | 'FAILED',
    data: { postId?: string } = {}
  ) => {
    const created = await db.upload.create({
      data: {
        filename: 'f',
        fileExtension: 'mp4',
        contentType: 'video/mp4',
        status,
        ...data,
      },
    })
    createdUploadIds.push(created.id)
    return created
  }

  const seedPost = async () => {
    const created = await db.post.create({ data: { takenAt: new Date() } })
    createdPostIds.push(created.id)
    return created
  }

  const videoManifest = {
    type: 'video' as const,
    // 10.4 exercises the defensive Int rounding on the duration column.
    primary: { path: 'x/playlist.m3u8', aspectRatio: 1.77, durationSec: 10.4 },
    poster: { path: 'x/poster.webp', aspectRatio: 1.77 },
  }

  afterEach(async () => {
    if (!createdUploadIds.length) return
    const where = { uploadId: { in: createdUploadIds } }
    // Video holds its poster's FK; capture poster ids before deleting the videos, then delete the
    // (now-unreferenced) poster images. Media rows hold the upload FK, so all media go before uploads.
    const videos = await db.video.findMany({
      where,
      select: { posterImageId: true },
    })
    const posterIds = videos
      .map((v) => v.posterImageId)
      .filter((id): id is string => !!id)
    await db.video.deleteMany({ where })
    await db.image.deleteMany({
      where: { OR: [where, { id: { in: posterIds } }] },
    })
    await db.audio.deleteMany({ where })
    await db.upload.deleteMany({ where: { id: { in: createdUploadIds } } })
    createdUploadIds.length = 0
    if (createdPostIds.length) {
      await db.post.deleteMany({ where: { id: { in: createdPostIds } } })
      createdPostIds.length = 0
    }
  })

  it('applies the manifest and flips a PROCESSING upload to PROCESSED', async () => {
    const created = await seedUpload('PROCESSING')

    const result = await reconcileUploadTerminalResult({
      uploadId: created.id,
      upload: { postId: null, trackId: null },
      result: { status: 'SUCCEEDED', error: null, manifest: videoManifest },
    })

    expect(result).toBe('PROCESSED')
    const row = await db.upload.findUnique({ where: { id: created.id } })
    expect(row?.status).toBe('PROCESSED')
    const video = await db.video.findFirst({ where: { uploadId: created.id } })
    expect(video).not.toBeNull()
    expect(video?.duration).toBe(10) // 10.4 rounded to the Int column
  })

  it('repeated identical callbacks stay idempotent: second is NOOP, exactly one media row', async () => {
    const created = await seedUpload('PROCESSING')
    const args = {
      uploadId: created.id,
      upload: { postId: null, trackId: null },
      result: {
        status: 'SUCCEEDED' as const,
        error: null,
        manifest: videoManifest,
      },
    }

    const first = await reconcileUploadTerminalResult(args)
    const second = await reconcileUploadTerminalResult(args)

    expect(first).toBe('PROCESSED')
    // The upload is already terminal, so the compare-and-set matches zero rows.
    expect(second).toBe('NOOP')
    const videos = await db.video.findMany({ where: { uploadId: created.id } })
    expect(videos).toHaveLength(1)
  })

  it('drives a PROCESSING upload to FAILED with the error on a FAILED result', async () => {
    const created = await seedUpload('PROCESSING')

    const result = await reconcileUploadTerminalResult({
      uploadId: created.id,
      upload: { postId: null, trackId: null },
      result: { status: 'FAILED', error: 'encode blew up', manifest: null },
    })

    expect(result).toBe('FAILED')
    const row = await db.upload.findUnique({ where: { id: created.id } })
    expect(row?.status).toBe('FAILED')
    expect(row?.error).toBe('encode blew up')
  })

  it('success LOSES to an already-FAILED upload: stays FAILED and writes NO orphan media', async () => {
    // The sweeper-FAILED-vs-callback-SUCCESS race. Because the terminal CAS runs BEFORE
    // applyManifest, a lost race writes no Video/Image — nothing is orphaned onto the failed upload.
    const created = await seedUpload('FAILED')

    const result = await reconcileUploadTerminalResult({
      uploadId: created.id,
      upload: { postId: null, trackId: null },
      result: { status: 'SUCCEEDED', error: null, manifest: videoManifest },
    })

    expect(result).toBe('NOOP')
    const row = await db.upload.findUnique({ where: { id: created.id } })
    expect(row?.status).toBe('FAILED') // the winning terminal state is preserved
    expect(
      await db.video.findFirst({ where: { uploadId: created.id } })
    ).toBeNull()
    expect(
      await db.image.findFirst({ where: { uploadId: created.id } })
    ).toBeNull()
  })

  it('a FAILED reconcile LOSES to an already-PROCESSED upload: stays PROCESSED', async () => {
    const created = await seedUpload('PROCESSED')

    const result = await reconcileUploadTerminalResult({
      uploadId: created.id,
      upload: { postId: null, trackId: null },
      result: { status: 'FAILED', error: 'late failure', manifest: null },
    })

    expect(result).toBe('NOOP')
    const row = await db.upload.findUnique({ where: { id: created.id } })
    expect(row?.status).toBe('PROCESSED') // not overwritten to FAILED
  })

  it('re-reads the CURRENT parent inside the winning transaction, attaching media to the attached post (finding C)', async () => {
    // The upload was attached to a Post AFTER the caller captured its context, so the passed
    // context is stale (postId: null). The media must still attach to the current parent.
    const post = await seedPost()
    const created = await seedUpload('PROCESSING', { postId: post.id })

    const result = await reconcileUploadTerminalResult({
      uploadId: created.id,
      upload: { postId: null, trackId: null }, // STALE — read before the post attached
      result: { status: 'SUCCEEDED', error: null, manifest: videoManifest },
    })

    expect(result).toBe('PROCESSED')
    const video = await db.video.findFirst({ where: { uploadId: created.id } })
    // Attached to the re-read current parent, not the stale null → no orphan under a READY post.
    expect(video?.postId).toBe(post.id)
  })

  it('refreshes the parent on a terminal NOOP so a stale parent heals on retry (finding B)', async () => {
    // Simulate a prior winning reconcile that committed PROCESSED but whose post-commit refresh
    // failed: the sole upload is PROCESSED while its post is still PENDING. A retry → NOOP must
    // still refresh the parent (the upload is PROCESSED, so the post can go READY).
    const post = await seedPost()
    const created = await seedUpload('PROCESSED', { postId: post.id })

    const result = await reconcileUploadTerminalResult({
      uploadId: created.id,
      upload: { postId: post.id, trackId: null },
      result: { status: 'SUCCEEDED', error: null, manifest: videoManifest },
    })

    expect(result).toBe('NOOP')
    const refreshedPost = await db.post.findUnique({ where: { id: post.id } })
    expect(refreshedPost?.status).toBe('READY') // healed by the idempotent no-op refresh
  })
})
