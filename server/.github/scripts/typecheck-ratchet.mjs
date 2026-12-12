#!/usr/bin/env node
// API type-check ratchet.
//
// The api side does not compile cleanly — there are ~105 pre-existing
// TypeScript errors, and nothing in CI has ever run the type checker. That is
// not a cosmetic gap: one production bug (GraphQL errors never
// reached Sentry for the life of the app) that `tsc` had been flagging the
// whole time, on the exact line, and no one saw it because no job ran.
//
// Fixing all of them is a separate project. This gate stops the pile from growing:
// it records today's diagnostics as a baseline and fails only when a PR adds
// one. Existing diagnostics are free to disappear — the baseline is a ceiling,
// never a floor.
//
// Usage:
//   node .github/scripts/typecheck-ratchet.mjs                  check (exit 1 on new)
//   node .github/scripts/typecheck-ratchet.mjs --update         lower the ceiling
//   node .github/scripts/typecheck-ratchet.mjs --update --force …and raise it
//
// `--update` refuses to write a baseline that would accept a new diagnostic,
// so re-baselining after a fix cannot quietly whitelist an error introduced in
// the same PR. `--force` overrides that and prints exactly what it is letting
// through — deliberate, visible in the diff, and worth explaining in the PR.
//
// Requires `yarn rw g types` to have run first: api/tsconfig.json includes
// .redwood/types, and without it every generated type resolves as missing.

import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = join(HERE, '..', '..')
const API_DIR = join(REPO_ROOT, 'api')
const BASELINE_PATH = join(HERE, 'typecheck-baseline.json')

// `--skipLibCheck` drops diagnostics from node_modules and from Redwood's
// generated .redwood/types — framework output we neither wrote nor can fix.
// What survives is exactly the hand-written code under api/src.
const TSC_ARGS = ['--noEmit', '--skipLibCheck', '--pretty', 'false']

// tsc line format: `src/foo.ts(12,34): error TS2345: Argument of type ...`
// Multi-line messages continue on indented lines, which do not match and are
// skipped — so a key holds the first line of the message, which is the stable
// part anyway.
const DIAGNOSTIC =
  /^(?<file>[^(]+)\((?<line>\d+),(?<col>\d+)\): error (?<code>TS\d+): (?<message>.*)$/

const runTsc = () => {
  const tsc = join(REPO_ROOT, 'node_modules', '.bin', 'tsc')
  try {
    execFileSync(tsc, TSC_ARGS, { cwd: API_DIR, encoding: 'utf8' })
    return '' // clean compile
  } catch (error) {
    // tsc exits non-zero whenever it reports anything, so a non-zero status is
    // the normal path here. Distinguish that from a failure to run at all: no
    // captured stdout means we never got diagnostics, and treating that as
    // "zero errors" would silently disable the gate.
    if (typeof error.stdout !== 'string' || error.stdout.trim() === '') {
      console.error('Failed to run tsc:', error.stderr || error.message)
      process.exit(2)
    }
    return error.stdout
  }
}

/**
 * Collapse tsc output into a count keyed by `file|code|message`.
 *
 * Deliberately *not* keyed on line number. A key that includes the line makes
 * every diagnostic below an inserted import look brand new, so the gate would
 * cry wolf on formatting-only diffs and get ignored. Keying on the message
 * instead is stable under line shifts, and the count catches the case a plain
 * key set would miss: the same mistake made a second time in the same file.
 *
 * Lines are still collected per key so the report can point at real code.
 */
const collect = (output) => {
  const counts = new Map()
  const lines = new Map()

  for (const raw of output.split('\n')) {
    const match = DIAGNOSTIC.exec(raw.trim())
    if (!match) continue

    const { file, line, code, message } = match.groups
    // Anything outside api/src is framework or generated; not ours to gate.
    if (!file.startsWith('src/')) continue

    const key = `${file}|${code}|${message}`
    counts.set(key, (counts.get(key) ?? 0) + 1)
    lines.set(key, [...(lines.get(key) ?? []), Number(line)])
  }

  return { counts, lines }
}

const describe = (key) => {
  const [file, code, message] = key.split('|')
  return { file, code, message }
}

const { counts, lines } = collect(runTsc())
const total = [...counts.values()].reduce((sum, n) => sum + n, 0)

const isUpdate = process.argv.includes('--update')
const isForce = process.argv.includes('--force')

// The baseline is read even when updating. `--update` has to know the current
// ceiling in order to refuse to raise it: a PR that fixes five errors and adds
// two would otherwise re-baseline both away, net count drops, CI goes green,
// and the two new ones are permanently whitelisted. That is the exact hole a
// raw error-count gate has, reintroduced through the back door — so `--update`
// only ever lets the ceiling fall.
let baseline = {}
let baselineExists = true
try {
  baseline = JSON.parse(readFileSync(BASELINE_PATH, 'utf8'))
} catch (error) {
  baselineExists = false
  if (!isUpdate) {
    console.error(
      `Could not read baseline at ${BASELINE_PATH}: ${error.message}`
    )
    console.error(
      'Generate one with: node .github/scripts/typecheck-ratchet.mjs --update'
    )
    process.exit(2)
  }
}

const baselineTotal = Object.values(baseline).reduce((sum, n) => sum + n, 0)

// A regression is either a diagnostic we have never seen, or one we have seen
// but now occurs more often than the baseline allows.
const regressions = []
for (const [key, count] of counts) {
  const allowed = baseline[key] ?? 0
  if (count > allowed) {
    regressions.push({ key, count, allowed, at: lines.get(key) })
  }
}

// Group by file: when a file is renamed its whole diagnostic set reads as new,
// and seeing them under one path makes that obvious at a glance.
const reportRegressions = () => {
  const byFile = new Map()
  for (const regression of regressions) {
    const { file } = describe(regression.key)
    byFile.set(file, [...(byFile.get(file) ?? []), regression])
  }

  for (const [file, entries] of [...byFile.entries()].sort()) {
    console.error(`  ${file}`)
    for (const { key, count, allowed, at } of entries) {
      const { code, message } = describe(key)
      // Show the newly-added occurrences, i.e. the tail past what's allowed.
      const newLines = at.slice(allowed).join(', ')
      const repeat = allowed > 0 ? ` (was ${allowed}×, now ${count}×)` : ''
      console.error(`    line ${newLines}: ${code}: ${message}${repeat}`)
    }
    console.error('')
  }
}

const introduced = regressions.reduce(
  (sum, { count, allowed }) => sum + count - allowed,
  0
)

if (isUpdate) {
  // Bootstrapping the very first baseline has nothing to regress against.
  if (baselineExists && regressions.length > 0 && !isForce) {
    console.error(
      `Refusing to update: this would add ${introduced} NEW type error(s) ` +
        'to the baseline.\n'
    )
    reportRegressions()
    console.error(
      'The baseline is a ceiling, never a floor. Fix these first, then ' +
        're-run --update to lock in the errors you actually fixed.\n' +
        'If they are genuinely unavoidable (e.g. a dependency upgrade), ' +
        'accept them deliberately with --update --force and say why in the PR.'
    )
    process.exit(1)
  }

  if (regressions.length > 0) {
    console.warn(
      `⚠️  Accepting ${introduced} NEW type error(s) into the baseline` +
        `${isForce ? ' (--force)' : ''}:\n`
    )
    reportRegressions()
  }

  const updated = Object.fromEntries([...counts.entries()].sort())
  writeFileSync(BASELINE_PATH, `${JSON.stringify(updated, null, 2)}\n`)
  console.log(
    `Baseline updated: ${total} diagnostic(s) across ${counts.size} unique key(s).`
  )
  process.exit(0)
}

const fixed = Object.entries(baseline).filter(
  ([key, count]) => (counts.get(key) ?? 0) < count
)

console.log(
  `api type-check: ${total} diagnostic(s) now, ${baselineTotal} in baseline.`
)

if (fixed.length > 0) {
  const recovered = fixed.reduce(
    (sum, [key, count]) => sum + count - (counts.get(key) ?? 0),
    0
  )
  console.log(
    `${recovered} baseline diagnostic(s) no longer occur — nice. Run ` +
      `\`node .github/scripts/typecheck-ratchet.mjs --update\` to lock that in.`
  )
}

if (regressions.length === 0) {
  console.log('No new type errors. ✅')
  process.exit(0)
}

console.error(`\n${introduced} NEW type error(s) introduced by this change:\n`)

reportRegressions()

console.error(
  'Fix these before merging. This gate only blocks NEW errors — the ' +
    `${baselineTotal} pre-existing ones are burndown work, not yours to clear.`
)
process.exit(1)
