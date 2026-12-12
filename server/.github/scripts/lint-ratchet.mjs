#!/usr/bin/env node
// Lint ratchet — the same shape as typecheck-ratchet.mjs, for the same reason.
//
// `yarn rw lint` reports old errors on a clean checkout, so a plain lint job
// would fail on every PR from the first day and be ignored within a week. This
// records today's errors as a ceiling and fails only when a PR adds one.
//
// It also guards something the type ratchet does not: whether ESLint RUNS.
// On 2026-08-26 a grouped dependency update bumped prettier-plugin-tailwindcss
// to a release requiring prettier 3 while the repo is on prettier 2, and
// `yarn rw lint` died with "Cannot find module 'prettier/plugins/angular'".
// Every one of the three CI jobs passed, because none of them lint. A crash
// produces zero findings, which is indistinguishable from a clean run unless
// something checks — so an unparseable or empty result is a hard failure here,
// never "no errors".
//
// Usage:
//   node .github/scripts/lint-ratchet.mjs                  check (exit 1 on new)
//   node .github/scripts/lint-ratchet.mjs --update         lower the ceiling
//   node .github/scripts/lint-ratchet.mjs --update --force …and raise it

import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = join(HERE, '..', '..')
const BASELINE_PATH = join(HERE, 'lint-baseline.json')

// The two hand-written trees. Everything else is generated or vendored.
const TARGETS = ['api/src', 'web/src']

const runEslint = () => {
  const eslint = join(REPO_ROOT, 'node_modules', '.bin', 'eslint')
  const args = [...TARGETS, '--format', 'json', '--no-error-on-unmatched-pattern']

  let stdout
  try {
    stdout = execFileSync(eslint, args, {
      cwd: REPO_ROOT,
      encoding: 'utf8',
      maxBuffer: 128 * 1024 * 1024,
    })
  } catch (error) {
    // ESLint exits non-zero whenever it reports an error, so a non-zero status
    // is the normal path. What is NOT normal is exiting without JSON: that means
    // it failed to start — a broken plugin, an unresolvable config, a peer
    // mismatch. Treating that as "no findings" is exactly how a broken linter
    // ships past a green pipeline.
    stdout = error.stdout
    if (typeof stdout !== 'string' || stdout.trim() === '') {
      console.error('ESLint failed to run — this is a toolchain failure, not a')
      console.error('clean result. Nothing was linted.\n')
      console.error(error.stderr || error.message)
      process.exit(2)
    }
  }

  try {
    return JSON.parse(stdout)
  } catch {
    console.error('ESLint produced output that is not JSON. Nothing was linted.')
    console.error(stdout.slice(0, 2000))
    process.exit(2)
  }
}

/**
 * Count ERRORS keyed by `file|ruleId`.
 *
 * Warnings are excluded deliberately: there are 114 of them, almost all
 * formatting and react/prop-types, and gating on them would bury the signal
 * this exists to carry.
 *
 * Keyed on the rule rather than the message, unlike the type ratchet. Lint
 * messages embed identifiers — "'Link' is defined but never used" — so renaming
 * a variable would read as a brand-new finding. The rule id is stable, and the
 * per-file count still catches the same rule being broken one more time.
 */
const collect = (results) => {
  const counts = new Map()
  const lines = new Map()
  const perTarget = new Map(TARGETS.map((target) => [target, 0]))
  let filesLinted = 0

  for (const result of results) {
    filesLinted += 1
    const file = relative(REPO_ROOT, result.filePath)
    const target = TARGETS.find(
      (candidate) => file === candidate || file.startsWith(`${candidate}/`)
    )
    if (target) perTarget.set(target, perTarget.get(target) + 1)
    for (const message of result.messages) {
      if (message.severity !== 2) continue
      // A parse/config failure arrives as a severity-2 message with no ruleId.
      const rule = message.ruleId ?? 'FATAL'
      const key = `${file}|${rule}`
      counts.set(key, (counts.get(key) ?? 0) + 1)
      lines.set(key, [...(lines.get(key) ?? []), message.line])
    }
  }

  return { counts, lines, filesLinted, perTarget }
}

const { counts, lines, filesLinted, perTarget } = collect(runEslint())

// Checked PER TARGET, not on the total. `--no-error-on-unmatched-pattern` keeps
// ESLint quiet when a tree stops matching, so if an ignore or config change
// dropped `web/src` while `api/src` still linted its 280 files, the combined
// count would look healthy: the vanished web entries would read as fixes, and
// every future web error would go unchecked. Same failure this script exists to
// catch, one level down.
const unlinted = TARGETS.filter((target) => (perTarget.get(target) ?? 0) === 0)
if (unlinted.length > 0) {
  console.error(`ESLint linted 0 files under: ${unlinted.join(', ')}`)
  console.error('That tree is unguarded — this is a config failure, not a clean')
  console.error('result. Nothing in it would ever fail the gate.')
  process.exit(2)
}

const total = [...counts.values()].reduce((sum, n) => sum + n, 0)
const isUpdate = process.argv.includes('--update')
const isForce = process.argv.includes('--force')

let baseline = {}
let baselineExists = true
try {
  baseline = JSON.parse(readFileSync(BASELINE_PATH, 'utf8'))
} catch (error) {
  baselineExists = false
  if (!isUpdate) {
    console.error(`Could not read baseline at ${BASELINE_PATH}: ${error.message}`)
    console.error('Generate one with: node .github/scripts/lint-ratchet.mjs --update')
    process.exit(2)
  }
}

const baselineTotal = Object.values(baseline).reduce((sum, n) => sum + n, 0)

const regressions = []
for (const [key, count] of counts) {
  const allowed = baseline[key] ?? 0
  if (count > allowed) regressions.push({ key, count, allowed, at: lines.get(key) })
}

const reportRegressions = () => {
  const byFile = new Map()
  for (const regression of regressions) {
    const file = regression.key.split('|')[0]
    byFile.set(file, [...(byFile.get(file) ?? []), regression])
  }
  for (const [file, entries] of [...byFile.entries()].sort()) {
    console.error(`  ${file}`)
    for (const { key, count, allowed, at } of entries) {
      const rule = key.split('|')[1]
      const newLines = at.slice(allowed).join(', ')
      const repeat = allowed > 0 ? ` (was ${allowed}×, now ${count}×)` : ''
      console.error(`    line ${newLines}: ${rule}${repeat}`)
    }
    console.error('')
  }
}

const introduced = regressions.reduce((sum, { count, allowed }) => sum + count - allowed, 0)

if (isUpdate) {
  if (baselineExists && regressions.length > 0 && !isForce) {
    console.error(`Refusing to update: this would add ${introduced} NEW lint error(s).\n`)
    reportRegressions()
    console.error(
      'The baseline is a ceiling, never a floor. Fix these first, then re-run\n' +
        '--update to lock in the errors you actually fixed. If they are genuinely\n' +
        'unavoidable, accept them with --update --force and say why in the PR.'
    )
    process.exit(1)
  }
  if (regressions.length > 0) {
    console.warn(
      `⚠️  Accepting ${introduced} NEW lint error(s) into the baseline` +
        `${isForce ? ' (--force)' : ''}:\n`
    )
    reportRegressions()
  }
  const updated = Object.fromEntries([...counts.entries()].sort())
  writeFileSync(BASELINE_PATH, `${JSON.stringify(updated, null, 2)}\n`)
  console.log(`Baseline updated: ${total} error(s) across ${counts.size} unique key(s).`)
  process.exit(0)
}

console.log(`lint: ${total} error(s) now, ${baselineTotal} in baseline. (${filesLinted} files linted)`)

const fixedCount = Object.entries(baseline).filter(
  ([key, count]) => (counts.get(key) ?? 0) < count
).length
if (fixedCount > 0) {
  console.log(
    `${fixedCount} baseline entr${fixedCount === 1 ? 'y' : 'ies'} improved — nice. ` +
      'Run `node .github/scripts/lint-ratchet.mjs --update` to lock that in.'
  )
}

if (regressions.length === 0) {
  console.log('No new lint errors. ✅')
  process.exit(0)
}

console.error(`\n${introduced} NEW lint error(s) introduced by this change:\n`)
reportRegressions()
console.error('Fix these before merging. This gate only blocks NEW errors; the')
console.error('pre-existing ones are burndown work, not yours to clear.')
process.exit(1)
