/**
 * Audio encoder — lifted from majr api/src/lib/audio.ts. ffmpeg → AAC in an MP4/M4A
 * container with +faststart. Returns a manifest; writes no DB rows.
 *
 * (music-metadata extraction was commented out in majr; left out of v1. The manifest
 * carries `metadata: null` so the field exists for when it's turned on.)
 */

import { mkdir } from 'node:fs/promises'
import * as path from 'node:path'

import { config } from '../config'
import type { AudioManifest } from '../contract'
import { ffprobe, hardenedInput, runWithTimeout } from '../ffmpeg'
import {
  assertNotFfmpegPlaylist,
  assertSafeContainer,
  assertDurationWithinLimit,
  maxProbedDurationSec,
} from '../mediaGuard'
import { download, uploadFile } from '../storage'

import type { EncodeContext, EncodeResult } from './types'

export const supportedMimeTypes = [
  'audio/mp4',
  'audio/mpeg',
  'audio/vnd.wave',
  'audio/wave',
  'audio/x-aiff',
  'audio/x-m4a',
  'audio/x-wav',
  'audio/wav',
  'audio/aac',
  // mime.lookup('.aac') returns 'audio/x-aac' on a caller's extension-fallback path
  // (e.g. majr filedrop when S3 has no stored content-type), so accept it too — otherwise
  // a real .aac upload is rejected at enqueue with a 400 the happy path never exercises.
  'audio/x-aac',
]

/** Pure transform: local audio file in → M4A file out. Returns duration (seconds). */
export async function transformAudio(
  source: string,
  dest: string,
  opts: { bitrate?: string } = {}
): Promise<{ durationSec: number }> {
  // Reject manifest/playlist inputs before ffprobe/ffmpeg can open them (LFI guard).
  await assertNotFfmpegPlaylist(source)

  const probeData = await ffprobe(source)
  assertSafeContainer(probeData.format?.format_name)
  const audioStream = probeData.streams.find(
    (stream) => stream.codec_type === 'audio'
  )

  // Reject over-long sources before transcoding. ffmpeg auto-selects one audio stream (not
  // necessarily the first probed), so cap against the max duration across all streams +
  // container rather than a single stream. Unknown duration fails closed.
  assertDurationWithinLimit(maxProbedDurationSec(probeData), config.limits.maxDurationSec)

  const options = [
    '-y',
    '-acodec aac',
    `-b:a ${opts.bitrate ?? '192k'}`,
    '-vn',
    '-f mp4',
    '-movflags +faststart',
  ]

  const command = hardenedInput(source).outputOptions(options).output(dest)
  await runWithTimeout(command, 'audio transcode')

  // Prefer a finite stream duration, else the container duration (a non-numeric "N/A"
  // coerces to NaN, which a plain ?? wouldn't catch).
  const streamDuration = Number(audioStream?.duration)
  const formatDuration = Number(probeData.format?.duration)
  return {
    durationSec:
      Math.round(
        Number.isFinite(streamDuration)
          ? streamDuration
          : Number.isFinite(formatDuration)
            ? formatDuration
            : 0
      ) || 0,
  }
}

export async function encode(ctx: EncodeContext): Promise<EncodeResult> {
  const original = path.join(
    ctx.scratchDir,
    'original',
    path.basename(ctx.source.key)
  )
  const encoded = path.join(ctx.scratchDir, 'encoded', 'audio.m4a')
  await mkdir(path.dirname(original), { recursive: true })
  await mkdir(path.dirname(encoded), { recursive: true })

  // onBytes reports through download itself so a mid-stream failure (cap exceeded, network
  // cut) still surfaces the bytes it cost — not just the happy path.
  const inputBytes = await download(ctx.source.bucket, ctx.source.key, original, {
    onBytes: ctx.onInputBytes,
  })
  const { durationSec } = await transformAudio(original, encoded, {
    bitrate: ctx.outputs?.audio?.bitrate,
  })

  const key = `${ctx.destination.prefix}/audio.m4a`
  const outputBytes = await uploadFile(ctx.destination.bucket, key, encoded, 'audio/mp4')

  const manifest: AudioManifest = { type: 'audio', primary: { path: key, durationSec }, metadata: null }
  return { manifest, inputBytes, outputBytes }
}
