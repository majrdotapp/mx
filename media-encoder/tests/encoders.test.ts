/**
 * Encoder integration test — runs the real ffmpeg/sharp transforms against a tiny
 * generated clip. Gated on ffmpeg being present so CI without it stays green; in the
 * service's Docker image (static ffmpeg) and locally it exercises the actual ladder.
 */

import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'

import { describe, it, expect, beforeAll, afterAll } from 'vitest'

import { selectEncoder } from '../src/encoders'
import { transformImageFile } from '../src/encoders/image'
import { transformToHls, extractPoster } from '../src/encoders/video'

// Pure (no ffmpeg) — guards content-type coverage so a caller's accepted MIME can never
// silently 400 at enqueue. Especially the extension-fallback values (mime.lookup) that the
// happy-path soak traffic never exercises.
describe('selectEncoder content-type coverage', () => {
  it.each([
    ['video/mp4', 'video'],
    ['video/quicktime', 'video'],
    ['audio/mpeg', 'audio'],
    ['audio/x-wav', 'audio'],
    ['audio/aac', 'audio'],
    // mime.lookup('.aac') — the extension-fallback value, regression-guarded here.
    ['audio/x-aac', 'audio'],
    ['image/jpeg', 'image'],
    ['image/png', 'image'],
    ['image/heic', 'image'],
  ])('resolves an encoder for %s', (mime) => {
    expect(selectEncoder(mime)).toBeDefined()
  })

  it.each([
    'application/octet-stream',
    'video/webm',
    'image/gif',
    'text/plain',
    // Raw elementary streams are intentionally unsupported (no container timing → the
    // duration guard can't bound them and the HLS ladder math is unreliable).
    'video/h264',
    'video/h265',
  ])('returns undefined for unsupported %s', (mime) => {
    expect(selectEncoder(mime)).toBeUndefined()
  })
})

function ffmpegAvailable(): boolean {
  try {
    execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' })
    execFileSync('ffprobe', ['-version'], { stdio: 'ignore' })
    return true
  } catch {
    return false
  }
}

const RENDITIONS = [
  { name: '240p', height: 426, width: 240, videoBitrate: 400000, audioBitrate: 64000 },
]

const suite = ffmpegAvailable() ? describe : describe.skip

suite('encoders (ffmpeg)', () => {
  let dir: string
  let mp4: string
  let mp4hd: string
  let png: string

  beforeAll(() => {
    dir = mkdtempSync(path.join(os.tmpdir(), 'menc-test-'))
    mp4 = path.join(dir, 'source.mp4')
    mp4hd = path.join(dir, 'source-1280x720.mp4')
    png = path.join(dir, 'source.png')
    execFileSync('ffmpeg', [
      '-y',
      '-f', 'lavfi', '-i', 'testsrc=duration=2:size=320x240:rate=15',
      '-f', 'lavfi', '-i', 'sine=frequency=440:duration=2',
      '-shortest', '-pix_fmt', 'yuv420p', '-c:v', 'libx264', mp4,
    ], { stdio: 'ignore' })
    execFileSync('ffmpeg', [
      '-y',
      '-f', 'lavfi', '-i', 'testsrc=duration=1:size=1280x720:rate=10',
      '-f', 'lavfi', '-i', 'sine=frequency=440:duration=1',
      '-shortest', '-pix_fmt', 'yuv420p', '-c:v', 'libx264', mp4hd,
    ], { stdio: 'ignore' })
    execFileSync('ffmpeg', [
      '-y', '-f', 'lavfi', '-i', 'testsrc=size=200x100:duration=1',
      '-frames:v', '1', png,
    ], { stdio: 'ignore' })
  })

  afterAll(() => {
    rmSync(dir, { recursive: true, force: true })
  })

  it('encodes a video to HLS with a master playlist + segments', async () => {
    const out = path.join(dir, 'hls')
    const result = await transformToHls(mp4, out, RENDITIONS)

    expect(result.durationSec).toBeGreaterThanOrEqual(1)
    expect(result.aspectRatio).toBeCloseTo(320 / 240, 1)
    expect(result.renditions).toHaveLength(1)
    // 320x240 landscape source at "240p": actual output is the source-derived 320x240,
    // not the ladder's nominal portrait 240x426 (advertised resolution must be accurate).
    expect(result.renditions[0]).toMatchObject({ height: 240, width: 320 })
    // BANDWIDTH now includes peak video (400000 * 1.07 ≈ 428000) plus the audio rate.
    expect(result.renditions[0].bandwidth).toBeGreaterThanOrEqual(428000)

    expect(existsSync(path.join(out, 'playlist.m3u8'))).toBe(true)
    expect(existsSync(path.join(out, '240p.m3u8'))).toBe(true)
    expect(existsSync(path.join(out, '240p_000.ts'))).toBe(true)

    const master = await import('node:fs/promises').then((fs) =>
      fs.readFile(path.join(out, 'playlist.m3u8'), 'utf8')
    )
    expect(master).toContain('RESOLUTION=320x240')
    expect(master).toContain('240p.m3u8')
  }, 60_000)

  it('gives landscape sources real lower renditions (short-edge ladder)', async () => {
    const out = path.join(dir, 'hls-landscape')
    const ladder = [
      { name: '360p', height: 640, width: 360, videoBitrate: 800000, audioBitrate: 128000 },
      { name: '720p', height: 1280, width: 720, videoBitrate: 2800000, audioBitrate: 192000 },
    ]
    const result = await transformToHls(mp4hd, out, ladder)

    // 1280x720 landscape: 360p must be a real 640x360, 720p the native 1280x720 — distinct,
    // not two full-size variants.
    expect(result.renditions).toHaveLength(2)
    expect(result.renditions[0]).toMatchObject({ width: 640, height: 360 })
    expect(result.renditions[1]).toMatchObject({ width: 1280, height: 720 })

    const master = await import('node:fs/promises').then((fs) =>
      fs.readFile(path.join(out, 'playlist.m3u8'), 'utf8')
    )
    expect(master).toContain('RESOLUTION=640x360')
    expect(master).toContain('RESOLUTION=1280x720')
  }, 60_000)

  it('extracts a WebP poster frame', async () => {
    const out = path.join(dir, 'poster')
    const { aspectRatio } = await extractPoster(mp4, out)
    expect(existsSync(path.join(out, 'poster.webp'))).toBe(true)
    expect(aspectRatio).toBeCloseTo(320 / 240, 1)
  }, 60_000)

  it('transcodes an image to WebP and reports aspect ratio', async () => {
    const out = path.join(dir, 'image.webp')
    const { aspectRatio } = await transformImageFile(png, out, { maxWidth: 80 })
    expect(existsSync(out)).toBe(true)
    expect(aspectRatio).toBeCloseTo(200 / 100, 1)
  }, 60_000)

  it('does not upscale an image past its source width', async () => {
    const out = path.join(dir, 'image-big.webp')
    await transformImageFile(png, out, { maxWidth: 1080 })
    const sharp = (await import('sharp')).default
    const meta = await sharp(out).metadata()
    expect(meta.width).toBe(200) // source width preserved, not enlarged to 1080
  }, 60_000)
})
