import type { Upload as PrismaUpload } from '@prisma/client'
import type { MutationResolvers } from 'types/graphql'

import { ForbiddenError, UserInputError } from '@redwoodjs/graphql-server'
import { context } from '@redwoodjs/graphql-server'

import { db } from 'src/lib/db'
import { createPresignedUrl } from 'src/lib/minio'
import * as Post from 'src/services/posts/posts'
import * as Track from 'src/services/tracks/tracks'

export const upload = async ({ id }) => {
  return db.upload.findUnique({
    where: { id },
  })
}

export const uploads = async ({ postId, trackId }) => {
  return db.upload.findMany({
    where: { postId, trackId },
  })
}

// Each element creates a DB row and hands out a presigned S3 PUT URL, so the
// batch size is capped. The clients upload a handful of files per filedrop;
// 20 is far above any real batch.
export const MAX_UPLOADS_PER_REQUEST = 20

// What this pipeline can actually encode: images, video, audio. Anything else
// is not content, it is someone using the media bucket as free file hosting.
//
// The extension is the load-bearing check. filedrop stores the object as
// `<id>.<ext>` and derives the content type from what it sees land, so the
// extension is what ultimately reaches the encoder — and it is the one field a
// client cannot be vague about. Generous on purpose: an artist's exotic but
// real audio format should upload. This rejects the obvious abuse (archives,
// executables, documents), it does not police codecs.
export const ALLOWED_UPLOAD_EXTENSIONS = [
  // image
  'jpg',
  'jpeg',
  'png',
  'gif',
  'webp',
  'heic',
  'heif',
  'avif',
  'tif',
  'tiff',
  'bmp',
  // video
  'mp4',
  'mov',
  'm4v',
  'webm',
  'avi',
  'mkv',
  // audio
  'mp3',
  'm4a',
  'aac',
  'wav',
  'aiff',
  'aif',
  'flac',
  'ogg',
  'opus',
  'caf',
]

// The content type is the second, softer check. iOS derives it from the file
// extension through UTType and falls back to application/octet-stream when it
// recognises none, so rejecting that fallback would reject real uploads. It is
// allowed here precisely because the extension check has already run.
const isAllowedContentType = (contentType: string) =>
  /^(image|video|audio)\//i.test(contentType) ||
  contentType.toLowerCase() === 'application/octet-stream'

export const createUploads: MutationResolvers['createUploads'] = async ({
  input,
}) => {
  // The cap is request-scoped, not per-invocation: armor's maxAliases is
  // disabled (swift-graphql needs aliases), so one operation could alias this
  // mutation many times and pass a per-invocation check with each alias.
  // Every invocation in the request draws from one shared budget kept on the
  // per-request context (Redwood context is AsyncLocalStorage-backed, so this
  // never leaks across requests).
  const priorCount =
    (context.uploadsCreatedInRequest as number | undefined) ?? 0
  if (priorCount + input.length > MAX_UPLOADS_PER_REQUEST) {
    throw new UserInputError(
      `Cannot create more than ${MAX_UPLOADS_PER_REQUEST} uploads per request`
    )
  }
  // Validate the whole batch before creating anything, so a bad element can't
  // leave half a batch of rows and presigned URLs behind — and before the
  // budget is drawn down, so a batch that creates nothing costs nothing. The
  // increment used to come first, which meant one rejected 18-element alias
  // spent the whole request's quota and refused the next legitimate alias
  // having written no rows at all.
  const validated = input.map((item) => {
    const fileExtension = (item.fileExtension ?? '')
      .replace(/^\./, '')
      .toLowerCase()

    if (!ALLOWED_UPLOAD_EXTENSIONS.includes(fileExtension)) {
      throw new UserInputError(
        `Unsupported file type: .${fileExtension || '(none)'}`
      )
    }

    if (!isAllowedContentType(item.contentType ?? '')) {
      throw new UserInputError(`Unsupported content type: ${item.contentType}`)
    }

    // Store the value that was checked, not the one that arrived. The raw
    // string builds the S3 object key (`${id}.${fileExtension}` in
    // Upload.uploadUrl), so ".jpg" passed the allowlist on "jpg" and then
    // signed a key with a double dot, and "JPG" passed the lower-cased check
    // and stored an upper-cased key for filedrop to match. The extension is
    // called the load-bearing check at the top of this file; the string that
    // was checked should be the string that is used.
    return { ...item, fileExtension }
  })

  context.uploadsCreatedInRequest = priorCount + input.length

  const userId = context.currentUser?.id

  const uploads = await Promise.all(
    validated.map(({ filename, fileExtension, contentType, sourcePath }) =>
      db.upload.create({
        data: {
          user: userId ? { connect: { id: userId } } : undefined,
          client: (context.clientName as string) ?? null,
          filename,
          fileExtension,
          contentType,
          sourcePath,
        },
      })
    )
  )
  return uploads
}

export const setStatus = async ({ id }, status, error?) => {
  const upload = await db.upload.update({
    where: { id },
    data: { status, error },
  })

  // Re-evaluate the gating Post/Track after any TERMINAL transition (PROCESSED or FAILED),
  // not just PROCESSED: a failed sibling can be the last nonterminal upload, so the parent
  // must be re-checked to leave PENDING (or, alongside a processed sibling, become READY).
  // A nonterminal transition (e.g. PROCESSING) never changes the parent, so skip the fan-out.
  if (status !== 'PROCESSED' && status !== 'FAILED') return

  if (upload?.postId) {
    const post = await Post.post({ id: upload.postId })
    if (post) await Post.refreshStatus(post)
  } else if (upload?.trackId) {
    const track = await Track.track({ id: upload.trackId })
    if (track) await Track.refreshStatus(track)
  }
}

export const markProcessing = async ({
  id,
}: {
  id: string
}): Promise<boolean> => {
  // Atomic PENDING → PROCESSING. Scoped to status=PENDING so a fast terminal callback
  // (PROCESSED/FAILED) that already landed is never regressed — a nonterminal write must not
  // overwrite a terminal upload state.
  //
  // Returns whether it actually claimed a live PENDING row. updateMany (unlike db.upload.update)
  // does NOT throw when the row is gone or already left PENDING — it just matches zero rows — so a
  // caller that must not act on an upload it doesn't own checks this before doing irreversible
  // work.
  const { count } = await db.upload.updateMany({
    where: { id, status: 'PENDING' },
    data: { status: 'PROCESSING' },
  })
  return count > 0
}

// The nonterminal states a terminal transition may originate from. A transition OUT of any state
// not in this set is refused — that refusal is what makes a terminal upload final.
type NonterminalUploadStatus = 'PENDING' | 'PROCESSING'
const TERMINAL_SOURCE_STATES: NonterminalUploadStatus[] = [
  'PENDING',
  'PROCESSING',
]

/**
 * Re-evaluate the gating Post/Track for an upload. Shared by the terminal writers so the fan-out
 * lives in exactly one place. Re-reads the upload by id, so a caller that only holds an id — e.g. a
 * compare-and-set that returns a row count, not a row — can still fan out.
 */
export const refreshUploadParent = async (id: string) => {
  const upload = await db.upload.findUnique({
    where: { id },
    select: { postId: true, trackId: true },
  })
  if (upload?.postId) {
    const post = await Post.post({ id: upload.postId })
    if (post) await Post.refreshStatus(post)
  } else if (upload?.trackId) {
    const track = await Track.track({ id: upload.trackId })
    if (track) await Track.refreshStatus(track)
  }
}

/**
 * Atomic compare-and-set for a TERMINAL upload transition (PROCESSED | FAILED) — the single
 * enforcement point for the invariant "once terminal, always terminal".
 *
 * The source-state check and the write happen in ONE updateMany, so a row that is already terminal
 * can never be moved again: no late/duplicate callback, retry, deterministic filedrop failure, or
 * sweeper can overwrite the winning terminal result. This is enforced at the DB write boundary, not
 * by a prior read (which a concurrent writer could invalidate between the read and the write).
 *
 * Returns true iff THIS call performed the transition. false is an idempotent no-op — the row was
 * already terminal (or otherwise not in an allowed source state) — so the caller must NOT report a
 * state change and the existing terminal result is preserved. Fans out to the gating Post/Track
 * only on a real transition.
 *
 * `from` defaults to both nonterminal states; pass a narrower set (e.g. ['PENDING']) when only a
 * subset is a legitimate source for a particular transition.
 */
export const transitionUploadStatus = async (
  { id }: { id: string },
  status: 'PROCESSED' | 'FAILED',
  {
    from = TERMINAL_SOURCE_STATES,
    error,
  }: { from?: NonterminalUploadStatus[]; error?: string } = {}
): Promise<boolean> => {
  const { count } = await db.upload.updateMany({
    where: { id, status: { in: from } },
    data: { status, error },
  })
  if (count === 0) return false
  await refreshUploadParent(id)
  return true
}

/**
 * Durably record that an upload was handed to the media-encoding service — set on the FIRST
 * (possibly-)accepting enqueue and never overwritten (first-write-wins timestamp). filedrop calls
 * this BEFORE the PROCESSING bookkeeping, so an upload left PENDING by a failed PROCESSING write is
 * still marked as possibly-accepted and cannot be failed by a later duplicate's deterministic error.
 * A nonterminal write: it never touches status, so it can't regress a terminal row.
 */
export const markEnqueued = async ({ id }: { id: string }) => {
  await db.upload.updateMany({
    where: { id, enqueuedAt: null },
    data: { enqueuedAt: new Date() },
  })
}

/**
 * Terminal compare-and-set for filedrop's deterministic enqueue failure, scoped to a PENDING upload
 * that was NEVER handed to the service (enqueuedAt IS NULL). A possibly-accepted upload — one left
 * PENDING because its PROCESSING write threw after an accepted enqueue (markEnqueued already ran) —
 * is preserved for the callback/sweeper, so a duplicate S3 event that fails its own enqueue can't
 * clobber a valid in-flight encode. Returns true iff it failed the upload; fans out on a real
 * transition, like transitionUploadStatus.
 */
export const failNeverEnqueuedUpload = async (
  { id }: { id: string },
  error?: string
): Promise<boolean> => {
  const { count } = await db.upload.updateMany({
    where: { id, status: 'PENDING', enqueuedAt: null },
    data: { status: 'FAILED', error },
  })
  if (count === 0) return false
  await refreshUploadParent(id)
  return true
}

export const deleteUpload = async ({ id }) => {
  const upload = await db.upload.findUnique({
    where: { id },
    select: { userId: true },
  })

  const hasPermission =
    context.currentUser?.roles === 'ADMIN' ||
    context.currentUser?.id === upload?.userId

  if (!hasPermission) {
    throw new ForbiddenError("You can't do that")
  }

  await db.upload.delete({
    where: { id },
  })

  return true
}

// Untyped like Artist and Song: the roots here are Prisma rows, and the
// codegen'd UploadRelationResolvers types them as the GraphQL shape (no FK
// scalars, resolver-backed fields required), which nothing can satisfy.
export const Upload = {
  // One query on the userId FK instead of the fluent-relation pair (findUnique
  // on the upload + a second query for its user).
  user: (_obj, { root }: { root: PrismaUpload }) => {
    return root?.userId
      ? db.user.findUnique({ where: { id: root.userId } })
      : null
  },
  uploadUrl: (_obj, { root }) =>
    createPresignedUrl({
      bucket: 'uploads',
      key: `${root?.id}.${root.fileExtension}`,
    }),
}
