/**
 * Encoded-output comparator — record schema, exit codes, and comparison contract.
 *
 * This is the TypeScript replacement for the removed Bash golden framework. It is designed
 * around the failure modes found in that framework: strict Zod validation of the driver's
 * records (no malformed record slips through), decimal non-truncating tolerances, required
 * artifacts per media kind, and deterministic documented exit codes.
 *
 * Dev tooling only — nothing here is copied into the production image (the Dockerfile copies
 * `src/` only; this lives under `scripts/`). Run with `tsx`.
 */
import { z } from 'zod'

/** Media classes the comparator understands (a sample's encoder route). */
export const KIND = z.enum(['video', 'audio', 'image'])
export type Kind = z.infer<typeof KIND>

/**
 * Deterministic, documented process exit codes. The CLI returns exactly one of these; the
 * negative-test suite asserts them exactly.
 */
export const EXIT = {
  /** Every applicable comparison was within tolerance / semantically equivalent. */
  PASS: 0,
  /** Both images encoded successfully, but an output differs beyond tolerance (a real finding). */
  DIFF: 1,
  /** CLI misuse or a missing host dependency (bad args, no docker/ffprobe). */
  USAGE: 2,
  /**
   * Verification could not be trusted: a docker/driver run failed, a manifest was
   * missing/empty/malformed/error-bearing, zero samples succeeded, a required artifact or output
   * class was missing, or an output could not be probed. An INTEGRITY result is never a "pass".
   */
  INTEGRITY: 3,
} as const
export type ExitCode = (typeof EXIT)[keyof typeof EXIT]

/**
 * A fatal comparator condition carrying the exact process exit code to return. Lives here (not
 * in cli.ts) so the pure `core` layer can throw it and be unit-tested without importing the CLI.
 * `code` is almost always EXIT.INTEGRITY (verification could not be trusted).
 */
export class ComparatorError extends Error {
  constructor(
    message: string,
    readonly code: number,
  ) {
    super(message)
    this.name = 'ComparatorError'
  }
}

/** Output-size tolerance (percent) by size class. Decimal, inclusive at the boundary. */
export const SIZE_TOLERANCE_PCT = { segment: 15, audio: 10, webp: 20 } as const
export type SizeClass = keyof typeof SIZE_TOLERANCE_PCT

export const DURATION_TOLERANCE_SEC = 0.5
/** Per-rendition segment-count tolerance (applied to EACH rendition, not the aggregate). */
export const SEGMENT_COUNT_TOLERANCE = 1
/** Wall-clock regression beyond this (percent) on any real sample is flagged for investigation. */
export const WALLCLOCK_REGRESSION_PCT = 25
/**
 * Hard ceiling for a single host-ffprobe invocation. A hung ffprobe on a corrupt artifact — the
 * exact case the probe is meant to catch — must surface as an INTEGRITY failure, not block forever.
 */
export const PROBE_TIMEOUT_MS = 60_000

/**
 * Required output artifacts by media kind, expressed as minimum counts per file class. A
 * successful sample that is missing any of these fails the gate (INTEGRITY), so a "success"
 * record with no real output can never pass.
 */
export const REQUIRED_ARTIFACTS: Record<
  Kind,
  { cls: 'playlist' | 'segment' | 'audio' | 'webp'; min: number; desc: string }[]
> = {
  video: [
    { cls: 'playlist', min: 2, desc: 'master + ≥1 variant .m3u8' },
    { cls: 'segment', min: 1, desc: '≥1 .ts segment' },
    { cls: 'webp', min: 1, desc: 'poster.webp' },
  ],
  audio: [{ cls: 'audio', min: 1, desc: '.m4a' }],
  image: [{ cls: 'webp', min: 1, desc: '.webp' }],
}

// --- Driver record schemas (strict: any unexpected shape is a MALFORMED record) --------------

const Rendition = z
  .object({
    name: z.string(),
    width: z.number().int().positive(),
    height: z.number().int().positive(),
    bandwidth: z.number().int().positive(),
  })
  .strict()

const VideoResult = z
  .object({
    hls: z
      .object({
        durationSec: z.number().nonnegative(),
        aspectRatio: z.number().positive().nullable().optional(),
        renditions: z.array(Rendition).min(1),
      })
      .strict(),
    poster: z.object({ aspectRatio: z.number().positive().nullable().optional() }).strict(),
  })
  .strict()

const AudioResult = z.object({ durationSec: z.number().nonnegative() }).strict()
const ImageResult = z.object({ aspectRatio: z.number().positive().nullable().optional() }).strict()

/**
 * A successful sample record emitted by driver.cjs. Discriminated on `kind` so the `result`
 * shape is strictly tied to the media class — a video record with an audio `result` (or an extra
 * key anywhere) fails validation and is treated as malformed.
 *
 * `dir` is the driver-chosen, collision-checked output subdirectory for this sample (a sanitized,
 * hashed form of the FULL filename incl. extension). The comparator uses this value verbatim for
 * its output lookup — it is never re-derived host-side — so `sample.mp3` and `sample.m4a` can
 * never resolve to the same directory and be compared against each other.
 */
export const SuccessRecord = z.discriminatedUnion('kind', [
  z.object({ file: z.string().min(1), dir: z.string().min(1), kind: z.literal('video'), ms: z.number().nonnegative(), result: VideoResult }).strict(),
  z.object({ file: z.string().min(1), dir: z.string().min(1), kind: z.literal('audio'), ms: z.number().nonnegative(), result: AudioResult }).strict(),
  z.object({ file: z.string().min(1), dir: z.string().min(1), kind: z.literal('image'), ms: z.number().nonnegative(), result: ImageResult }).strict(),
])
export type SuccessRecord = z.infer<typeof SuccessRecord>

/** A failed sample record. `kind` may be `unknown` for an unsupported input type. */
export const ErrorRecord = z
  .object({ file: z.string().min(1), kind: z.string().min(1), error: z.string().min(1) })
  .strict()
export type ErrorRecord = z.infer<typeof ErrorRecord>

/** Normalized ffprobe view of one output artifact — the arch-stable fields we compare. */
export interface NormalizedProbe {
  format_name: string
  duration: number
  streams: {
    codec_type?: string
    codec_name?: string
    profile?: string
    pix_fmt?: string
    width?: number
    height?: number
    r_frame_rate?: string
    sample_rate?: string
    channels?: number
    color_space?: string
    color_transfer?: string
    color_primaries?: string
  }[]
}
