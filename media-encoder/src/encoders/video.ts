/**
 * Video encoder — lifted from majr api/src/lib/video.ts. ffmpeg → HLS with up to five
 * renditions (240p–1080p) + a master playlist + a poster frame. Returns a manifest;
 * writes no DB rows.
 *
 * The rendition ladder, ffmpeg options, poster seek (0.350s) and aspect-ratio math are
 * preserved byte-for-byte from majr so encoded output (and thus playback fidelity) does
 * not drift on cutover. The only deliberate change: the master playlist is assembled in
 * rendition order after encoding (majr appended it mid-encode under Promise.all, which
 * left line order nondeterministic).
 */

import { mkdir, writeFile } from 'node:fs/promises'
import * as path from 'node:path'

import { config } from '../config'
import { mapLimit } from '../concurrency'
import type { Rendition, VideoManifest } from '../contract'
import ffmpeg, { ffprobe, hardenedInput, runWithTimeout } from '../ffmpeg'
import {
  assertNotFfmpegPlaylist,
  assertSafeContainer,
  assertDurationWithinLimit,
  maxProbedDurationSec,
} from '../mediaGuard'
import { download, uploadDir } from '../storage'

import { transformImageFile } from './image'
import type { EncodeContext, EncodeResult } from './types'

// Container formats only. Raw elementary-stream types (video/h264, video/h265) are
// intentionally NOT accepted: an Annex-B bitstream carries no container timing, so ffprobe
// reports no finite duration — which the duration cap (correctly) fails closed on — and the
// HLS ladder's framerate/duration/aspect math would be unreliable regardless. Callers upload
// containers (phones produce mov/mp4); a raw type now gets a clean 400 at enqueue instead of
// a confusing mid-encode failure.
export const supportedMimeTypes = [
  'video/mp4',
  'video/mpeg',
  'video/quicktime',
  'video/x-m4v',
]

interface RenditionSpec {
  name: string
  height: number
  width: number
  videoBitrate: number
  audioBitrate: number
}

// Verbatim from majr (portrait-oriented mobile ladder); `name` is the label/selector.
const RENDITIONS: RenditionSpec[] = [
  { name: '240p', height: 426, width: 240, videoBitrate: 400000, audioBitrate: 64000 },
  { name: '360p', height: 640, width: 360, videoBitrate: 800000, audioBitrate: 128000 },
  { name: '480p', height: 842, width: 480, videoBitrate: 1400000, audioBitrate: 192000 },
  { name: '720p', height: 1280, width: 720, videoBitrate: 2800000, audioBitrate: 192000 },
  { name: '1080p', height: 1920, width: 1080, videoBitrate: 5000000, audioBitrate: 256000 },
]

const segmentDuration = 6
const maxBitrateRatio = 1.07
const rateMonitorBufferRatio = 1.5

// Exported as the narrowest production seam for the encoded-output comparator // prerequisite): the comparator's in-container driver calls THIS function so each image
// under test uses its own baked-in default ladder, never a host-supplied copy. `encode()`
// (below) is the only production caller; exporting the selector selects the same ladder as
// before. Returns FRESH copies (never the shared `RENDITIONS` array or its rung objects) so an
// external caller that sorts/appends/edits the result can't corrupt the default ladder for later
// `encode()` calls in the same process — the rungs are flat, so a spread is a full clone.
export function selectRenditions(requested?: readonly string[]): RenditionSpec[] {
  const copies = (rungs: readonly RenditionSpec[]): RenditionSpec[] => rungs.map((r) => ({ ...r }))
  if (!requested || requested.length === 0) return copies(RENDITIONS)
  const set = new Set(requested)
  const chosen = RENDITIONS.filter((r) => set.has(r.name))
  return copies(chosen.length ? chosen : RENDITIONS)
}

function getAspectRatio(
  width?: number,
  height?: number,
  rotation?: string | number
): number | undefined {
  const rot = +(rotation ?? 0) || undefined
  if (rot === 90 || rot === 270 || rot === -90) {
    return width && height ? height / width : undefined
  }
  return width && height ? width / height : undefined
}

/**
 * Display-matrix rotation in degrees (normalized 0–359). ffprobe exposes it in different
 * places across versions/containers — `tags.rotate`, a `side_data_list` Display Matrix
 * entry, or the top-level `rotation` — so check all three. (Sign doesn't matter for the
 * 90/270 swap we care about.)
 */
function getRotation(videoStream: ffmpeg.FfprobeStream): number {
  const sideData =
    (videoStream as { side_data_list?: Array<{ rotation?: number }> })
      .side_data_list ?? []
  const candidates: Array<number | string | undefined> = [
    (videoStream.tags as { rotate?: string | number } | undefined)?.rotate,
    ...sideData.map((sd) => sd?.rotation),
    videoStream.rotation,
  ]
  for (const c of candidates) {
    const n = Number(c)
    if (Number.isFinite(n) && n !== 0) {
      return ((Math.round(n) % 360) + 360) % 360
    }
  }
  return 0
}

/** Round down to the nearest even number (≥2); yuv420p/H.264 require even dimensions. */
const makeEven = (n: number): number => Math.max(2, n - (n % 2))

interface HlsResult {
  durationSec: number
  aspectRatio?: number
  renditions: (RenditionSpec & { bandwidth: number })[]
}

/** Pure transform: local video file in → HLS (playlist + renditions + segments) out. */
export async function transformToHls(
  source: string,
  destDir: string,
  renditions: RenditionSpec[]
): Promise<HlsResult> {
  await mkdir(destDir, { recursive: true })

  // Reject manifest/playlist inputs before ffprobe/ffmpeg can open them (LFI guard).
  await assertNotFfmpegPlaylist(source)

  const probeData = await ffprobe(source)
  // Defense in depth: reject if ffprobe selected a container that can pull external files.
  assertSafeContainer(probeData.format?.format_name)
  const audioStream = probeData.streams.find((s) => s.codec_type === 'audio')
  const videoStream = probeData.streams.find((s) => s.codec_type === 'video')
  if (!videoStream) throw new Error('source has no video stream')

  // Reject over-long sources before encoding. Use the max duration across all streams +
  // container (not just the video stream): the HLS command encodes audio without -shortest,
  // so a short video with a long audio stream would otherwise bypass the cap. Unknown/
  // non-finite duration fails closed.
  assertDurationWithinLimit(maxProbedDurationSec(probeData), config.limits.maxDurationSec)

  const sourceWidth = videoStream.width
  const sourceHeight = videoStream.height
  // ffprobe may report a non-numeric bitrate ("N/A" for VBR/unknown) → guard against NaN,
  // which would otherwise produce `-b:a NaN` and fail the encode.
  const probedAudioBitrate = parseInt((audioStream?.bit_rate as string) ?? '', 10)
  const sourceAudioBitrate = Number.isFinite(probedAudioBitrate)
    ? probedAudioBitrate
    : 128000

  // keyframe interval = ~2s of frames (default 50 ≈ 25fps), parsed from "num/den".
  let keyFramesInterval = 50
  const frameRate = videoStream.r_frame_rate
  if (frameRate) {
    const [num, den] = frameRate.split('/').map((n) => Number(n))
    if (Number.isFinite(num) && Number.isFinite(den) && den !== 0) {
      keyFramesInterval = Math.round((num / den) * 2)
    }
  }

  const staticOptions = [
    '-c:a aac',
    '-ar 48000',
    '-c:v h264',
    '-crf 28',
    '-profile:v main',
    '-pix_fmt yuv420p',
    `-g ${keyFramesInterval}`,
    `-keyint_min ${keyFramesInterval}`,
    `-hls_time ${segmentDuration}`,
    '-hls_playlist_type vod',
  ]

  // Effective (display) source dimensions: ffmpeg autorotates by default, so a phone upload
  // whose frames are landscape with a 90°/270° rotation matrix is filtered to portrait
  // before scaling. Mirror getAspectRatio's rotation handling so advertised dimensions match
  // the real output.
  const rotation = getRotation(videoStream)
  const rotated = rotation === 90 || rotation === 270
  const effW = rotated ? sourceHeight : sourceWidth
  const effH = rotated ? sourceWidth : sourceHeight

  // Output dimensions per rendition. The ladder's `width` is the SHORT-edge target
  // (240..1080 = "240p".."1080p"); clamp it to the source's short edge (never upscale) and
  // let the long edge scale proportionally. Orientation-aware: for a landscape source the
  // short edge is the height, for portrait it's the width — so a landscape upload gets real
  // lower renditions instead of duplicate full-size variants. Even dims for yuv420p/H.264.
  const srcShort = effW && effH ? Math.min(effW, effH) : undefined
  const srcLong = effW && effH ? Math.max(effW, effH) : undefined
  const landscape = (effW ?? 0) >= (effH ?? 0)

  const sized = renditions.map((r) => {
    const outShort = makeEven(srcShort ? Math.min(r.width, srcShort) : r.width)
    const outLong =
      srcShort && srcLong
        ? makeEven(Math.round((srcLong * outShort) / srcShort))
        : makeEven(r.height)
    return {
      ...r,
      width: landscape ? outLong : outShort,
      height: landscape ? outShort : outLong,
      scale: landscape ? `scale=w=-2:h=${outShort}` : `scale=w=${outShort}:h=-2`,
      shortEdge: outShort,
    }
  })

  // Drop renditions that collapsed onto an already-emitted short edge (source smaller than
  // the requested rung) so we don't encode duplicate variants. The ladder is ascending, so
  // this keeps the smallest-named occurrence.
  const seenShort = new Set<number>()
  const specs = sized.filter((r) => {
    if (seenShort.has(r.shortEdge)) return false
    seenShort.add(r.shortEdge)
    return true
  })

  const encodeRendition = (r: (typeof specs)[number]): Promise<void> => {
    const maxAudioBitrate = Math.min(r.audioBitrate, sourceAudioBitrate)
    const maxVideoBitrate = r.videoBitrate * maxBitrateRatio
    const bufferSize = r.videoBitrate * rateMonitorBufferRatio

    const options = [
      ...staticOptions,
      `-vf ${r.scale}`,
      `-b:v ${r.videoBitrate}`,
      `-maxrate ${maxVideoBitrate}`,
      `-bufsize ${bufferSize}`,
      `-b:a ${maxAudioBitrate}`,
      `-hls_segment_filename ${destDir}/${r.name}_%03d.ts`,
    ]

    const command = hardenedInput(source)
      .outputOptions(options)
      .output(`${destDir}/${r.name}.m3u8`)
    return runWithTimeout(command, `hls ${r.name}`)
  }

  // Bounded concurrency (was: all renditions at once) so a single job can't spawn five
  // ffmpeg processes and saturate CPU/scratch.
  await mapLimit(specs, config.limits.renditionConcurrency, encodeRendition)

  // Master playlist, assembled deterministically in ladder order.
  let masterPlaylist = '#EXTM3U\n#EXT-X-VERSION:3\n'
  const renditionMeta = specs.map((r) => {
    // BANDWIDTH = peak video (maxrate) + the audio actually used, per HLS ABR. Under-
    // reporting (video-only) can make constrained clients pick a variant they can't sustain.
    const bandwidth =
      Math.round(r.videoBitrate * maxBitrateRatio) +
      Math.min(r.audioBitrate, sourceAudioBitrate)
    masterPlaylist += `#EXT-X-STREAM-INF:BANDWIDTH=${bandwidth},RESOLUTION=${r.width}x${r.height}\n${r.name}.m3u8\n`
    return { ...r, bandwidth }
  })
  await writeFile(path.join(destDir, 'playlist.m3u8'), masterPlaylist)

  // Prefer a finite stream duration, else the container duration. A plain ?? wouldn't catch
  // a non-numeric "N/A" stream duration (which coerces to NaN).
  const streamDuration = Number(videoStream.duration)
  const formatDuration = Number(probeData.format?.duration)
  const durationSec =
    Math.round(
      Number.isFinite(streamDuration)
        ? streamDuration
        : Number.isFinite(formatDuration)
          ? formatDuration
          : 0
    ) || 0

  return {
    durationSec,
    aspectRatio: getAspectRatio(sourceWidth, sourceHeight, rotation),
    renditions: renditionMeta,
  }
}

/** Extract a poster frame at 0.350s and encode it to WebP (poster.webp in destDir). */
export async function extractPoster(
  source: string,
  destDir: string
): Promise<{ aspectRatio?: number }> {
  await mkdir(destDir, { recursive: true })
  const screenshotPath = `${source}.png`

  // Extract the poster frame with an explicit single-frame ffmpeg run rather than
  // fluent-ffmpeg's `.screenshots({count})`, which spawns its own UNBOUNDED, non-whitelisted
  // ffprobe (to turn a count into percentage timemarks) before the process runWithTimeout
  // controls — a crafted source could stall that internal probe and tie up the worker.
  const command = hardenedInput(source)
    .outputOptions(['-ss', '00:00:00.350', '-frames:v', '1', '-an'])
    .output(screenshotPath)
  await runWithTimeout(command, 'poster')

  return transformImageFile(screenshotPath, path.join(destDir, 'poster.webp'))
}

export async function encode(ctx: EncodeContext): Promise<EncodeResult> {
  const original = path.join(
    ctx.scratchDir,
    'original',
    path.basename(ctx.source.key)
  )
  const encodedDir = path.join(ctx.scratchDir, 'encoded')
  await mkdir(path.dirname(original), { recursive: true })

  // onBytes reports through download itself so a mid-stream failure (cap exceeded, network
  // cut) still surfaces the bytes it cost — not just the happy path.
  const inputBytes = await download(ctx.source.bucket, ctx.source.key, original, {
    onBytes: ctx.onInputBytes,
  })

  const selected = selectRenditions(ctx.outputs?.video?.renditions)
  const { durationSec, aspectRatio, renditions } = await transformToHls(
    original,
    encodedDir,
    selected
  )

  let poster: { aspectRatio?: number } | undefined
  if (ctx.outputs?.video?.poster !== false) {
    poster = await extractPoster(original, encodedDir)
  }

  const prefix = ctx.destination.prefix
  const outputBytes = await uploadDir(ctx.destination.bucket, prefix, encodedDir)

  const manifestRenditions: Rendition[] = renditions.map((r) => ({
    height: r.height,
    width: r.width,
    bandwidth: r.bandwidth,
    path: `${prefix}/${r.name}.m3u8`,
  }))

  const manifest: VideoManifest = {
    type: 'video',
    primary: {
      path: `${prefix}/playlist.m3u8`,
      aspectRatio,
      durationSec,
    },
    poster: poster
      ? { path: `${prefix}/poster.webp`, aspectRatio: poster.aspectRatio }
      : undefined,
    renditions: manifestRenditions,
  }
  return { manifest, inputBytes, outputBytes }
}
