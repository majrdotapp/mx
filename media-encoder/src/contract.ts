/**
 * The `/v1` contract — product-neutral. The service knows nothing about majr's
 * (or any caller's) database; it takes a source object + desired outputs and returns
 * a rendition manifest via a signed callback.
 *
 * Naming note: `source` here is the source *object* (bucket+key), matching the
 * approved plan. `caller` is the provenance/metering slug (seo's `source` concept).
 */

import { z } from 'zod'

export const ObjectRefSchema = z
  .object({
    bucket: z.string().min(1),
    key: z.string().min(1),
  })
  .strict()

export const DestinationSchema = z
  .object({
    bucket: z.string().min(1),
    // Object key prefix under which all outputs are written, e.g. "<uploadId>".
    // No absolute keys or ".." segments.
    prefix: z
      .string()
      .min(1)
      .max(512)
      .refine((p) => !p.startsWith('/') && !p.split('/').includes('..'), {
        message: 'prefix must not start with "/" or contain a ".." segment',
      }),
  })
  .strict()

export const RENDITION_HEIGHTS = ['240p', '360p', '480p', '720p', '1080p'] as const

export const VideoOutputsSchema = z
  .object({
    format: z.literal('hls').default('hls'),
    renditions: z.array(z.enum(RENDITION_HEIGHTS)).nonempty().optional(),
    poster: z.boolean().default(true),
  })
  .strict()

export const AudioOutputsSchema = z
  .object({
    format: z.literal('m4a').default('m4a'),
    // Constrained so it can't smuggle whitespace/extra ffmpeg flags into `-b:a`.
    bitrate: z
      .string()
      .regex(/^\d+(\.\d+)?[kKmM]?$/, {
        message: 'bitrate must look like "192k", "1.5M", or "192000"',
      })
      .default('192k'),
  })
  .strict()

export const ImageOutputsSchema = z
  .object({
    format: z.literal('webp').default('webp'),
    maxWidth: z.number().int().positive().max(10_000).default(1080),
  })
  .strict()

export const OutputsSchema = z
  .object({
    video: VideoOutputsSchema.optional(),
    audio: AudioOutputsSchema.optional(),
    image: ImageOutputsSchema.optional(),
  })
  .strict()

export const CallbackSchema = z
  .object({
    // Must be http(s): the worker delivers via fetch, so ftp:/mailto:/data: URLs
    // would pass z.url() but could never receive the completion callback.
    url: z
      .string()
      .url()
      .refine(
        (u) => {
          try {
            return ['http:', 'https:'].includes(new URL(u).protocol)
          } catch {
            return false
          }
        },
        { message: 'callback.url must be http(s)' }
      ),
  })
  .strict()

export const PrivacySchema = z
  .object({
    // false => the service deletes the source object after a successful encode.
    retainSource: z.boolean().default(true),
  })
  .strict()

export const EncodeRequestSchema = z
  .object({
    /**
     * Caller-supplied idempotency key; also the BullMQ job id. majr passes uploadId.
     * Constrained so it is safe as a filesystem path segment (scratch dir) and object-key
     * segment — no path separators or ".." traversal.
     */
    jobId: z.string().regex(/^[A-Za-z0-9_-]{1,255}$/, {
      message: 'jobId must be 1-255 chars of [A-Za-z0-9_-]',
    }),
    /** Provenance + per-caller metering key, e.g. "majr". OPTIONAL (managed storage): omitted =>
     *  defaults at the edge to the product the credential resolves to (key-only onboarding, no
     *  product-slug handoff). When a key-authed caller DOES supply it, it must EQUAL that product
     *  (mismatch => 400). No length cap: the identity store accepts any non-empty name, so capping
     *  here would leave long-named products with no valid request; logs truncate instead. */
    caller: z.string().min(1).optional(),
    /** MIME of the source object; selects the encoder. */
    contentType: z.string().min(1).max(255),
    source: ObjectRefSchema,
    /** OPTIONAL (managed storage): omitted => the edge assigns the managed scratch destination
     *  `outputs/{account}/{product}/{jobId}` and stamps the job `managedDestination`. */
    destination: DestinationSchema.optional(),
    outputs: OutputsSchema.optional(),
    /** OPTIONAL (managed storage): omitted => polling-first — the worker skips callback delivery and the
     *  caller polls `GET /v1/jobs/{jobId}`. When supplied, delivery is unchanged. */
    callback: CallbackSchema.optional(),
    privacy: PrivacySchema.optional(),
  })
  .strict()

export type EncodeRequest = z.infer<typeof EncodeRequestSchema>
export type ObjectRef = z.infer<typeof ObjectRefSchema>
export type Destination = z.infer<typeof DestinationSchema>
export type Callback = z.infer<typeof CallbackSchema>

/**
 * The `POST /v1/uploads` request (managed temporary scratch). The whole body is
 * optional; an empty body is accepted. `contentType`, if given, is signed into the presigned
 * PUT (S3 then enforces the header on upload) and echoed back in `upload.headers`.
 */
export const UploadRequestSchema = z
  .object({ contentType: z.string().min(1).max(255).optional() })
  .strict()
export type UploadRequest = z.infer<typeof UploadRequestSchema>

/** The `POST /v1/uploads` 201 response: where to PUT the bytes, and the `source` to hand to
 *  `POST /v1/encode`. `upload.urlExpiresAt` is when the presigned PUT URL stops working. */
export interface UploadContract {
  uploadId: string
  source: { bucket: string; key: string }
  upload: {
    url: string
    method: 'PUT'
    headers: Record<string, string>
    urlExpiresAt: string
  }
  note: string
}

/**
 * The encode request AFTER edge normalization: `caller` and `destination` are concrete (the body
 * value, or the credential-derived / managed-scratch defaults); `callback` stays optional
 * (polling-first). This is the shape the queue payload carries, so the worker never re-derives a
 * default — retained older payloads (which always carried caller + destination + callback)
 * satisfy it unchanged.
 */
export type NormalizedEncodeRequest = Omit<EncodeRequest, 'caller' | 'destination'> & {
  caller: string
  destination: Destination
}
export type Outputs = z.infer<typeof OutputsSchema>
export type VideoOutputs = z.infer<typeof VideoOutputsSchema>
export type AudioOutputs = z.infer<typeof AudioOutputsSchema>
export type ImageOutputs = z.infer<typeof ImageOutputsSchema>

// --- Manifest (what the encoders return; carried in the completion callback) ---

export interface Rendition {
  height: number
  width?: number
  bandwidth: number
  path: string
}

export interface VideoManifest {
  type: 'video'
  primary: { path: string; aspectRatio?: number; durationSec: number }
  poster?: { path: string; aspectRatio?: number }
  renditions: Rendition[]
}

export interface AudioManifest {
  type: 'audio'
  primary: { path: string; durationSec: number }
  metadata?: Record<string, unknown> | null
}

export interface ImageManifest {
  type: 'image'
  primary: { path: string; aspectRatio?: number }
}

export type Manifest = VideoManifest | AudioManifest | ImageManifest

// --- Managed outputs (managed storage): structured, HLS-aware. Returned on GET /v1/jobs/{id}
// for a SUCCEEDED managed job, IN ADDITION to `manifest`. Never a flat unlabeled list. ---

export type PrimaryPlaybackKind = 'hls' | 'audio' | 'image'

/** The single entry point the agent should treat as "the output": the master `.m3u8` (video,
 *  `kind:"hls"`), the `.m4a` (audio), or the `.webp` (image). `path` indexes into `outputs[]`. */
export interface PrimaryPlayback {
  kind: PrimaryPlaybackKind
  path: string
}

/** One managed object: a presigned GET plus the two DISTINCT expiries. */
export interface ManagedOutput {
  /** Full object key, exactly as it appears in the manifest (`${prefix}/…`). Preserve the layout
   *  below the destination prefix when re-hosting so an HLS playlist's relative refs resolve. */
  path: string
  bytes: number
  /** Presigned GET. An individual-object URL, NOT a streamable HLS package: an `.m3u8`'s
   *  relative segment/variant references are unsigned, so download the whole prefix and re-host. */
  url: string
  /** When `url` stops working (~OUTPUT_PRESIGN_TTL_SECONDS, ≈1h). Re-poll to mint a fresh one. */
  urlExpiresAt: string
  /** When the object itself is lifecycle-deleted (≈72h). Distinct from `urlExpiresAt`. */
  objectExpiresAt: string
}

/** The structured managed result. `primaryPlayback.path` / `poster.path` index into `outputs`. */
export interface ManagedOutputResult {
  manifest: Manifest | null
  primaryPlayback: PrimaryPlayback
  poster?: { path: string }
  /** The COMPLETE object inventory under the prefix — download all, preserving relative paths. */
  outputs: ManagedOutput[]
  storage: 'managed-temporary'
}

export type JobStatus = 'QUEUED' | 'PROCESSING' | 'SUCCEEDED' | 'FAILED'

export interface CallbackPayload {
  jobId: string
  caller: string
  status: Extract<JobStatus, 'SUCCEEDED' | 'FAILED'>
  error: string | null
  manifest: Manifest | null
}
