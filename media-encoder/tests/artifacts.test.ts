/**
 * Required-artifact validation. A managed result is valid only when
 * every artifact the persisted manifest requires — and, for HLS, every segment each variant
 * references — is present in the listed inventory. Pure logic, no infrastructure.
 */

import { describe, it, expect, vi } from 'vitest'

import { resolveHlsUris, validateManagedArtifacts } from '../src/artifacts'
import type { AudioManifest, ImageManifest, VideoManifest } from '../src/contract'

const P = 'outputs/acme/acme/job1'
const master = `${P}/playlist.m3u8`
const variant = `${P}/720p.m3u8`
const seg0 = `${P}/720p_000.ts`
const seg1 = `${P}/720p_001.ts`
const poster = `${P}/poster.webp`

const videoManifest: VideoManifest = {
  type: 'video',
  primary: { path: master, durationSec: 2 },
  poster: { path: poster },
  renditions: [{ height: 720, bandwidth: 2_000_000, path: variant }],
}
const variantText = `#EXTM3U\n#EXT-X-VERSION:3\n#EXTINF:2.0,\n720p_000.ts\n#EXTINF:2.0,\n720p_001.ts\n#EXT-X-ENDLIST\n`
const getVariant = async (key: string) => (key === variant ? variantText : '')

const inv = (...keys: string[]) => new Set(keys)
const full = inv(master, variant, seg0, seg1, poster)

describe('resolveHlsUris', () => {
  it('resolves relative segment URIs against the playlist directory; skips tags/blank lines', () => {
    expect(resolveHlsUris(variantText, variant)).toEqual([seg0, seg1])
  })
  it('ignores absolute URLs and root-absolute paths', () => {
    const text = '#EXTM3U\nhttps://cdn.example/x.ts\n/abs/y.ts\nz.ts\n'
    expect(resolveHlsUris(text, variant)).toEqual([`${P}/z.ts`])
  })
})

describe('validateManagedArtifacts — image / audio', () => {
  const imageManifest: ImageManifest = { type: 'image', primary: { path: `${P}/image.webp` } }
  const audioManifest: AudioManifest = { type: 'audio', primary: { path: `${P}/audio.m4a` }, metadata: null }

  it('image: primary present → ok; primary missing (sibling remains) → fail closed', async () => {
    const getText = vi.fn(getVariant)
    expect(await validateManagedArtifacts(imageManifest, inv(`${P}/image.webp`), getText)).toEqual({ ok: true })
    expect(await validateManagedArtifacts(imageManifest, inv(`${P}/thumb.webp`), getText)).toEqual({ ok: false, missing: `${P}/image.webp` })
    expect(getText).not.toHaveBeenCalled() // no playlist reads for non-HLS
  })

  it('audio: primary present → ok; primary missing (sibling remains) → fail closed', async () => {
    expect(await validateManagedArtifacts(audioManifest, inv(`${P}/audio.m4a`), getVariant)).toEqual({ ok: true })
    expect(await validateManagedArtifacts(audioManifest, inv(`${P}/cover.jpg`), getVariant)).toEqual({ ok: false, missing: `${P}/audio.m4a` })
  })
})

describe('validateManagedArtifacts — video / HLS', () => {
  it('complete inventory → ok', async () => {
    expect(await validateManagedArtifacts(videoManifest, full, getVariant)).toEqual({ ok: true })
  })

  it('master playlist missing → fail closed', async () => {
    expect(await validateManagedArtifacts(videoManifest, inv(variant, seg0, seg1, poster), getVariant)).toEqual({ ok: false, missing: master })
  })

  it('a variant playlist missing → fail closed', async () => {
    expect(await validateManagedArtifacts(videoManifest, inv(master, seg0, seg1, poster), getVariant)).toEqual({ ok: false, missing: variant })
  })

  it('a referenced segment missing → fail closed', async () => {
    expect(await validateManagedArtifacts(videoManifest, inv(master, variant, seg0, poster), getVariant)).toEqual({ ok: false, missing: seg1 })
  })

  it('poster missing when the manifest declares one → fail closed', async () => {
    expect(await validateManagedArtifacts(videoManifest, inv(master, variant, seg0, seg1), getVariant)).toEqual({ ok: false, missing: poster })
  })

  it('an unrelated extra object does not compensate for a missing required output', async () => {
    const withJunkButNoSeg1 = inv(master, variant, seg0, poster, `${P}/unrelated.bin`)
    expect(await validateManagedArtifacts(videoManifest, withJunkButNoSeg1, getVariant)).toEqual({ ok: false, missing: seg1 })
  })
})

// --- A playlist listed but VANISHED before the validation GET is `incomplete` (a
// NoSuchKey), NOT a thrown storage error; a permission/network error re-throws. ---

const notFound = () => Object.assign(new Error('gone'), { name: 'NoSuchKey', $metadata: { httpStatusCode: 404 } })
const accessDenied = () => Object.assign(new Error('denied'), { name: 'AccessDenied', $metadata: { httpStatusCode: 403 } })

describe('validateManagedArtifacts — vanished playlist reads', () => {
  it('the MASTER vanishes before GET (NoSuchKey) → missing master', async () => {
    const getText = async (key: string) => {
      if (key === master) throw notFound()
      return variantText
    }
    expect(await validateManagedArtifacts(videoManifest, full, getText)).toEqual({ ok: false, missing: master })
  })

  it('a VARIANT vanishes before GET (NoSuchKey) → missing variant', async () => {
    const getText = async (key: string) => {
      if (key === variant) throw notFound()
      return '#EXTM3U\n' // master reads fine
    }
    expect(await validateManagedArtifacts(videoManifest, full, getText)).toEqual({ ok: false, missing: variant })
  })

  it('a permission/network error (not not-found) PROPAGATES', async () => {
    const getText = async () => {
      throw accessDenied()
    }
    await expect(validateManagedArtifacts(videoManifest, full, getText)).rejects.toThrow(/denied/)
  })
})
