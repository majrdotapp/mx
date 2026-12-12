/**
 * Comparator unit + negative tests. Pure (no docker); runs in CI. Proves the gate returns the
 * exact documented exit code for every degraded input, so a PASS is trustworthy. Docker/image
 * behaviour (nonexistent image, driver crash, non-1000-uid mount, real self-validation) lives in
 * integration.test.ts; the driver's pure dir helpers live in driver.test.ts.
 */
import { describe, it, expect } from 'vitest'
import { spawnSync } from 'node:child_process'
import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'

import { EXIT, SIZE_TOLERANCE_PCT } from './schema'
import {
  parseManifest,
  manifestIntegrity,
  deltaPct,
  withinTolerance,
  aggregateSizes,
  missingArtifacts,
  reconcileArtifacts,
  compareManifestMath,
  compareStreamParams,
  interpretProbe,
  masterPlaylistFindings,
  variantName,
  renditionOfSegment,
  segmentCountsByRendition,
  compareSegmentCounts,
  segmentCountFinding,
  parseMaster,
  parseVariant,
  compareHls,
  deriveExitCode,
  classify,
  Finding,
} from './core'
import { probe, ComparatorError } from './cli'

// A minimal valid video success record line (now carries the driver-chosen `dir`).
const videoRec = (file = 'clip.mov', dir = 'clip.mov-a1b2c3d4') =>
  JSON.stringify({
    file,
    dir,
    kind: 'video',
    ms: 100,
    result: {
      hls: { durationSec: 3, aspectRatio: 0.5625, renditions: [{ name: '240p', width: 240, height: 426, bandwidth: 492000 }] },
      poster: { aspectRatio: 0.5625 },
    },
  })
const audioRec = (file = 'song.mp3', dir = 'song.mp3-b2c3d4e5') => JSON.stringify({ file, dir, kind: 'audio', ms: 10, result: { durationSec: 2 } })
const errRec = (file = 'bad.mp4') => JSON.stringify({ file, kind: 'video', error: 'moov atom not found' })

const ffprobeAvailable = spawnSync('ffprobe', ['-version'], { encoding: 'utf8' }).status === 0

describe('exit-code mapping (deriveExitCode)', () => {
  it('empty findings → PASS(0)', () => expect(deriveExitCode([])).toBe(EXIT.PASS))
  it('a diff finding → DIFF(1)', () => expect(deriveExitCode([{ severity: 'diff', sample: 'x', message: 'm' }])).toBe(EXIT.DIFF))
  it('an integrity finding → INTEGRITY(3)', () => expect(deriveExitCode([{ severity: 'integrity', sample: 'x', message: 'm' }])).toBe(EXIT.INTEGRITY))
  it('integrity beats diff → INTEGRITY(3)', () => {
    const f: Finding[] = [{ severity: 'diff', sample: 'a', message: 'm' }, { severity: 'integrity', sample: 'b', message: 'm' }]
    expect(deriveExitCode(f)).toBe(EXIT.INTEGRITY)
  })
})

describe('manifest integrity', () => {
  it('missing/empty manifest → not ok (zero successes)', () => {
    expect(manifestIntegrity(parseManifest('')).ok).toBe(false)
    expect(manifestIntegrity(parseManifest('   \n  ')).ok).toBe(false)
  })
  it('error-only manifest → not ok', () => {
    expect(manifestIntegrity(parseManifest(errRec())).ok).toBe(false)
  })
  it('success + error → not ok (error present)', () => {
    expect(manifestIntegrity(parseManifest(`${videoRec()}\n${errRec()}`)).ok).toBe(false)
  })
  it('IDENTICAL errors on both sides are each rejected — never parity', () => {
    const same = errRec('bad.mp4')
    expect(manifestIntegrity(parseManifest(same)).ok).toBe(false)
    expect(manifestIntegrity(parseManifest(same)).ok).toBe(false)
  })
  it('malformed success record (bad JSON) → not ok', () => {
    expect(manifestIntegrity(parseManifest('{not json')).ok).toBe(false)
  })
  it('malformed success record (extra key / wrong shape) → not ok', () => {
    const bad = JSON.stringify({ file: 'c.mov', dir: 'c.mov-1', kind: 'video', ms: 1, result: { hls: { durationSec: 1, renditions: [] }, poster: {} }, EXTRA: 1 })
    const p = parseManifest(bad)
    expect(p.malformed.length).toBe(1)
    expect(manifestIntegrity(p).ok).toBe(false)
  })
  it('success record missing the required `dir` → malformed', () => {
    const noDir = JSON.stringify({ file: 'c.mov', kind: 'audio', ms: 1, result: { durationSec: 2 } })
    expect(parseManifest(noDir).malformed.length).toBe(1)
  })
  it('success record with audio-shaped result under kind:video → malformed', () => {
    const wrong = JSON.stringify({ file: 'c.mov', dir: 'c.mov-1', kind: 'video', ms: 1, result: { durationSec: 2 } })
    expect(parseManifest(wrong).malformed.length).toBe(1)
  })
  it('valid success manifest → ok', () => {
    const p = parseManifest(`${videoRec()}\n${audioRec()}`)
    expect(p.successes.length).toBe(2)
    expect(p.malformed.length).toBe(0)
    expect(manifestIntegrity(p).ok).toBe(true)
  })
  it('renditions must have positive int dims — 0/negative is malformed', () => {
    const bad = JSON.stringify({ file: 'c.mov', dir: 'c.mov-1', kind: 'video', ms: 1, result: { hls: { durationSec: 1, renditions: [{ name: '240p', width: 0, height: 426, bandwidth: 1 }] }, poster: {} } })
    expect(parseManifest(bad).malformed.length).toBe(1)
  })
})

describe('size tolerance (decimal, non-truncating)', () => {
  it('exactly at threshold passes (inclusive)', () => {
    expect(withinTolerance(1000, 1150, 15)).toBe(true) // exactly 15.0%
    expect(withinTolerance(1000, 1200, 20)).toBe(true) // exactly 20.0%
  })
  it('just over threshold fails — 15.1% is NOT 15% (the old truncation bug)', () => {
    expect(withinTolerance(1000, 1151, 15)).toBe(false) // 15.1%
    expect(deltaPct(1000, 1151)).toBeCloseTo(15.1, 5)
  })
  it('well over threshold fails', () => {
    expect(withinTolerance(1000, 1300, 15)).toBe(false)
    expect(withinTolerance(1000, 1120, 10)).toBe(false) // audio 12% > 10%
  })
  it('within threshold passes', () => {
    expect(withinTolerance(1000, 1100, 15)).toBe(true)
    expect(withinTolerance(1000, 1150, 20)).toBe(true) // webp 15% ≤ 20%
  })
  it('shrinkage is also bounded (absolute delta)', () => {
    expect(withinTolerance(1000, 800, 15)).toBe(false) // -20%
    expect(withinTolerance(1000, 870, 15)).toBe(true) // -13%
  })
  it('zero-byte baseline never passes and never divides by zero', () => {
    expect(deltaPct(0, 100)).toBeNull()
    expect(deltaPct(0, 0)).toBeNull()
    expect(withinTolerance(0, 100, 15)).toBe(false)
    expect(withinTolerance(0, 0, 15)).toBe(false)
  })
  it('thresholds match the documented contract', () => {
    expect(SIZE_TOLERANCE_PCT).toEqual({ segment: 15, audio: 10, webp: 20 })
  })
})

describe('required artifacts by kind / output class', () => {
  const full = ['playlist.m3u8', '240p.m3u8', '240p_000.ts', 'poster.webp']
  it('video with full artifact set → no misses', () => expect(missingArtifacts('video', full)).toEqual([]))
  it('video missing poster (webp class) → miss', () => expect(missingArtifacts('video', ['playlist.m3u8', '240p.m3u8', '240p_000.ts'])).toHaveLength(1))
  it('video missing segment class → miss', () => expect(missingArtifacts('video', ['playlist.m3u8', '240p.m3u8', 'poster.webp'])).toHaveLength(1))
  it('video with only the master playlist (needs ≥2) → miss', () => expect(missingArtifacts('video', ['playlist.m3u8', '240p_000.ts', 'poster.webp'])).toHaveLength(1))
  it('audio with m4a → ok; missing → miss', () => {
    expect(missingArtifacts('audio', ['audio.m4a'])).toEqual([])
    expect(missingArtifacts('audio', [])).toHaveLength(1)
  })
  it('image with webp → ok; missing → miss', () => {
    expect(missingArtifacts('image', ['image.webp'])).toEqual([])
    expect(missingArtifacts('image', ['notes.txt'])).toHaveLength(1)
  })
})

describe('complete artifact-set reconciliation (Finding: reject NEW-only / unexpected)', () => {
  const base = ['playlist.m3u8', '240p.m3u8', '240p_000.ts', 'poster.webp']
  it('extra .mp4 in NEW → integrity message', () => {
    const d = reconcileArtifacts(base, [...base, 'extra.mp4'])
    expect(d.some((m) => /unexpected artifact 'extra\.mp4'/.test(m))).toBe(true)
  })
  it('extra .mov in OLD → integrity message', () => {
    const d = reconcileArtifacts([...base, 'weird.mov'], base)
    expect(d.some((m) => /unexpected artifact 'weird\.mov'/.test(m))).toBe(true)
  })
  it('orphan .m3u8 present only in NEW → integrity (non-segment set mismatch)', () => {
    const d = reconcileArtifacts(base, [...base, '999p.m3u8'])
    expect(d.some((m) => /999p\.m3u8/.test(m) && /NEW/.test(m))).toBe(true)
  })
  it('unknown-extension file → integrity message', () => {
    const d = reconcileArtifacts(base, [...base, 'notes.txt'])
    expect(d.some((m) => /unexpected artifact 'notes\.txt'/.test(m))).toBe(true)
  })
  it('a NEW-only extra SEGMENT is tolerated here (±1 governs it, not exact-set match)', () => {
    expect(reconcileArtifacts(base, [...base, '240p_001.ts'])).toEqual([])
  })
  it('identical artifact sets → no findings', () => expect(reconcileArtifacts(base, base)).toEqual([]))
})

describe('classify + aggregateSizes', () => {
  it('classifies by extension', () => {
    expect(classify('a.ts')).toBe('segment')
    expect(classify('a.m3u8')).toBe('playlist')
    expect(classify('a.m4a')).toBe('audio')
    expect(classify('a.webp')).toBe('webp')
    expect(classify('a.txt')).toBe('other')
    expect(classify('a.mp4')).toBe('other')
  })
  it('aggregates bytes/counts per size class', () => {
    const agg = aggregateSizes([
      { name: '240p_000.ts', bytes: 100 }, { name: '240p_001.ts', bytes: 150 },
      { name: 'poster.webp', bytes: 30 }, { name: 'playlist.m3u8', bytes: 10 },
    ])
    expect(agg.segment).toEqual({ bytes: 250, count: 2 })
    expect(agg.webp).toEqual({ bytes: 30, count: 1 })
    expect(agg.audio).toEqual({ bytes: 0, count: 0 })
  })
})

describe('manifest math + stream/container params', () => {
  it('manifest math: identical → no diff, differing → diff (dir/ms ignored)', () => {
    const a = parseManifest(videoRec()).successes[0]
    const b = parseManifest(videoRec('clip.mov', 'clip.mov-DIFFERENT')).successes[0] // different dir, same math
    expect(compareManifestMath(a, b)).toEqual([])
    const c = parseManifest(JSON.stringify({ file: 'clip.mov', dir: 'clip.mov-a1', kind: 'video', ms: 999, result: { hls: { durationSec: 4, aspectRatio: 0.5625, renditions: [{ name: '240p', width: 240, height: 426, bandwidth: 492000 }] }, poster: { aspectRatio: 0.5625 } } })).successes[0]
    expect(compareManifestMath(a, c).length).toBe(1) // durationSec differs; ms/dir ignored
  })
  it('stream params: identical → none, codec change → diff', () => {
    const base = { format_name: 'mpegts', duration: 3, streams: [{ codec_type: 'video', codec_name: 'h264', profile: 'Main', pix_fmt: 'yuv420p', width: 240, height: 426 }] }
    expect(compareStreamParams(base, base)).toEqual([])
    const changed = { ...base, streams: [{ ...base.streams[0], codec_name: 'hevc' }] }
    expect(compareStreamParams(base, changed).length).toBe(1)
  })
  it('CONTAINER change with identical streams is still a diff (Finding: compare format_name)', () => {
    const base = { format_name: 'mpegts', duration: 3, streams: [{ codec_type: 'video', codec_name: 'h264' }] }
    const rewrapped = { ...base, format_name: 'mov,mp4,m4a,3gp,3g2,mj2' }
    const d = compareStreamParams(base, rewrapped)
    expect(d.length).toBe(1)
    expect(d[0]).toMatch(/container format/)
  })
  it('duration beyond ±0.5s is a diff', () => {
    const a = { format_name: 'mp4', duration: 3.0, streams: [{ codec_type: 'audio' }] }
    const b = { format_name: 'mp4', duration: 3.6, streams: [{ codec_type: 'audio' }] }
    expect(compareStreamParams(a, b).length).toBe(1)
  })
})

describe('HLS master playlist validation (Finding: require the actual master)', () => {
  const master =
    '#EXTM3U\n#EXT-X-VERSION:3\n' +
    '#EXT-X-STREAM-INF:BANDWIDTH=500000,RESOLUTION=240x426\n240p.m3u8\n' +
    '#EXT-X-STREAM-INF:BANDWIDTH=900000,RESOLUTION=360x640\n360p.m3u8\n'
  it('variants present but master file missing → integrity failure', () => {
    const r = masterPlaylistFindings('NEW', ['240p.m3u8', '360p.m3u8'], null, ['240p', '360p'])
    expect(r.length).toBeGreaterThan(0)
    expect(r[0]).toMatch(/master.*missing/i)
  })
  it('master present but no variants → failure', () => {
    const emptyMaster = '#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=1,RESOLUTION=1x1\n'
    const r = masterPlaylistFindings('OLD', ['playlist.m3u8'], emptyMaster, [])
    expect(r.length).toBeGreaterThan(0)
  })
  it('master references a missing variant → failure', () => {
    const r = masterPlaylistFindings('NEW', ['playlist.m3u8', '240p.m3u8'], master, ['240p'])
    expect(r.some((m) => /missing variant '360p/.test(m))).toBe(true)
  })
  it('orphan variant not referenced by master → failure', () => {
    const r = masterPlaylistFindings('NEW', ['playlist.m3u8', '240p.m3u8', '360p.m3u8', '480p.m3u8'], master, ['240p', '360p', '480p'])
    expect(r.some((m) => /orphan/.test(m))).toBe(true)
  })
  it('valid master + variants → no findings', () => {
    const r = masterPlaylistFindings('OLD', ['playlist.m3u8', '240p.m3u8', '360p.m3u8'], master, ['240p', '360p'])
    expect(r).toEqual([])
  })
  it('variantName maps <name>.m3u8 → <name>; master → null', () => {
    expect(variantName('240p.m3u8')).toBe('240p')
    expect(variantName('playlist.m3u8')).toBeNull()
    expect(variantName('240p_000.ts')).toBeNull()
  })
})

describe('per-rendition segment counts (Finding: ±1 PER rendition, not aggregate)', () => {
  const segs = (perRung: Record<string, number>) =>
    Object.entries(perRung).flatMap(([name, n]) => Array.from({ length: n }, (_, i) => `${name}_${String(i).padStart(3, '0')}.ts`))
  it('renditionOfSegment parses <name>_NNN.ts', () => {
    expect(renditionOfSegment('240p_000.ts')).toBe('240p')
    expect(renditionOfSegment('1080p_012.ts')).toBe('1080p')
    expect(renditionOfSegment('playlist.m3u8')).toBeNull()
    expect(renditionOfSegment('poster.webp')).toBeNull()
  })
  it('five renditions EACH gaining one segment → PASS (no diff)', () => {
    const oldF = segs({ '240p': 4, '360p': 5, '480p': 6, '720p': 7, '1080p': 8 })
    const newF = segs({ '240p': 5, '360p': 6, '480p': 7, '720p': 8, '1080p': 9 })
    expect(compareSegmentCounts(segmentCountsByRendition(oldF), segmentCountsByRendition(newF))).toEqual([])
  })
  it('one rendition gaining TWO segments → fail (that rendition only)', () => {
    const oldF = segs({ '240p': 4, '360p': 5 })
    const newF = segs({ '240p': 4, '360p': 7 })
    const d = compareSegmentCounts(segmentCountsByRendition(oldF), segmentCountsByRendition(newF))
    expect(d.length).toBe(1)
    expect(d[0]).toMatch(/360p/)
  })
  it('a rendition present on only one side → fail', () => {
    const oldF = segs({ '240p': 4, '360p': 5 })
    const newF = segs({ '240p': 4 })
    const d = compareSegmentCounts(segmentCountsByRendition(oldF), segmentCountsByRendition(newF))
    expect(d.some((m) => /360p/.test(m) && /OLD/.test(m))).toBe(true)
  })
  it('segmentCountFinding primitive: ±1 ok, beyond fails', () => {
    expect(segmentCountFinding(5, 6)).toBeNull()
    expect(segmentCountFinding(5, 7)).not.toBeNull()
  })
})

describe('per-variant HLS semantics (Finding: do not collapse variants globally)', () => {
  const variant = (opts: { targetDuration?: number; vod?: boolean; seg?: number } = {}) => {
    const { targetDuration = 6, vod = true, seg = 3 } = opts
    let t = `#EXTM3U\n#EXT-X-VERSION:3\n#EXT-X-TARGETDURATION:${targetDuration}\n#EXT-X-MEDIA-SEQUENCE:0\n`
    if (vod) t += '#EXT-X-PLAYLIST-TYPE:VOD\n'
    for (let i = 0; i < seg; i++) t += `#EXTINF:6.0,\nx_${i}.ts\n`
    if (vod) t += '#EXT-X-ENDLIST\n'
    return t
  }
  const master = '#EXTM3U\n#EXT-X-STREAM-INF:RESOLUTION=240x426\n240p.m3u8\n#EXT-X-STREAM-INF:RESOLUTION=360x640\n360p.m3u8\n'
  const variants = (v360: ReturnType<typeof variant>) => new Map([['240p', parseVariant(variant())], ['360p', parseVariant(v360)]])
  it('one variant loses VOD/ENDLIST while another stays valid → diff on that variant', () => {
    const d = compareHls(parseMaster(master), parseMaster(master), variants(variant()), variants(variant({ vod: false })))
    expect(d.some((m) => /360p/.test(m) && /VOD/.test(m))).toBe(true)
  })
  it('one variant changes target duration while another stays valid → diff on that variant', () => {
    const d = compareHls(parseMaster(master), parseMaster(master), variants(variant()), variants(variant({ targetDuration: 10 })))
    expect(d.some((m) => /360p/.test(m) && /target duration/.test(m))).toBe(true)
  })
  it('all variants identical → no diff (whitespace/order-insensitive semantics)', () => {
    expect(compareHls(parseMaster(master), parseMaster(master), variants(variant()), variants(variant()))).toEqual([])
  })
  it('master-level variant/resolution drift is still caught', () => {
    const dropped = '#EXTM3U\n#EXT-X-STREAM-INF:RESOLUTION=240x426\n240p.m3u8\n'
    const d = compareHls(parseMaster(master), parseMaster(dropped), variants(variant()), new Map([['240p', parseVariant(variant())]]))
    expect(d.some((m) => /variant count/.test(m))).toBe(true)
  })
})

describe('interpretProbe — bounded, classified ffprobe outcomes (Finding: bound execution)', () => {
  const good = JSON.stringify({ format: { format_name: 'mpegts', duration: '3.0' }, streams: [{ codec_type: 'video', codec_name: 'h264' }] })
  const err = (code: string) => Object.assign(new Error(code), { code })
  it('TIMEOUT (ETIMEDOUT) → ComparatorError INTEGRITY, message says timed out', () => {
    let thrown: unknown
    try { interpretProbe('seg.ts', { status: null, error: err('ETIMEDOUT') }) } catch (e) { thrown = e }
    expect(thrown).toBeInstanceOf(ComparatorError)
    expect((thrown as ComparatorError).code).toBe(EXIT.INTEGRITY)
    expect((thrown as ComparatorError).message).toMatch(/timed out/)
  })
  it('spawn error (non-timeout) → INTEGRITY', () => {
    expect(() => interpretProbe('seg.ts', { status: null, error: err('ENOENT') })).toThrow(ComparatorError)
  })
  it('non-zero exit → INTEGRITY', () => {
    let thrown: unknown
    try { interpretProbe('seg.ts', { status: 1, stderr: 'boom' }) } catch (e) { thrown = e }
    expect((thrown as ComparatorError).code).toBe(EXIT.INTEGRITY)
  })
  it('unparseable JSON → INTEGRITY', () => {
    expect(() => interpretProbe('seg.ts', { status: 0, stdout: 'not json' })).toThrow(ComparatorError)
  })
  it('no streams (corrupt output) → INTEGRITY', () => {
    expect(() => interpretProbe('seg.ts', { status: 0, stdout: JSON.stringify({ format: { format_name: 'mpegts' }, streams: [] }) })).toThrow(ComparatorError)
  })
  it('successful probe → NormalizedProbe', () => {
    const p = interpretProbe('seg.ts', { status: 0, stdout: good })
    expect(p.format_name).toBe('mpegts')
    expect(p.duration).toBe(3)
    expect(p.streams.length).toBe(1)
  })
})

describe.skipIf(!ffprobeAvailable)('probe() hard-fails on unprobeable output (ffprobe present)', () => {
  it('a non-media / corrupt file throws a ComparatorError (integrity), never empty-normalizes', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'menc-probe-'))
    const bad = path.join(dir, 'corrupt.ts')
    fs.writeFileSync(bad, 'this is not a transport stream')
    expect(() => probe(bad)).toThrow(ComparatorError)
    try {
      probe(bad)
    } catch (e) {
      expect((e as ComparatorError).code).toBe(EXIT.INTEGRITY)
    } finally {
      fs.rmSync(dir, { recursive: true, force: true })
    }
  })
})
