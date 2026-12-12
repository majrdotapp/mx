/**
 * Encoded-output comparator CLI — orchestrates two exact production images and compares their
 * output. Replaces the removed Bash golden framework.
 *
 *   tsx scripts/comparator/cli.ts <OLD_IMAGE> <NEW_IMAGE> [SAMPLES_DIR]
 *
 * SAMPLES_DIR defaults to ~/menc-samples (local, uncommitted real media). Exit codes: see schema
 * EXIT (0 pass / 1 diff / 2 usage / 3 integrity). Requires host `docker` + `ffprobe`.
 *
 * Design (per the failure modes found in the old Bash tool):
 *  - explicit child-process exit handling — any docker/driver/ffprobe non-zero is a HARD failure;
 *  - host ffprobe is time-bounded — a hung probe becomes INTEGRITY, never an infinite block;
 *  - strict Zod validation of every driver record (malformed ⇒ integrity failure);
 *  - per-sample output dirs come from the driver record (never re-derived) so no basename collision;
 *  - required artifacts enforced per media kind; the full artifact set is reconciled both ways;
 *  - the canonical HLS master is required by name; segments/variants are checked per rendition;
 *  - decimal, non-truncating size tolerances; zero-byte baseline never passes;
 *  - matching failures on both sides are rejected, never counted as parity;
 *  - deterministic, documented exit codes.
 */
import { spawnSync } from 'node:child_process'
import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'

import { EXIT, SIZE_TOLERANCE_PCT, NormalizedProbe, Kind, WALLCLOCK_REGRESSION_PCT, PROBE_TIMEOUT_MS, ComparatorError } from './schema'
import {
  Finding,
  parseManifest,
  manifestIntegrity,
  ParsedManifest,
  missingArtifacts,
  reconcileArtifacts,
  aggregateSizes,
  withinTolerance,
  deltaPct,
  compareManifestMath,
  compareStreamParams,
  interpretProbe,
  MASTER_PLAYLIST,
  variantName,
  masterPlaylistFindings,
  segmentCountsByRendition,
  compareSegmentCounts,
  parseMaster,
  parseVariant,
  compareHls,
  deriveExitCode,
} from './core'

// Re-export so existing importers (tests) can keep importing ComparatorError from the CLI.
export { ComparatorError } from './schema'

/** Media outputs the host ffprobe is run against. Production emits ONLY these; a stray .mp4/.mov
 *  is not probed here — it is rejected by reconcileArtifacts as an unexpected artifact. */
const MEDIA_EXT = /\.(ts|m4a|webp)$/i

/** Run the driver inside one image; hard-fail (ComparatorError, exit 3) on any docker/driver/
 *  manifest problem, naming the side. Returns the parsed manifest + output dir on success.
 *  `extraDockerArgs` lets a test run the container under a non-default uid to prove the bind mount
 *  is writable regardless of host uid. */
export function runImage(
  label: string,
  image: string,
  samplesDir: string,
  outDir: string,
  extraDockerArgs: string[] = [],
): { parsed: ParsedManifest; dir: string } {
  fs.mkdirSync(outDir, { recursive: true })
  // The container's default user is `node` (uid 1000). On a host whose uid is not 1000 (root-owned
  // CI/dev shells), a freshly-created dir is not writable by that user and the driver would fail
  // before encoding. Make the bind-mounted output root world-writable — it is an ephemeral mkdtemp
  // dir, local dev tooling only — so any container uid can write. The driver re-verifies at startup.
  fs.chmodSync(outDir, 0o777)
  const driver = path.join(__dirname, 'driver.cjs')
  const res = spawnSync(
    'docker',
    [
      'run', '--rm',
      '-e', 'NODE_ENV=development', '-e', 'REDIS_URL=redis://dummy:6379',
      '-e', 'S3_ENDPOINT=http://dummy:9000', '-e', 'S3_REGION=us-east-1',
      '-e', 'S3_ACCESS_KEY=x', '-e', 'S3_SECRET_KEY=x', '-e', 'S3_FORCE_PATH_STYLE=true',
      '-v', `${driver}:/compare/driver.cjs:ro`,
      '-v', `${samplesDir}:/in:ro`,
      '-v', `${outDir}:/out`,
      ...extraDockerArgs,
      image, 'node', '/compare/driver.cjs', '/in', '/out',
    ],
    { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 },
  )
  if (res.error) {
    throw new ComparatorError(`${label} image '${image}': failed to run docker (${res.error.message})`, EXIT.INTEGRITY)
  }
  if (res.status !== 0) {
    const tail = (res.stderr || '').trim().split('\n').slice(-4).join('\n')
    throw new ComparatorError(`${label} image '${image}': encode failed (docker/driver exit ${res.status})\n${tail}`, EXIT.INTEGRITY)
  }
  const parsed = parseManifest(res.stdout || '')
  const integ = manifestIntegrity(parsed)
  if (!integ.ok) {
    throw new ComparatorError(`${label} image '${image}': ${integ.reason}`, EXIT.INTEGRITY)
  }
  return { parsed, dir: outDir }
}

/** Normalize one output artifact via the HOST ffprobe (same probe for both sides). Bounded by
 *  PROBE_TIMEOUT_MS (SIGKILL on timeout) so a hung probe on a corrupt artifact becomes an INTEGRITY
 *  failure, never an infinite block. All outcome classification (timeout / spawn error / non-zero /
 *  unparseable / no-streams) lives in the pure `interpretProbe`, which throws ComparatorError. */
export function probe(file: string): NormalizedProbe {
  const res = spawnSync('ffprobe', ['-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', file], {
    encoding: 'utf8',
    maxBuffer: 16 * 1024 * 1024,
    timeout: PROBE_TIMEOUT_MS,
    killSignal: 'SIGKILL',
  })
  return interpretProbe(path.basename(file), res)
}

function listFiles(dir: string): string[] {
  if (!fs.existsSync(dir)) return []
  return fs.readdirSync(dir).filter((f) => fs.statSync(path.join(dir, f)).isFile())
}

/** Compare two already-run image outputs. Pure-ish: uses fs + ffprobe but no docker. Returns the
 *  full finding set (the CLI derives the exit code from it). */
export function compareOutputs(oldRun: { parsed: ParsedManifest; dir: string }, newRun: { parsed: ParsedManifest; dir: string }): Finding[] {
  const findings: Finding[] = []
  const oldByFile = new Map(oldRun.parsed.successes.map((r) => [r.file, r]))
  const newByFile = new Map(newRun.parsed.successes.map((r) => [r.file, r]))

  // Success sets must match — a sample that encoded on one side only is an integrity problem.
  for (const f of oldByFile.keys()) if (!newByFile.has(f)) findings.push({ severity: 'integrity', sample: f, message: 'succeeded in OLD but not NEW' })
  for (const f of newByFile.keys()) if (!oldByFile.has(f)) findings.push({ severity: 'integrity', sample: f, message: 'succeeded in NEW but not OLD' })

  for (const [file, oldR] of oldByFile) {
    const newR = newByFile.get(file)
    if (!newR) continue
    const kind = oldR.kind as Kind
    // Use the driver-chosen output dir from each record — NEVER re-derive from the basename, so two
    // corpus entries with the same basename but different extensions can't collide (Finding #2).
    const oldDir = path.join(oldRun.dir, oldR.dir)
    const newDir = path.join(newRun.dir, newR.dir)
    const oldFiles = listFiles(oldDir)
    const newFiles = listFiles(newDir)

    // Required artifacts / output classes (both sides).
    for (const m of missingArtifacts(kind, oldFiles)) findings.push({ severity: 'integrity', sample: file, message: `OLD ${m}` })
    for (const m of missingArtifacts(kind, newFiles)) findings.push({ severity: 'integrity', sample: file, message: `NEW ${m}` })

    // Complete artifact-set reconciliation — unexpected extension, or a non-segment artifact on one
    // side only (Finding #8). Segments are governed by the per-rendition count check below.
    for (const m of reconcileArtifacts(oldFiles, newFiles)) findings.push({ severity: 'integrity', sample: file, message: m })

    // Manifest math must be identical.
    for (const d of compareManifestMath(oldR, newR)) findings.push({ severity: 'diff', sample: file, message: d })

    // HLS structure (video): require the master by name, compare segments per rendition, and
    // compare master + per-variant semantics.
    if (kind === 'video') {
      const variantTexts = (dir: string, files: string[]) => {
        const m = new Map<string, string>()
        for (const f of files) {
          const vn = variantName(f)
          if (vn !== null) m.set(vn, fs.readFileSync(path.join(dir, f), 'utf8'))
        }
        return m
      }
      const oldVarTexts = variantTexts(oldDir, oldFiles)
      const newVarTexts = variantTexts(newDir, newFiles)
      const oldMasterText = oldFiles.includes(MASTER_PLAYLIST) ? fs.readFileSync(path.join(oldDir, MASTER_PLAYLIST), 'utf8') : null
      const newMasterText = newFiles.includes(MASTER_PLAYLIST) ? fs.readFileSync(path.join(newDir, MASTER_PLAYLIST), 'utf8') : null

      // #1 — canonical master required, references validated, no orphan variants (integrity).
      for (const m of masterPlaylistFindings('OLD', oldFiles, oldMasterText, [...oldVarTexts.keys()])) findings.push({ severity: 'integrity', sample: file, message: m })
      for (const m of masterPlaylistFindings('NEW', newFiles, newMasterText, [...newVarTexts.keys()])) findings.push({ severity: 'integrity', sample: file, message: m })

      // #4 — segment count per rendition (±1 each).
      for (const d of compareSegmentCounts(segmentCountsByRendition(oldFiles), segmentCountsByRendition(newFiles))) {
        findings.push({ severity: 'diff', sample: file, message: d })
      }

      // #5 — master + per-variant semantics. Only when both masters exist (else integrity already
      // flagged above); comparing against a null master would be meaningless.
      if (oldMasterText !== null && newMasterText !== null) {
        const oldVariants = new Map([...oldVarTexts].map(([n, t]) => [n, parseVariant(t)] as const))
        const newVariants = new Map([...newVarTexts].map(([n, t]) => [n, parseVariant(t)] as const))
        for (const d of compareHls(parseMaster(oldMasterText), parseMaster(newMasterText), oldVariants, newVariants)) {
          findings.push({ severity: 'diff', sample: file, message: d })
        }
      }
    }

    // Stream params + container format on every media artifact present in OLD (probe both via host
    // ffprobe). probe() throws ComparatorError on failure/timeout — surfaces as a hard integrity fail.
    for (const name of oldFiles.filter((n) => MEDIA_EXT.test(n))) {
      const op = path.join(oldDir, name)
      const np = path.join(newDir, name)
      if (!fs.existsSync(np)) {
        // A non-segment media artifact missing in NEW is already reported by reconcileArtifacts;
        // for segments (tolerated ±1) this is not an error, so only flag non-segments here.
        if (!name.toLowerCase().endsWith('.ts')) findings.push({ severity: 'integrity', sample: file, message: `artifact ${name} missing in NEW` })
        continue
      }
      for (const d of compareStreamParams(probe(op), probe(np))) findings.push({ severity: 'diff', sample: file, message: `${name}: ${d}` })
    }

    // Size tolerances per class (decimal, non-truncating). Segment COUNT is handled per-rendition
    // above; here we bound the aggregate segment/audio/webp bytes.
    const oldAgg = aggregateSizes(oldFiles.map((n) => ({ name: n, bytes: fs.statSync(path.join(oldDir, n)).size })))
    const newAgg = aggregateSizes(newFiles.map((n) => ({ name: n, bytes: fs.statSync(path.join(newDir, n)).size })))
    for (const cls of Object.keys(SIZE_TOLERANCE_PCT) as (keyof typeof SIZE_TOLERANCE_PCT)[]) {
      if (oldAgg[cls].count === 0 && newAgg[cls].count === 0) continue
      const thr = SIZE_TOLERANCE_PCT[cls]
      if (!withinTolerance(oldAgg[cls].bytes, newAgg[cls].bytes, thr)) {
        const d = deltaPct(oldAgg[cls].bytes, newAgg[cls].bytes)
        findings.push({ severity: 'diff', sample: file, message: `${cls} size ${oldAgg[cls].bytes}→${newAgg[cls].bytes}B (Δ ${d === null ? 'inf(zero baseline)' : d.toFixed(1) + '%'} > ${thr}%)` })
      }
    }

    // Wall-clock regression (diagnostic-severity note, surfaced as a diff for visibility).
    if (oldR.ms > 0) {
      const reg = ((newR.ms - oldR.ms) / oldR.ms) * 100
      if (reg > WALLCLOCK_REGRESSION_PCT) findings.push({ severity: 'diff', sample: file, message: `wall-clock ${oldR.ms}→${newR.ms}ms (+${reg.toFixed(0)}% > ${WALLCLOCK_REGRESSION_PCT}% — investigate)` })
    }
  }
  return findings
}

function main(argv: string[]): number {
  const [oldImage, newImage, samplesArg] = argv
  if (!oldImage || !newImage) {
    console.error('usage: tsx scripts/comparator/cli.ts <OLD_IMAGE> <NEW_IMAGE> [SAMPLES_DIR]')
    return EXIT.USAGE
  }
  // Per-binary version flags: docker uses --version (client only, no daemon), ffmpeg tools use
  // -version (single dash; `--version` is an unknown option and exits non-zero).
  for (const [bin, arg] of [['docker', '--version'], ['ffprobe', '-version']] as const) {
    if (spawnSync(bin, [arg], { encoding: 'utf8' }).status !== 0) {
      console.error(`missing dependency: ${bin}`)
      return EXIT.USAGE
    }
  }
  const samplesDir = samplesArg || path.join(os.homedir(), 'menc-samples')
  if (!fs.existsSync(samplesDir) || listFiles(samplesDir).length === 0) {
    console.error(`no corpus at '${samplesDir}' — supply real media (portrait HDR .mov, SDR .mov, HEIC, MP3, M4A).`)
    return EXIT.USAGE
  }
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'menc-compare-'))
  try {
    console.error(`# encoding corpus (${listFiles(samplesDir).length} samples) in OLD (${oldImage})…`)
    const oldRun = runImage('OLD', oldImage, samplesDir, path.join(work, 'old'))
    console.error(`# encoding corpus in NEW (${newImage})…`)
    const newRun = runImage('NEW', newImage, samplesDir, path.join(work, 'new'))

    const findings = compareOutputs(oldRun, newRun)
    const code = deriveExitCode(findings)

    const integrity = findings.filter((f) => f.severity === 'integrity')
    const diffs = findings.filter((f) => f.severity === 'diff')
    if (integrity.length) {
      console.error('\nINTEGRITY failures (verification not trustworthy):')
      for (const f of integrity) console.error(`  ✗ [${f.sample}] ${f.message}`)
    }
    if (diffs.length) {
      console.error('\nDifferences beyond tolerance:')
      for (const f of diffs) console.error(`  Δ [${f.sample}] ${f.message}`)
    }
    console.error(
      code === EXIT.PASS
        ? `\nCOMPARATOR PASS — ${oldRun.parsed.successes.length} samples, outputs equivalent within tolerance. (Still do the human A/V pass on the HDR sample.)`
        : code === EXIT.DIFF
          ? `\nCOMPARATOR DIFF — outputs differ beyond tolerance; understand each before proceeding.`
          : `\nCOMPARATOR INTEGRITY FAILURE — cannot certify; fix the above and re-run.`,
    )
    console.error(`workspace: ${work}`)
    return code
  } catch (e) {
    if (e instanceof ComparatorError) {
      console.error(`\nFATAL: ${e.message}`)
      console.error(`workspace: ${work}`)
      return e.code
    }
    throw e
  }
}

if (require.main === module) {
  process.exit(main(process.argv.slice(2)))
}
