import {
  AudioOutputsSchema,
  ImageOutputsSchema,
  VideoOutputsSchema,
  type Outputs,
} from '../contract'
import * as audio from './audio'
import * as image from './image'
import type { Encoder } from './types'
import * as video from './video'

export type MediaKind = 'video' | 'audio' | 'image'

// The kind → encoder pairing is declared here (the encoders themselves only carry supportedMimeTypes),
// so a content type resolves to a media kind without each encoder re-declaring one.
const kinded: ReadonlyArray<{ kind: MediaKind; encoder: Encoder }> = [
  { kind: 'video', encoder: video },
  { kind: 'audio', encoder: audio },
  { kind: 'image', encoder: image },
]
const encoders: Encoder[] = kinded.map((k) => k.encoder)

/** Pick the encoder whose supportedMimeTypes includes the content type. */
export function selectEncoder(contentType: string): Encoder | undefined {
  return encoders.find((e) => e.supportedMimeTypes.includes(contentType))
}

/** The media kind a content type encodes to, or undefined when no encoder supports it. */
export function mediaKindForContentType(contentType: string): MediaKind | undefined {
  return kinded.find((k) => k.encoder.supportedMimeTypes.includes(contentType))?.kind
}

/**
 * The EFFECTIVE encoder options for a request, with every default applied. The wire `outputs` object is optional and its media sub-objects each carry schema
 * defaults, so two semantically identical requests — one omitting `outputs`, one spelling the
 * defaults out — describe the SAME encode. This resolves both to one canonical, fixed-field-order
 * shape for the run-token fingerprint, so a cosmetic re-POST is an idempotent `match`, not a
 * `conflict`. Only the sub-object for the request's media kind is considered (an image encode ignores
 * a stray `outputs.video`), and an omitted video `renditions` (auto-selected at encode time from the
 * source's real dimensions — a runtime decision unavailable here) canonicalizes to a stable `'auto'`
 * sentinel so two auto requests still match. Fields are emitted in a FIXED order; the only array
 * (renditions) preserves its meaningful order.
 */
export function effectiveEncoderOptions(
  contentType: string,
  outputs: Outputs | undefined
): Record<string, unknown> {
  switch (mediaKindForContentType(contentType)) {
    case 'image': {
      const { format, maxWidth } = ImageOutputsSchema.parse(outputs?.image ?? {})
      return { kind: 'image', format, maxWidth }
    }
    case 'audio': {
      const { format, bitrate } = AudioOutputsSchema.parse(outputs?.audio ?? {})
      return { kind: 'audio', format, bitrate }
    }
    case 'video': {
      const v = VideoOutputsSchema.parse(outputs?.video ?? {})
      return {
        kind: 'video',
        format: v.format,
        poster: v.poster,
        renditions: v.renditions ? [...v.renditions] : 'auto',
      }
    }
    default:
      // No encoder for this content type — enqueue rejects it (unsupported_type) before the token is
      // ever used; emit a deterministic shape so hashing is still stable if it is reached out-of-band.
      return { kind: 'unknown' }
  }
}

export { audio, image, video }
export type { Encoder, EncodeContext, EncodeResult } from './types'
