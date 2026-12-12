/**
 * Comparator integration tests — require Docker AND the two runtime images. Gated so CI (which
 * has neither the images nor a build) SKIPS them; they run locally. Image tags are overridable
 * via COMPARATOR_OLD_IMAGE / COMPARATOR_NEW_IMAGE (default the local menc:node20 / menc:node24
 * pair built during the Node 24 PR — the old-vs-current self-validation pair).
 */
import { describe, it, expect, beforeAll } from 'vitest'
import { spawnSync } from 'node:child_process'
import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'

import { EXIT } from './schema'
import { deriveExitCode } from './core'
import { runImage, compareOutputs, ComparatorError } from './cli'

const OLD_IMAGE = process.env.COMPARATOR_OLD_IMAGE || 'menc:node20'
const NEW_IMAGE = process.env.COMPARATOR_NEW_IMAGE || 'menc:node24'

const has = (bin: string, args: string[]) => spawnSync(bin, args, { encoding: 'utf8', stdio: 'ignore' as const }).status === 0
const dockerOk = has('docker', ['version'])
const imageOk = (t: string) => dockerOk && has('docker', ['image', 'inspect', t])
const NEW_OK = imageOk(NEW_IMAGE)
const PAIR_OK = NEW_OK && imageOk(OLD_IMAGE)

let samples = ''
let broken = ''
beforeAll(() => {
  samples = fs.mkdtempSync(path.join(os.tmpdir(), 'menc-corpus-'))
  // Synthetic committed-free fixture: a tiny lavfi clip (host ffmpeg only generates the SOURCE;
  // the images do the real encode). Real media (~/menc-samples) is used by the CLI, not here.
  spawnSync('ffmpeg', ['-y', '-f', 'lavfi', '-i', 'testsrc=duration=1:size=240x426:rate=12', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=1', '-shortest', '-pix_fmt', 'yuv420p', '-c:v', 'libx264', path.join(samples, 'synthetic.mp4')], { stdio: 'ignore' })
  broken = fs.mkdtempSync(path.join(os.tmpdir(), 'menc-broken-'))
  fs.writeFileSync(path.join(broken, 'bad.mp4'), 'this is not a video')
})

// Gated on image presence (not just docker) so the whole integration suite is local-only and CI
// — which has neither the images nor a build — stays Docker-free. CI's coverage is core.test.ts.
describe.skipIf(!NEW_OK)('docker execution failures → INTEGRITY(3)', () => {
  it('a nonexistent image aborts with exit code 3', () => {
    const out = fs.mkdtempSync(path.join(os.tmpdir(), 'menc-out-'))
    try {
      runImage('OLD', 'menc:__does_not_exist__', samples, out)
      throw new Error('expected ComparatorError')
    } catch (e) {
      expect(e).toBeInstanceOf(ComparatorError)
      expect((e as ComparatorError).code).toBe(EXIT.INTEGRITY)
    }
  }, 120_000)
})

describe.skipIf(!NEW_OK)(`driver failures in a real image (${NEW_IMAGE})`, () => {
  it('a broken/unsupported sample makes runImage fail with exit 3 (driver exits non-zero)', () => {
    const out = fs.mkdtempSync(path.join(os.tmpdir(), 'menc-out-'))
    try {
      runImage('NEW', NEW_IMAGE, broken, out)
      throw new Error('expected ComparatorError')
    } catch (e) {
      expect(e).toBeInstanceOf(ComparatorError)
      expect((e as ComparatorError).code).toBe(EXIT.INTEGRITY)
    }
  }, 120_000)
})

describe.skipIf(!NEW_OK)('bind mount writable under a non-1000 uid (Finding #6)', () => {
  it('runs the image as uid 99999 and still encodes (mount made world-writable by runImage)', () => {
    // Reproduces a host whose uid is not 1000: the container runs as 99999, which owns nothing in
    // the image, yet the encode succeeds because runImage chmods the bind-mounted /out and the
    // driver verifies writability before starting. Without the fix the driver fails on mkdir /out.
    const out = fs.mkdtempSync(path.join(os.tmpdir(), 'menc-uid-'))
    const run = runImage('NEW', NEW_IMAGE, samples, out, ['--user', '99999:99999'])
    expect(run.parsed.successes.length).toBeGreaterThan(0)
  }, 120_000)
})

describe.skipIf(!PAIR_OK)(`self-validation: ${OLD_IMAGE} vs ${NEW_IMAGE} (encode-equivalent)`, () => {
  it('recognizes the two images as equivalent within tolerance → PASS(0)', () => {
    const work = fs.mkdtempSync(path.join(os.tmpdir(), 'menc-sv-'))
    const oldRun = runImage('OLD', OLD_IMAGE, samples, path.join(work, 'old'))
    const newRun = runImage('NEW', NEW_IMAGE, samples, path.join(work, 'new'))
    expect(oldRun.parsed.successes.length).toBeGreaterThan(0)
    const findings = compareOutputs(oldRun, newRun)
    if (findings.length) console.error('unexpected findings:', findings)
    expect(deriveExitCode(findings)).toBe(EXIT.PASS)
  }, 180_000)
})
