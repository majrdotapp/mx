/**
 * Image encoder — lifted from majr api/src/lib/image.ts. HEIC→PNG via heic-convert,
 * then sharp → WebP (EXIF-rotated, resized). Returns a manifest; writes no DB rows.
 */

import { readFile, mkdir } from 'node:fs/promises'
import * as path from 'node:path'

import convert from 'heic-convert'
import decodeHeic from 'heic-decode'
import sharp, { Sharp } from 'sharp'

import { config } from '../config'
import type { ImageManifest } from '../contract'
import { download, uploadFile } from '../storage'

import type { EncodeContext, EncodeResult } from './types'

/**
 * Reject a HEIC whose declared pixel count exceeds the limit BEFORE heic-convert decodes it
 * to a full w*h*4 RGBA buffer (a tiny file can declare enormous dimensions → OOM). Uses
 * heic-decode's lazy handles, which expose width/height from the container header without
 * decoding pixels — deliberately NOT sharp: the runtime image's sharp prebuilt has no HEVC
 * decoder, so probing HEIC with sharp would reject legitimate iPhone uploads.
 */
async function assertHeicPixelBudget(buffer: Buffer): Promise<void> {
  const images = await decodeHeic.all({ buffer })
  try {
    const first = images[0]
    if (!first) throw new Error('HEIC contained no image')
    if (first.width * first.height > config.limits.maxImagePixels) {
      throw new Error(
        `image ${first.width}x${first.height} exceeds ${config.limits.maxImagePixels}px limit`
      )
    }
  } finally {
    images.dispose()
  }
}

export const supportedMimeTypes = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif',
]

async function getAspectRatio(image: Sharp): Promise<number | undefined> {
  const { orientation, height, width } = await image.metadata()
  // Orientations 5-8 are the 90°/270° (and mirrored) cases — .rotate() swaps the encoded
  // dimensions for all of them, so the aspect ratio swaps too.
  if (orientation && orientation >= 5 && orientation <= 8) {
    return height && width ? height / width : undefined
  }
  return width && height ? width / height : undefined
}

async function loadHeicImage(source: string): Promise<Sharp> {
  const inputBuffer = await readFile(source)
  // Guard the pixel budget before heic-convert decodes to a full RGBA buffer.
  await assertHeicPixelBudget(inputBuffer)
  const outputBuffer = await convert({
    buffer: inputBuffer,
    format: 'PNG',
    quality: 1,
  })
  return sharp(Buffer.from(outputBuffer), {
    limitInputPixels: config.limits.maxImagePixels,
  })
}

/** Pure transform: local image file in → WebP file out. Returns the aspect ratio. */
export async function transformImageFile(
  source: string,
  dest: string,
  opts: { maxWidth?: number; heic?: boolean } = {}
): Promise<{ aspectRatio?: number }> {
  // Decide HEIC/HEIF by caller-provided flag (MIME) OR extension — object keys are often
  // extensionless (a UUID), and sharp/libvips can't always decode HEIC/HEIF directly.
  const isHeic =
    opts.heic || ['.heic', '.heif'].includes(path.extname(source).toLowerCase())
  const image = isHeic
    ? await loadHeicImage(source)
    : sharp(source, { limitInputPixels: config.limits.maxImagePixels })

  await image
    .rotate() // bake in EXIF orientation
    .webp()
    // maxWidth is a ceiling, not a target — don't upscale smaller sources.
    .resize({ width: opts.maxWidth ?? 1080, withoutEnlargement: true })
    .toFile(dest)

  const aspectRatio = await getAspectRatio(image)
  return { aspectRatio }
}

export async function encode(ctx: EncodeContext): Promise<EncodeResult> {
  const original = path.join(
    ctx.scratchDir,
    'original',
    path.basename(ctx.source.key)
  )
  const encoded = path.join(ctx.scratchDir, 'encoded', 'image.webp')
  await mkdir(path.dirname(original), { recursive: true })
  await mkdir(path.dirname(encoded), { recursive: true })

  // onBytes reports through download itself so a mid-stream failure (cap exceeded, network
  // cut) still surfaces the bytes it cost — not just the happy path.
  const inputBytes = await download(ctx.source.bucket, ctx.source.key, original, {
    onBytes: ctx.onInputBytes,
  })
  const isHeic =
    ctx.contentType === 'image/heic' ||
    ctx.contentType === 'image/heif' ||
    ['.heic', '.heif'].includes(path.extname(ctx.source.key).toLowerCase())
  const { aspectRatio } = await transformImageFile(original, encoded, {
    maxWidth: ctx.outputs?.image?.maxWidth,
    heic: isHeic,
  })

  const key = `${ctx.destination.prefix}/image.webp`
  const outputBytes = await uploadFile(ctx.destination.bucket, key, encoded, 'image/webp')

  const manifest: ImageManifest = { type: 'image', primary: { path: key, aspectRatio } }
  return { manifest, inputBytes, outputBytes }
}
