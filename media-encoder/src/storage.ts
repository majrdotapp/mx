/**
 * Object storage. Source (uploads in) and destination (renditions out) may be different
 * S3-compatible backends with different endpoints/credentials (see config.ts: majr reads
 * source from a self-hosted MinIO but writes renditions to AWS S3). Reads and source-deletes
 * go through the source client; writes through the destination client. Buckets are arguments,
 * never env. This is the lifted read/write half of majr's api/src/lib/s3.ts, with the
 * product-specific presign/CloudFront/Prisma bits dropped.
 */

import { randomBytes } from 'node:crypto'
import { createReadStream, createWriteStream } from 'node:fs'
import { readdir, stat } from 'node:fs/promises'
import * as path from 'node:path'
import { Readable, Transform } from 'node:stream'
import { pipeline } from 'node:stream/promises'

import {
  S3Client,
  GetObjectCommand,
  DeleteObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  ListObjectsV2Command,
} from '@aws-sdk/client-s3'
import { Upload } from '@aws-sdk/lib-storage'
import { getSignedUrl } from '@aws-sdk/s3-request-presigner'
import mime from 'mime-types'

import {
  assertSourceBucketAllowed,
  assertDestinationBucketAllowed,
} from './buckets'
import { config } from './config'
import { mapLimit } from './concurrency'

type S3Profile = {
  endpoint?: string
  region: string
  accessKeyId: string
  secretAccessKey: string
  forcePathStyle: boolean
}

function makeClient(profile: S3Profile): S3Client {
  return new S3Client({
    endpoint: profile.endpoint,
    region: profile.region,
    forcePathStyle: profile.forcePathStyle,
    credentials:
      profile.accessKeyId && profile.secretAccessKey
        ? {
            accessKeyId: profile.accessKeyId,
            secretAccessKey: profile.secretAccessKey,
          }
        : undefined,
  })
}

// Two clients because source and destination may be different backends (different endpoint +
// creds). Reads/deletes use the source client; writes use the destination client. When no
// SOURCE_S3_* is set, config falls both profiles back to the same values so this is one client
// addressed twice (the single-backend case is unchanged).
const sourceClient = makeClient(config.s3Source)
const destinationClient = makeClient(config.s3Destination)

/**
 * Which client reads/deletes a given bucket. Normally the SOURCE client — but managed scratch
 * (managed storage) lives on the DESTINATION backend while a managed encode names it as `source`, so a
 * read/delete of the scratch bucket must go to the destination client. In a single-backend
 * deployment both clients address the same store, so this is a no-op there. The guard on a
 * non-empty scratch bucket means an unconfigured (feature-off) deployment always uses the source
 * client, exactly as before.
 */
function readClientFor(bucket: string): S3Client {
  return config.scratch.bucket && bucket === config.scratch.bucket
    ? destinationClient
    : sourceClient
}

/**
 * Stream an object down to a local file, refusing to write more than `maxBytes` so a
 * caller can't point us at a huge (or endlessly streaming) object and ENOSPC the worker's
 * scratch disk. The declared ContentLength is checked up front as a fast reject; a running
 * byte counter enforces the same cap during the stream in case ContentLength is absent or
 * lies. On overflow the pipeline is torn down (partial file is cleaned by the caller's
 * per-job scratch rm). Returns the bytes actually received — the metering input_bytes
 * measure, from the same counter that enforces the cap. `onBytes` reports that counter on
 * success AND on stream failure: a cap-exceeded reject or mid-stream cut still moved real
 * bytes through the worker, and the FAILED usage event must carry them (a hostile oversized
 * upload would otherwise meter as free).
 */
export async function download(
  bucket: string,
  key: string,
  destPath: string,
  opts: { maxBytes?: number; onBytes?: (received: number) => void } = {}
): Promise<number> {
  const { maxBytes = config.limits.maxSourceBytes, onBytes } = opts
  assertSourceBucketAllowed(bucket)
  const out = await readClientFor(bucket).send(
    new GetObjectCommand({ Bucket: bucket, Key: key })
  )
  if (!out.Body) {
    throw new Error(`empty body for s3://${bucket}/${key}`)
  }
  const body = out.Body as Readable
  const declared = Number(out.ContentLength)
  if (Number.isFinite(declared) && declared > maxBytes) {
    // Tear down the live response stream — throwing without consuming/destroying it would
    // leak the source S3 socket until GC, undercutting the very DoS guard this adds.
    body.destroy()
    throw new Error(
      `source object too large: ${declared} bytes > ${maxBytes} limit for s3://${bucket}/${key}`
    )
  }

  let received = 0
  const cap = new Transform({
    transform(chunk: Buffer, _enc, cb) {
      received += chunk.length
      if (received > maxBytes) {
        cb(new Error(`source object exceeded ${maxBytes} bytes for s3://${bucket}/${key}`))
        return
      }
      cb(null, chunk)
    },
  })
  try {
    await pipeline(body, cap, createWriteStream(destPath))
  } finally {
    // Fires on failure too — the bytes were transferred whether or not the pipeline finished.
    // (The pre-stream rejects above never reach here: nothing was transferred.)
    onBytes?.(received)
  }
  return received
}

/** Multipart-upload a single local file to bucket/key. Returns the bytes uploaded (the local
 *  file's size — the metering output_bytes measure; no caller consumed the old key return). */
export async function uploadFile(
  bucket: string,
  key: string,
  filePath: string,
  contentType?: string
): Promise<number> {
  assertDestinationBucketAllowed(bucket)
  const { size } = await stat(filePath)
  const upload = new Upload({
    client: destinationClient,
    params: {
      Bucket: bucket,
      Key: key,
      Body: createReadStream(filePath),
      ContentType:
        contentType || mime.lookup(key) || 'application/octet-stream',
    },
    queueSize: 4,
    partSize: 5 * 1024 * 1024,
    leavePartsOnError: false,
  })
  await upload.done()
  return size
}

const UPLOAD_CONCURRENCY = 8

async function listFilesRecursive(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true })
  const nested = await Promise.all(
    entries.map((entry) => {
      const res = path.resolve(dir, entry.name)
      return entry.isDirectory() ? listFilesRecursive(res) : Promise.resolve([res])
    })
  )
  return nested.flat()
}

/**
 * Upload every file under `dir` to `bucket`, keyed `${prefix}/${pathRelativeToDir}`.
 * Returns the total bytes uploaded across all files (the metering output_bytes measure).
 */
export async function uploadDir(
  bucket: string,
  prefix: string,
  dir: string
): Promise<number> {
  const files = await listFilesRecursive(dir)
  const sizes = await mapLimit(files, UPLOAD_CONCURRENCY, (file) =>
    uploadFile(bucket, `${prefix}/${path.relative(dir, file)}`, file)
  )
  return sizes.reduce((total, size) => total + size, 0)
}

/** Delete a SOURCE object (used when privacy.retainSource === false). Named for the source
 *  side explicitly so it can never be wired to delete from the destination backend. */
export async function deleteSourceObject(
  bucket: string,
  key: string
): Promise<void> {
  assertSourceBucketAllowed(bucket)
  await readClientFor(bucket).send(
    new DeleteObjectCommand({ Bucket: bucket, Key: key })
  )
}

// --- Managed scratch presigning (managed storage). Scratch lives on the destination backend, so every
// presign below is minted with the destination client. These are storage primitives only; the
// key layout, ownership, and manifest labeling live in scratch.ts. ---

export interface PresignedPut {
  url: string
  /** Headers the client MUST send on the PUT (Content-Type when it was signed into the URL). */
  headers: Record<string, string>
}

/**
 * Presign a single-object PUT into `bucket/key` (the scratch bucket). When `contentType` is
 * given it is signed into the URL — S3 then rejects a PUT whose `Content-Type` header differs —
 * and returned in `headers` so the caller sends the matching header.
 */
export async function presignPut(
  bucket: string,
  key: string,
  opts: { contentType?: string; ttlSeconds: number }
): Promise<PresignedPut> {
  assertDestinationBucketAllowed(bucket)
  const command = new PutObjectCommand({
    Bucket: bucket,
    Key: key,
    ...(opts.contentType ? { ContentType: opts.contentType } : {}),
  })
  const url = await getSignedUrl(destinationClient, command, { expiresIn: opts.ttlSeconds })
  return { url, headers: opts.contentType ? { 'Content-Type': opts.contentType } : {} }
}

export interface ListedManagedObject {
  /** Full object key (includes the prefix). */
  key: string
  bytes: number
  /** Object LastModified from the listing. */
  lastModified?: Date
}

/**
 * List one page (≤1000 keys) under `prefix` on the destination backend — keys only, NO presigning.
 * Presigning is split out (`presignManagedGet`) so the caller can validate the required-artifact set
 * against this inventory and refuse BEFORE any URL is minted. `prefix`
 * is matched with a trailing '/' so a job's listing can't bleed into a sibling whose id is a string
 * prefix of this one; directory-marker keys are skipped. `truncated` reports the ≤1000-key cap.
 */
export async function listManagedObjects(
  bucket: string,
  prefix: string
): Promise<{ objects: ListedManagedObject[]; truncated: boolean }> {
  assertDestinationBucketAllowed(bucket)
  const listPrefix = prefix.endsWith('/') ? prefix : `${prefix}/`
  const listed = await destinationClient.send(
    new ListObjectsV2Command({ Bucket: bucket, Prefix: listPrefix, MaxKeys: 1000 })
  )
  const objects = (listed.Contents ?? [])
    .filter((o): o is typeof o & { Key: string } => typeof o.Key === 'string' && !o.Key.endsWith('/'))
    .map((o) => ({ key: o.Key, bytes: o.Size ?? 0, lastModified: o.LastModified }))
  return { objects, truncated: Boolean(listed.IsTruncated) }
}

/** Presign a single GET for a managed object on the destination backend. Local signing (no S3 call),
 *  called only AFTER required-artifact validation passes, so no URL is minted for an incomplete set. */
export async function presignManagedGet(
  bucket: string,
  key: string,
  ttlSeconds: number
): Promise<string> {
  assertDestinationBucketAllowed(bucket)
  return getSignedUrl(destinationClient, new GetObjectCommand({ Bucket: bucket, Key: key }), {
    expiresIn: ttlSeconds,
  })
}

/**
 * Read a managed object's bytes as UTF-8 text on the destination backend — used to parse HLS variant
 * playlists during required-artifact validation. Small objects only (playlists are tiny).
 */
export async function getManagedObjectText(bucket: string, key: string): Promise<string> {
  assertDestinationBucketAllowed(bucket)
  const out = await destinationClient.send(new GetObjectCommand({ Bucket: bucket, Key: key }))
  if (!out.Body) return ''
  return (await streamToBuffer(out.Body as Readable)).toString('utf8')
}

export type ScratchSourceProbe = 'readable' | 'not_found' | 'denied'

/**
 * HEAD a managed SOURCE object to prove GET readiness for a scratch-source/external-destination job
 * — using the SAME client a real encode reads the source with
 * (`readClientFor`, the destination backend for scratch). A HEAD on an EXISTING owned key needs only
 * `s3:GetObject`, never `s3:ListBucket`, so this can't over-require LIST the way probing a nonexistent
 * key does (a missing-ListBucket principal returns 403 for an absent key, masking a valid GetObject).
 * It also folds in availability: `readable` proves both the capability and the object's presence;
 * `not_found` is a deliberate, caller-actionable outcome (upload the bytes first), distinct from
 * `denied` (a real permission/storage failure → 503). Assumes the caller already validated ownership.
 */
export async function headScratchSource(bucket: string, key: string): Promise<ScratchSourceProbe> {
  assertSourceBucketAllowed(bucket)
  try {
    await readClientFor(bucket).send(new HeadObjectCommand({ Bucket: bucket, Key: key }))
    return 'readable'
  } catch (err) {
    return isNotFoundError(err) ? 'not_found' : 'denied'
  }
}

// --- Active scratch capability probe (managed storage). Static config +
// allowlist readiness can pass while the runtime IAM/credential lacks a permission the managed
// journey actually uses (PutObject to write renditions, ListBucket + GetObject to enumerate/presign
// at poll time, DeleteObject to honor retainSource=false). This probe exercises exactly those four
// against the SAME destination client + credentials, so a missing permission fails CLOSED with a
// deliberate 503 BEFORE any upload URL is handed out — never a surprise storage 500 mid-poll. ---

async function streamToBuffer(body: Readable): Promise<Buffer> {
  const chunks: Buffer[] = []
  for await (const chunk of body) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk))
  return Buffer.concat(chunks)
}

export type ScratchProbeResult = { ok: true } | { ok: false; reason: string }

/** The distinct scratch capabilities a flow can need — different operations need different subsets
 *, so a GET-only hybrid isn't rejected for lacking DELETE. */
export type ScratchCapability = 'PUT' | 'GET' | 'LIST' | 'DELETE'

/** True when an S3/MinIO error means "object not found" (vs a permission/network failure). Used to
 *  distinguish a benign vanished object from a real storage fault. */
export function isNotFoundError(err: unknown): boolean {
  const e = err as { name?: string; Code?: string; $metadata?: { httpStatusCode?: number } } | undefined
  return (
    e?.name === 'NoSuchKey' ||
    e?.name === 'NotFound' ||
    e?.Code === 'NoSuchKey' ||
    e?.$metadata?.httpStatusCode === 404
  )
}

/**
 * Prove ONLY the requested capabilities against the scratch bucket, using the destination client (the
 * exact creds a real managed encode/poll uses). The full set (PUT/GET/LIST/DELETE — the managed
 * upload/destination journey) round-trips a private `_readiness/<random>` sentinel (PUT → LIST-confirm
 * → GET-compare → DELETE), which proves GetObject against an object that DEFINITELY exists. GET is
 * therefore only ever validated with a live sentinel here; a GET-only scratch-source hybrid validates
 * read capability against its ACTUAL source object via `headScratchSource` instead (probing
 * an absent key would falsely require ListBucket). A subset without PUT (e.g. DELETE for
 * retainSource=false) probes each permission against a nonexistent key, which for idempotent DeleteObject
 * needs no ListBucket. Always cleans up the sentinel in `finally`. Reasons are non-secret; the sentinel
 * bytes are never logged.
 */
export async function probeScratchStorage(
  bucket: string,
  capabilities: readonly ScratchCapability[]
): Promise<ScratchProbeResult> {
  const wants = new Set(capabilities)
  const key = `_readiness/${randomBytes(16).toString('hex')}`
  const absentKey = `${key}-absent`
  const expected = randomBytes(32)
  let put = false
  try {
    if (wants.has('PUT')) {
      try {
        await destinationClient.send(
          new PutObjectCommand({ Bucket: bucket, Key: key, Body: expected, ContentType: 'application/octet-stream' })
        )
        put = true
      } catch {
        return { ok: false, reason: 'put_failed' }
      }
    }

    if (wants.has('LIST')) {
      let listed
      try {
        listed = await destinationClient.send(
          new ListObjectsV2Command({ Bucket: bucket, Prefix: '_readiness/', MaxKeys: 1000 })
        )
      } catch {
        return { ok: false, reason: 'list_failed' }
      }
      if (put && !(listed.Contents ?? []).some((o) => o.Key === key)) {
        return { ok: false, reason: 'list_missing_sentinel' }
      }
    }

    // GET is proven only via the PUT sentinel (an object known to exist). A GET-only hybrid does NOT
    // reach here — it validates GET against its real source object (headScratchSource), so we never
    // infer GetObject from a nonexistent-key response.
    if (wants.has('GET') && put) {
      let got: Buffer
      try {
        const out = await destinationClient.send(new GetObjectCommand({ Bucket: bucket, Key: key }))
        if (!out.Body) return { ok: false, reason: 'get_empty_body' }
        got = await streamToBuffer(out.Body as Readable)
      } catch {
        return { ok: false, reason: 'get_failed' }
      }
      if (!got.equals(expected)) return { ok: false, reason: 'get_mismatch' }
    }

    if (wants.has('DELETE')) {
      try {
        await destinationClient.send(new DeleteObjectCommand({ Bucket: bucket, Key: put ? key : absentKey }))
      } catch {
        return { ok: false, reason: 'delete_failed' } // DELETE is idempotent; 403 ⇒ capability missing
      }
    }

    return { ok: true }
  } finally {
    // Cleanup regardless of outcome — a failed mid-probe must not leave the sentinel behind. Only
    // needed when we actually PUT one; best-effort, and the bucket lifecycle rule sweeps any residue.
    if (put) {
      try {
        await destinationClient.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }))
      } catch {
        /* best-effort cleanup */
      }
    }
  }
}
