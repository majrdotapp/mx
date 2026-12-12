/**
 * Managed-output enrichment (managed storage). scratch.listAndPresignManaged-
 * Outputs lists → validates required artifacts → recomputes the remaining lifetime at SIGNING time →
 * presigns with a capped TTL. The storage layer is mocked, so we assert labeling, the ONE
 * authoritative objectExpiresAt, the signing-time URL-TTL cap, the fail-closed-on-
 * incomplete outcome (incl. a vanished playlist → incomplete), and the too-little-lifetime
 * `expired` outcome — without a live bucket.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest'

const listManagedObjects = vi.hoisted(() => vi.fn())
const presignManagedGet = vi.hoisted(() =>
  vi.fn(async (_bucket: string, key: string, ttl: number) => `https://signed/${key}?ttl=${ttl}`)
)
const getManagedObjectText = vi.hoisted(() => vi.fn(async () => '#EXTM3U\n'))
// The real classifier logic, so artifacts.ts maps NoSuchKey → incomplete and other errors → throw.
const isNotFoundError = vi.hoisted(
  () => (e: { name?: string; $metadata?: { httpStatusCode?: number } } | undefined) =>
    e?.name === 'NoSuchKey' || e?.$metadata?.httpStatusCode === 404
)
vi.mock('../src/storage', () => ({
  listManagedObjects,
  presignManagedGet,
  getManagedObjectText,
  isNotFoundError,
  presignPut: vi.fn(),
}))

import { listAndPresignManagedOutputs } from '../src/scratch'
import { config } from '../src/config'
import type { AudioManifest, ImageManifest, VideoManifest, Manifest } from '../src/contract'

const P = 'outputs/acme/acme/job1'
const dest = { bucket: 'scratch-bucket', prefix: P }
const FAR = new Date(Date.now() + 72 * 3600 * 1000).toISOString()
const notFound = () => Object.assign(new Error('gone'), { name: 'NoSuchKey', $metadata: { httpStatusCode: 404 } })

function listing(keys: { key: string; bytes: number }[]) {
  return { objects: keys.map((o) => ({ ...o, lastModified: new Date(0) })), truncated: false }
}

beforeEach(() => {
  listManagedObjects.mockReset()
  presignManagedGet.mockClear()
  getManagedObjectText.mockReset().mockResolvedValue('#EXTM3U\n')
})

describe('listAndPresignManagedOutputs — labeling (complete inventories)', () => {
  it('labels HLS video: primaryPlayback=hls(master), poster, COMPLETE inventory', async () => {
    const master = `${P}/playlist.m3u8`
    const variant = `${P}/720p.m3u8`
    const seg = `${P}/720p_000.ts`
    const poster = `${P}/poster.webp`
    listManagedObjects.mockResolvedValue(listing([{ key: master, bytes: 200 }, { key: variant, bytes: 100 }, { key: seg, bytes: 5000 }, { key: poster, bytes: 300 }]))
    getManagedObjectText.mockResolvedValue(`#EXTM3U\n#EXTINF:2,\n720p_000.ts\n#EXT-X-ENDLIST\n`)
    const manifest: VideoManifest = {
      type: 'video',
      primary: { path: master, durationSec: 12 },
      poster: { path: poster },
      renditions: [{ height: 720, bandwidth: 2_000_000, path: variant }],
    }
    const outcome = await listAndPresignManagedOutputs(dest, manifest, FAR)
    expect(outcome.kind).toBe('ok')
    const result = (outcome as { kind: 'ok'; result: { primaryPlayback: unknown; poster: unknown; outputs: { path: string }[] } }).result
    expect(result.primaryPlayback).toEqual({ kind: 'hls', path: master })
    expect(result.poster).toEqual({ path: poster })
    expect(result.outputs.map((o) => o.path).sort()).toEqual([master, variant, seg, poster].sort())
  })

  it('labels audio as primaryPlayback=audio, no poster, no playlist read', async () => {
    const key = `${P}/audio.m4a`
    listManagedObjects.mockResolvedValue(listing([{ key, bytes: 900 }]))
    const manifest: AudioManifest = { type: 'audio', primary: { path: key, durationSec: 30 }, metadata: null }
    const outcome = await listAndPresignManagedOutputs(dest, manifest, FAR)
    expect((outcome as { kind: 'ok'; result: { primaryPlayback: unknown } }).result.primaryPlayback).toEqual({ kind: 'audio', path: key })
    expect(getManagedObjectText).not.toHaveBeenCalled()
  })

  it('labels image as primaryPlayback=image', async () => {
    const key = `${P}/image.webp`
    listManagedObjects.mockResolvedValue(listing([{ key, bytes: 400 }]))
    const manifest: ImageManifest = { type: 'image', primary: { path: key } }
    const outcome = await listAndPresignManagedOutputs(dest, manifest, FAR)
    expect((outcome as { kind: 'ok'; result: { primaryPlayback: unknown } }).result.primaryPlayback).toEqual({ kind: 'image', path: key })
  })
})

describe('listAndPresignManagedOutputs — signing-time URL-TTL cap + slack', () => {
  const manifest: Manifest = { type: 'image', primary: { path: `${P}/image.webp` } }
  const oneImage = () => listManagedObjects.mockResolvedValue(listing([{ key: `${P}/image.webp`, bytes: 400 }]))
  const SLACK = 5 // SIGNER_SLACK_SECONDS
  const MIN = 5 // SIGNER_MIN_TTL_SECONDS
  const iso = (msFromNow: number) => new Date(Date.now() + msFromNow).toISOString()

  it('objectExpiresAt = managedExpiresAt for every output; urlExpiresAt <= objectExpiresAt', async () => {
    listManagedObjects.mockResolvedValue(listing([{ key: `${P}/image.webp`, bytes: 400 }, { key: `${P}/thumb.webp`, bytes: 40 }]))
    const outcome = await listAndPresignManagedOutputs(dest, manifest, FAR)
    const outputs = (outcome as { kind: 'ok'; result: { outputs: { objectExpiresAt: string; urlExpiresAt: string }[] } }).result.outputs
    expect(outputs.every((o) => o.objectExpiresAt === FAR)).toBe(true)
    expect(outputs.every((o) => Date.parse(o.urlExpiresAt) <= Date.parse(FAR))).toBe(true)
  })

  it('normal polls far from expiry retain the configured URL TTL (test 7)', async () => {
    oneImage()
    await listAndPresignManagedOutputs(dest, manifest, FAR)
    expect(presignManagedGet.mock.calls[0][2]).toBe(config.scratch.outputPresignTtlSeconds)
  })

  it('little lifetime left → TTL capped to (remaining − slack); url ends ≥ slack before objectExpiresAt (tests 2 + 5)', async () => {
    oneImage()
    const remaining = 600
    const near = iso(remaining * 1000)
    const outcome = await listAndPresignManagedOutputs(dest, manifest, near)
    const ttl = presignManagedGet.mock.calls[0][2] as number
    // effectiveTtl = min(3600, remaining − slack), computed at signing time.
    expect(ttl).toBeLessThanOrEqual(remaining - SLACK)
    expect(ttl).toBeGreaterThan(remaining - SLACK - 3) // allow the few-ms elapsed floor
    const out = (outcome as { kind: 'ok'; result: { outputs: { urlExpiresAt: string }[] } }).result.outputs[0]
    // The URL expiry sits at least SLACK seconds before the object boundary — headroom that absorbs
    // any real signing delay across the batch, so a signature can never cross managedExpiresAt.
    expect(Date.parse(near) - Date.parse(out.urlExpiresAt)).toBeGreaterThanOrEqual(SLACK * 1000)
  })

  it('multi-object signing keeps every URL ≥ slack before expiry (test 3)', async () => {
    const keys = Array.from({ length: 50 }, (_, i) => ({ key: `${P}/o${i}.webp`, bytes: 10 }))
    listManagedObjects.mockResolvedValue(listing(keys))
    // Primary must be present in the inventory (else validation → incomplete) — point it at a listed key.
    const primaryInListing: Manifest = { type: 'image', primary: { path: `${P}/o0.webp` } }
    const near = iso(600 * 1000)
    const outcome = await listAndPresignManagedOutputs(dest, primaryInListing, near)
    const outputs = (outcome as { kind: 'ok'; result: { outputs: { urlExpiresAt: string }[] } }).result.outputs
    expect(outputs).toHaveLength(50)
    expect(outputs.every((o) => Date.parse(near) - Date.parse(o.urlExpiresAt) >= SLACK * 1000)).toBe(true)
  })

  it('reported urlExpiresAt equals signNow + the exact TTL passed to the signer (test 4)', async () => {
    oneImage()
    const near = iso(600 * 1000)
    const tStart = Date.now()
    const outcome = await listAndPresignManagedOutputs(dest, manifest, near)
    const ttl = presignManagedGet.mock.calls[0][2] as number
    const url = (outcome as { kind: 'ok'; result: { outputs: { urlExpiresAt: string }[] } }).result.outputs[0]
    // urlExpiresAt is (signNow + ttl); signNow ≈ tStart (within a few ms of the call).
    expect(Math.abs(Date.parse(url.urlExpiresAt) - ttl * 1000 - tStart)).toBeLessThan(2000)
  })

  it('exactly at the safe minimum after slack fails closed; just above it signs (tests 1 + 6)', async () => {
    oneImage()
    // remaining ≈ 9.5s → budget = 9 − 5 = 4 < MIN → expired, no presign.
    const belowOutcome = await listAndPresignManagedOutputs(dest, manifest, iso((SLACK + MIN) * 1000 - 500))
    expect(belowOutcome).toEqual({ kind: 'expired' })
    expect(presignManagedGet).not.toHaveBeenCalled()

    // remaining ≈ 10.5s → budget = 10 − 5 = 5 = MIN → signs with the smallest safe TTL.
    const aboveOutcome = await listAndPresignManagedOutputs(dest, manifest, iso((SLACK + MIN) * 1000 + 500))
    expect(aboveOutcome).toMatchObject({ kind: 'ok' })
    expect(presignManagedGet.mock.calls[0][2]).toBeGreaterThanOrEqual(MIN)
  })

  it('well below the safe lifetime → { kind: expired }, NO presign (no forced minimum)', async () => {
    oneImage()
    const outcome = await listAndPresignManagedOutputs(dest, manifest, iso(2000)) // ~2s ≪ slack + min
    expect(outcome).toEqual({ kind: 'expired' })
    expect(presignManagedGet).not.toHaveBeenCalled()
  })
})

describe('listAndPresignManagedOutputs — fail closed (Findings 6 + truncation)', () => {
  const imageManifest: Manifest = { type: 'image', primary: { path: `${P}/image.webp` } }
  const master = `${P}/playlist.m3u8`
  const variant = `${P}/720p.m3u8`
  const videoManifest: VideoManifest = {
    type: 'video',
    primary: { path: master, durationSec: 2 },
    renditions: [{ height: 720, bandwidth: 1, path: variant }],
  }

  it('required artifact missing from the listing → incomplete, NO presign', async () => {
    listManagedObjects.mockResolvedValue(listing([{ key: `${P}/thumb.webp`, bytes: 40 }]))
    const outcome = await listAndPresignManagedOutputs(dest, imageManifest, FAR)
    expect(outcome).toEqual({ kind: 'incomplete', missing: `${P}/image.webp` })
    expect(presignManagedGet).not.toHaveBeenCalled()
  })

  it('a listed variant that VANISHES before GET (NoSuchKey) → incomplete, NOT a thrown 500', async () => {
    listManagedObjects.mockResolvedValue(listing([{ key: master, bytes: 200 }, { key: variant, bytes: 100 }, { key: `${P}/720p_000.ts`, bytes: 5000 }]))
    getManagedObjectText.mockImplementation(async (_b: string, key: string) => {
      if (key === variant) throw notFound() // vanished between LIST and GET
      return '#EXTM3U\n'
    })
    const outcome = await listAndPresignManagedOutputs(dest, videoManifest, FAR)
    expect(outcome).toEqual({ kind: 'incomplete', missing: variant })
    expect(presignManagedGet).not.toHaveBeenCalled()
  })

  it('a NON-not-found storage error during a playlist read PROPAGATES (real storage failure)', async () => {
    listManagedObjects.mockResolvedValue(listing([{ key: master, bytes: 200 }, { key: variant, bytes: 100 }, { key: `${P}/720p_000.ts`, bytes: 5000 }]))
    getManagedObjectText.mockRejectedValue(Object.assign(new Error('denied'), { name: 'AccessDenied', $metadata: { httpStatusCode: 403 } }))
    await expect(listAndPresignManagedOutputs(dest, videoManifest, FAR)).rejects.toThrow(/denied/)
  })

  it('truncated listing → truncated, NO validation reads, NO presign', async () => {
    listManagedObjects.mockResolvedValue({ objects: [{ key: `${P}/image.webp`, bytes: 1, lastModified: new Date(0) }], truncated: true })
    const outcome = await listAndPresignManagedOutputs(dest, imageManifest, FAR)
    expect(outcome).toEqual({ kind: 'truncated' })
    expect(presignManagedGet).not.toHaveBeenCalled()
    expect(getManagedObjectText).not.toHaveBeenCalled()
  })
})
