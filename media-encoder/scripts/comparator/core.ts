/**
 * Comparator core — pure functions only (no fs, no child_process). Everything here is directly
 * unit-testable with crafted inputs, which is where the negative-test suite proves the gate fails
 * on every degraded input. The CLI wires docker/ffprobe/fs around these.
 */
import {
  SuccessRecord,
  ErrorRecord,
  EXIT,
  SizeClass,
  REQUIRED_ARTIFACTS,
  DURATION_TOLERANCE_SEC,
  SEGMENT_COUNT_TOLERANCE,
  PROBE_TIMEOUT_MS,
  Kind,
  NormalizedProbe,
  ComparatorError,
} from './schema'

export type FileClass = 'playlist' | 'segment' | 'audio' | 'webp' | 'other'

/** The one canonical HLS master playlist name the production worker writes (video.ts). */
export const MASTER_PLAYLIST = 'playlist.m3u8'

/** Classify an output file by extension. Drives both artifact requirements and size tolerances. */
export function classify(name: string): FileClass {
  const n = name.toLowerCase()
  if (n.endsWith('.m3u8')) return 'playlist'
  if (n.endsWith('.ts')) return 'segment'
  if (n.endsWith('.m4a')) return 'audio'
  if (n.endsWith('.webp')) return 'webp'
  return 'other'
}

/** A single comparison finding. `integrity` ⇒ verification untrustworthy; `diff` ⇒ real drift. */
export interface Finding {
  severity: 'integrity' | 'diff'
  sample: string
  message: string
}

export interface ParsedManifest {
  successes: SuccessRecord[]
  errors: ErrorRecord[]
  malformed: { line: number; raw: string; reason: string }[]
}

/**
 * Parse a JSONL manifest (one record per line). Each non-blank line must validate as either a
 * strict SuccessRecord or a strict ErrorRecord; anything else (bad JSON, missing/extra fields,
 * wrong result shape) is recorded as MALFORMED — it never silently passes.
 */
export function parseManifest(text: string): ParsedManifest {
  const out: ParsedManifest = { successes: [], errors: [], malformed: [] }
  const lines = text.split('\n')
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i].trim()
    if (!raw) continue
    let json: unknown
    try {
      json = JSON.parse(raw)
    } catch {
      out.malformed.push({ line: i + 1, raw, reason: 'not valid JSON' })
      continue
    }
    // An error record (has a truthy `error`) is validated as an ErrorRecord; otherwise it must be
    // a fully-valid SuccessRecord. This ordering keeps a malformed "success" from being misread
    // as an error and vice-versa.
    const looksLikeError =
      typeof json === 'object' && json !== null && 'error' in (json as Record<string, unknown>)
    if (looksLikeError) {
      const e = ErrorRecord.safeParse(json)
      if (e.success) out.errors.push(e.data)
      else out.malformed.push({ line: i + 1, raw, reason: 'invalid error record' })
      continue
    }
    const s = SuccessRecord.safeParse(json)
    if (s.success) out.successes.push(s.data)
    else out.malformed.push({ line: i + 1, raw, reason: s.error.issues.map((x) => x.path.join('.') + ' ' + x.message).join('; ') })
  }
  return out
}

/**
 * Integrity gate for ONE image's manifest: it must exist, be non-empty, have zero malformed
 * records, zero error records (a failed/unsupported sample), and ≥1 success. This is what makes
 * an empty corpus, a crash, or identical failures on both sides fail rather than diff as equal.
 */
export function manifestIntegrity(p: ParsedManifest): { ok: boolean; reason?: string } {
  if (p.malformed.length > 0) {
    const f = p.malformed[0]
    return { ok: false, reason: `malformed manifest record (line ${f.line}: ${f.reason})` }
  }
  if (p.errors.length > 0) {
    return { ok: false, reason: `sample(s) failed to encode: ${p.errors.map((e) => `${e.file} (${e.error})`).join('; ')}` }
  }
  if (p.successes.length === 0) return { ok: false, reason: 'zero successful samples' }
  return { ok: true }
}

/**
 * Absolute percent size delta — DECIMAL and non-truncating (the old Bash bug truncated 15.9%→15%
 * and let a regression pass). Returns null for a zero/invalid baseline, which callers treat as a
 * failure (never "no change").
 */
export function deltaPct(oldBytes: number, newBytes: number): number | null {
  if (!(oldBytes > 0)) return null
  return (Math.abs(newBytes - oldBytes) / oldBytes) * 100
}

/** Within tolerance iff |delta| ≤ threshold (INCLUSIVE at the boundary). Zero baseline ⇒ false. */
export function withinTolerance(oldBytes: number, newBytes: number, thresholdPct: number): boolean {
  const d = deltaPct(oldBytes, newBytes)
  if (d === null) return false
  return d <= thresholdPct
}

/** Sum output bytes/counts per size class (segment=video ladder, audio=.m4a, webp=.webp). */
export function aggregateSizes(files: { name: string; bytes: number }[]): Record<SizeClass, { bytes: number; count: number }> {
  const agg: Record<SizeClass, { bytes: number; count: number }> = {
    segment: { bytes: 0, count: 0 },
    audio: { bytes: 0, count: 0 },
    webp: { bytes: 0, count: 0 },
  }
  for (const f of files) {
    const c = classify(f.name)
    if (c === 'segment' || c === 'audio' || c === 'webp') {
      agg[c].bytes += f.bytes
      agg[c].count += 1
    }
  }
  return agg
}

/** Required-artifacts-by-kind AND required-output-class check. Returns human-readable misses. */
export function missingArtifacts(kind: Kind, files: string[]): string[] {
  const counts: Record<FileClass, number> = { playlist: 0, segment: 0, audio: 0, webp: 0, other: 0 }
  for (const f of files) counts[classify(f)] += 1
  const misses: string[] = []
  for (const req of REQUIRED_ARTIFACTS[kind]) {
    if (counts[req.cls] < req.min) {
      misses.push(`${kind}: expected ≥${req.min} ${req.desc} (${req.cls}), found ${counts[req.cls]}`)
    }
  }
  return misses
}

/**
 * Reconcile the COMPLETE artifact set on both sides (Finding: iterating OLD only lets a NEW-only
 * artifact slip through). Returns integrity messages for:
 *  - an unexpected extension on either side — production only ever emits .m3u8/.ts/.m4a/.webp, so a
 *    stray .mp4/.mov/.txt means the image started writing something new;
 *  - any NON-segment expected artifact (playlist/audio/webp) present on one side but not the other.
 * Segments (.ts) are deliberately excluded from the exact-set match: their count may legitimately
 * differ by one per rendition, which `compareSegmentCounts` governs with the ±1 tolerance. A
 * dropped/added rendition still surfaces — via its `<name>.m3u8` variant here and via the segment
 * counts and master/variant semantics.
 */
export function reconcileArtifacts(oldFiles: string[], newFiles: string[]): string[] {
  const misses: string[] = []
  for (const [side, files] of [['OLD', oldFiles], ['NEW', newFiles]] as const) {
    for (const f of files) {
      if (classify(f) === 'other') {
        misses.push(`${side} produced an unexpected artifact '${f}' (not a .m3u8/.ts/.m4a/.webp output)`)
      }
    }
  }
  const nonSegment = (files: string[]) => files.filter((f) => classify(f) !== 'segment' && classify(f) !== 'other')
  const oldSet = new Set(nonSegment(oldFiles))
  const newSet = new Set(nonSegment(newFiles))
  for (const f of oldSet) if (!newSet.has(f)) misses.push(`artifact '${f}' present in OLD but missing in NEW`)
  for (const f of newSet) if (!oldSet.has(f)) misses.push(`artifact '${f}' present in NEW but missing in OLD (unexpected NEW-only output)`)
  return misses
}

/** Compare the transform's manifest math old-vs-new (must be identical; ms/timing/dir ignored). */
export function compareManifestMath(oldR: SuccessRecord, newR: SuccessRecord): string[] {
  const strip = (r: SuccessRecord) => JSON.stringify({ kind: r.kind, result: r.result })
  if (strip(oldR) === strip(newR)) return []
  return [`manifest math differs: old=${strip(oldR)} new=${strip(newR)}`]
}

// --- ffprobe result interpretation (Finding: bound + classify every probe outcome) -----------

/** The subset of a `spawnSync` result `interpretProbe` reads (so it is testable without ffprobe). */
export interface ProbeSpawnResult {
  status: number | null
  signal?: NodeJS.Signals | null
  stdout?: string
  stderr?: string
  error?: (Error & { code?: string }) | null
}

function boundedStderr(stderr?: string): string {
  const s = (stderr || '').trim()
  if (!s) return ''
  const capped = s.length > 500 ? s.slice(0, 500) + '…' : s
  return `\n${capped}`
}

/**
 * Map a host-ffprobe spawn result to a NormalizedProbe, or throw ComparatorError(INTEGRITY) with a
 * diagnostic that distinguishes TIMEOUT vs spawn failure vs non-zero exit vs unparseable/streamless
 * output. Pure (no child_process) so all four failure modes are deterministically unit-tested; the
 * CLI supplies the real spawn result and the artifact label. A silent probe failure must NEVER
 * normalize to "empty" and diff as identical, so every non-success path throws.
 */
export function interpretProbe(artifact: string, res: ProbeSpawnResult): NormalizedProbe {
  // spawnSync sets error.code === 'ETIMEDOUT' and kills the child when `timeout` is exceeded.
  if (res.error && res.error.code === 'ETIMEDOUT') {
    throw new ComparatorError(`ffprobe timed out after ${PROBE_TIMEOUT_MS}ms on ${artifact} (hanging/corrupt output?)`, EXIT.INTEGRITY)
  }
  if (res.error) throw new ComparatorError(`ffprobe failed to spawn for ${artifact}: ${res.error.message}`, EXIT.INTEGRITY)
  if (res.status !== 0) {
    throw new ComparatorError(`ffprobe could not probe ${artifact} (exit ${res.status})${boundedStderr(res.stderr)}`, EXIT.INTEGRITY)
  }
  let j: { format?: { format_name?: string; duration?: string }; streams?: NormalizedProbe['streams'] }
  try {
    j = JSON.parse(res.stdout ?? '')
  } catch {
    throw new ComparatorError(`ffprobe returned unparseable output for ${artifact}`, EXIT.INTEGRITY)
  }
  if (!j.streams || j.streams.length === 0) {
    throw new ComparatorError(`ffprobe found no streams in ${artifact} (corrupt output?)`, EXIT.INTEGRITY)
  }
  return {
    format_name: j.format?.format_name ?? '',
    duration: Number(j.format?.duration ?? 0) || 0,
    streams: j.streams.map((s) => ({
      codec_type: s.codec_type, codec_name: s.codec_name, profile: s.profile, pix_fmt: s.pix_fmt,
      width: s.width, height: s.height, r_frame_rate: s.r_frame_rate, sample_rate: s.sample_rate,
      channels: s.channels, color_space: s.color_space, color_transfer: s.color_transfer, color_primaries: s.color_primaries,
    })),
  }
}

const PARAM_FIELDS: (keyof NormalizedProbe['streams'][number])[] = [
  'codec_type', 'codec_name', 'profile', 'pix_fmt', 'width', 'height',
  'r_frame_rate', 'sample_rate', 'channels', 'color_space', 'color_transfer', 'color_primaries',
]

/**
 * Field-by-field ffprobe comparison (host probe both sides ⇒ arch-stable). Compares the CONTAINER
 * `format_name` first (Finding: a muxer/container change with identical codecs — e.g. an HLS
 * segment or M4A rewrapped into a different container — must be reported), then duration, then
 * each stream's params.
 */
export function compareStreamParams(oldP: NormalizedProbe, newP: NormalizedProbe): string[] {
  const diffs: string[] = []
  if (oldP.format_name !== newP.format_name) {
    diffs.push(`container format ${oldP.format_name || '(none)'} → ${newP.format_name || '(none)'}`)
  }
  if (Math.abs(oldP.duration - newP.duration) > DURATION_TOLERANCE_SEC) {
    diffs.push(`duration ${oldP.duration}s → ${newP.duration}s (> ${DURATION_TOLERANCE_SEC}s)`)
  }
  if (oldP.streams.length !== newP.streams.length) {
    diffs.push(`stream count ${oldP.streams.length} → ${newP.streams.length}`)
    return diffs
  }
  for (let i = 0; i < oldP.streams.length; i++) {
    for (const f of PARAM_FIELDS) {
      const a = oldP.streams[i][f]
      const b = newP.streams[i][f]
      if (a !== b) diffs.push(`stream[${i}].${f}: ${String(a)} → ${String(b)}`)
    }
  }
  return diffs
}

// --- HLS structure: master + per-rendition segments + per-variant semantics -------------------

/** `240p.m3u8` → `240p`; the master and non-variant files → null. */
export function variantName(fileName: string): string | null {
  if (!fileName.endsWith('.m3u8') || fileName === MASTER_PLAYLIST) return null
  return fileName.slice(0, -'.m3u8'.length)
}

/** `240p_000.ts` → `240p` (the rendition it belongs to); a non-segment → null. */
export function renditionOfSegment(fileName: string): string | null {
  const m = /^(.+)_(\d+)\.ts$/i.exec(fileName)
  return m ? m[1] : null
}

/** Variant names referenced by the master playlist (each non-comment `<name>.m3u8` URI line). */
export function referencedVariants(masterText: string): string[] {
  const refs: string[] = []
  for (const line of masterText.split('\n')) {
    const l = line.trim()
    if (!l || l.startsWith('#') || !l.endsWith('.m3u8')) continue
    const base = l.split('/').pop() as string // production writes flat `<name>.m3u8`
    if (base !== MASTER_PLAYLIST) refs.push(base.slice(0, -'.m3u8'.length))
  }
  return refs
}

/**
 * Integrity validation of ONE side's HLS bundle (Finding: variant playlists without the canonical
 * master, or a master that references a missing variant / leaves an orphan, must fail — never be
 * substituted with an empty master and diffed as "equivalent"). `masterText` is null when the
 * master file is absent.
 */
export function masterPlaylistFindings(side: 'OLD' | 'NEW', files: string[], masterText: string | null, variants: string[]): string[] {
  if (!files.includes(MASTER_PLAYLIST) || masterText === null) {
    return [`${side} HLS master '${MASTER_PLAYLIST}' is missing or unreadable`]
  }
  const misses: string[] = []
  if (!/#EXTM3U/.test(masterText) || !/#EXT-X-STREAM-INF/.test(masterText)) {
    misses.push(`${side} HLS master '${MASTER_PLAYLIST}' is malformed (missing #EXTM3U / #EXT-X-STREAM-INF)`)
  }
  if (variants.length === 0) misses.push(`${side} HLS has a master but no variant playlists`)
  const refs = referencedVariants(masterText)
  if (refs.length === 0) misses.push(`${side} HLS master references no variant playlists`)
  for (const r of refs) if (!variants.includes(r)) misses.push(`${side} HLS master references missing variant '${r}.m3u8'`)
  for (const v of variants) if (!refs.includes(v)) misses.push(`${side} HLS variant '${v}.m3u8' is not referenced by the master (orphan)`)
  return misses
}

/** ±1-per-rendition primitive (kept as the boundary-testable unit). */
export function segmentCountFinding(oldCount: number, newCount: number): string | null {
  return Math.abs(oldCount - newCount) <= SEGMENT_COUNT_TOLERANCE
    ? null
    : `segment count ${oldCount} → ${newCount} (> ±${SEGMENT_COUNT_TOLERANCE})`
}

/** Group `.ts` outputs by their rendition (`240p_000.ts`,`240p_001.ts` → {240p: 2}). */
export function segmentCountsByRendition(files: string[]): Map<string, number> {
  const m = new Map<string, number>()
  for (const f of files) {
    const r = renditionOfSegment(f)
    if (r !== null) m.set(r, (m.get(r) ?? 0) + 1)
  }
  return m
}

/**
 * Per-rendition segment-count comparison (Finding: applying ±1 to the AGGREGATE count blocks a
 * legitimate 5-rung encode where each rung gains one segment). ±1 is applied to EACH rendition;
 * a rendition present on only one side is a difference.
 */
export function compareSegmentCounts(oldCounts: Map<string, number>, newCounts: Map<string, number>): string[] {
  const diffs: string[] = []
  const names = [...new Set([...oldCounts.keys(), ...newCounts.keys()])].sort()
  for (const name of names) {
    const o = oldCounts.get(name)
    const n = newCounts.get(name)
    if (o === undefined) { diffs.push(`rendition ${name}: ${n} segments in NEW, none in OLD`); continue }
    if (n === undefined) { diffs.push(`rendition ${name}: ${o} segments in OLD, none in NEW`); continue }
    const f = segmentCountFinding(o, n)
    if (f) diffs.push(`rendition ${name} ${f}`)
  }
  return diffs
}

export interface MasterSemantics {
  variants: number
  resolutions: string[]
}

export interface VariantSemantics {
  targetDuration: number | null
  vod: boolean
  mediaSequence: number | null
  segmentCount: number
}

/** Master-level semantics (variant count + RESOLUTION set), kept separate from per-variant. */
export function parseMaster(masterText: string): MasterSemantics {
  const resolutions = [...masterText.matchAll(/RESOLUTION=(\d+x\d+)/g)].map((m) => m[1]).sort()
  const variants = (masterText.match(/#EXT-X-STREAM-INF/g) ?? []).length
  return { variants, resolutions }
}

/** Semantics of ONE variant playlist (target duration, VOD/end-list, media sequence, segments). */
export function parseVariant(variantText: string): VariantSemantics {
  const td = variantText.match(/#EXT-X-TARGETDURATION:(\d+)/)
  const ms = variantText.match(/#EXT-X-MEDIA-SEQUENCE:(\d+)/)
  const vod = variantText.includes('#EXT-X-PLAYLIST-TYPE:VOD') || variantText.includes('#EXT-X-ENDLIST')
  const segmentCount = (variantText.match(/#EXTINF/g) ?? []).length
  return {
    targetDuration: td ? Number(td[1]) : null,
    vod,
    mediaSequence: ms ? Number(ms[1]) : null,
    segmentCount,
  }
}

/**
 * Compare HLS semantics: master level (variant count + RESOLUTION set) AND EACH variant separately
 * (Finding: collapsing target duration to a global max and OR-ing the VOD flag hides one variant
 * losing #EXT-X-ENDLIST or changing target duration while another still carries the old maximum).
 * Variants are matched by name; segment count uses the ±1 tolerance so it agrees with #4.
 */
export function compareHls(
  oldMaster: MasterSemantics,
  newMaster: MasterSemantics,
  oldVariants: Map<string, VariantSemantics>,
  newVariants: Map<string, VariantSemantics>,
): string[] {
  const diffs: string[] = []
  if (oldMaster.variants !== newMaster.variants) diffs.push(`HLS variant count ${oldMaster.variants} → ${newMaster.variants}`)
  if (oldMaster.resolutions.join(',') !== newMaster.resolutions.join(',')) {
    diffs.push(`HLS resolutions [${oldMaster.resolutions.join(' ')}] → [${newMaster.resolutions.join(' ')}]`)
  }
  const names = [...new Set([...oldVariants.keys(), ...newVariants.keys()])].sort()
  for (const name of names) {
    const o = oldVariants.get(name)
    const n = newVariants.get(name)
    if (!o) { diffs.push(`HLS variant '${name}' present only in NEW`); continue }
    if (!n) { diffs.push(`HLS variant '${name}' present only in OLD`); continue }
    if (o.targetDuration !== n.targetDuration) diffs.push(`HLS variant '${name}' target duration ${o.targetDuration} → ${n.targetDuration}`)
    if (o.vod !== n.vod) diffs.push(`HLS variant '${name}' VOD/end-list ${o.vod} → ${n.vod}`)
    if (o.mediaSequence !== n.mediaSequence) diffs.push(`HLS variant '${name}' media sequence ${o.mediaSequence} → ${n.mediaSequence}`)
    if (Math.abs(o.segmentCount - n.segmentCount) > SEGMENT_COUNT_TOLERANCE) {
      diffs.push(`HLS variant '${name}' playlist segment count ${o.segmentCount} → ${n.segmentCount} (> ±${SEGMENT_COUNT_TOLERANCE})`)
    }
  }
  return diffs
}

/** Deterministic exit code from the full finding set: integrity beats diff beats pass. */
export function deriveExitCode(findings: Finding[]): number {
  if (findings.some((f) => f.severity === 'integrity')) return EXIT.INTEGRITY
  if (findings.some((f) => f.severity === 'diff')) return EXIT.DIFF
  return EXIT.PASS
}
