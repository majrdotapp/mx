import type { Manifest, Outputs } from '../contract'

export interface EncodeContext {
  jobId: string
  contentType: string
  source: { bucket: string; key: string }
  destination: { bucket: string; prefix: string }
  outputs?: Outputs
  /** Per-job scratch directory; the worker creates and removes it. */
  scratchDir: string
  /** Called with the source's byte count as soon as the download lands, BEFORE the transform —
   *  so a failed encode (e.g. ffmpeg rejecting hostile media after a 2 GiB download) can still
   *  meter the input cost it already incurred. */
  onInputBytes?: (bytes: number) => void
}

/** What an encode produced: the caller-facing manifest plus the byte measures the worker
 *  meters (from the storage layer's own counters — the same numbers that enforce caps). */
export interface EncodeResult {
  manifest: Manifest
  inputBytes: number
  outputBytes: number
}

export interface Encoder {
  supportedMimeTypes: string[]
  encode(ctx: EncodeContext): Promise<EncodeResult>
}
