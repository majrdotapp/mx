/**
 * Unit tests for the driver's pure dir-assignment helpers (Finding: collision-proof per-sample
 * output directories). Docker-free — runs in CI. driver.cjs is plain CJS (it must run inside the
 * runtime image, which has no tsx), so it is loaded via createRequire; requiring it does NOT run
 * main() (guarded by `require.main === module`) and does NOT touch /code (that require is inside
 * main), so this is safe on the host.
 */
import { describe, it, expect } from 'vitest'

// driver.cjs is CommonJS (it must run inside the runtime image, which has no tsx) and this project
// is CommonJS, so a bare require both typechecks (commonjs target) and runs under vitest.
const { sampleDirName, assignDirs } = require('./driver.cjs') as {
  sampleDirName: (f: string) => string
  assignDirs: (files: string[]) => Map<string, string>
}

describe('sampleDirName — unique, sanitized per-input directory (Finding #2)', () => {
  it('same basename, different extensions → DIFFERENT dirs', () => {
    // The exact bug in the review: sample.mp3 and sample.m4a must not share /out/sample.
    expect(sampleDirName('sample.mp3')).not.toBe(sampleDirName('sample.m4a'))
  })
  it('filenames differing only by spaces/punctuation → different dirs', () => {
    expect(sampleDirName('a b.mp4')).not.toBe(sampleDirName('a_b.mp4'))
    expect(sampleDirName('clip (1).mov')).not.toBe(sampleDirName('clip 1.mov'))
  })
  it('unicode / unusual but valid filenames → sanitized, distinct dir names', () => {
    const accented = sampleDirName('vidéo.mov')
    const plain = sampleDirName('video.mov')
    expect(accented).not.toBe(plain)
    expect(accented).toMatch(/^[A-Za-z0-9._-]+$/) // no spaces / separators / non-ascii in the dir
    expect(sampleDirName('a/b.mov')).toMatch(/^[A-Za-z0-9._-]+$/) // path separators neutralized
  })
  it('leading dots are neutralized (never a hidden dir)', () => {
    expect(sampleDirName('.hidden.mov').startsWith('.')).toBe(false)
  })
  it('deterministic — same name → same dir', () => {
    expect(sampleDirName('clip.mov')).toBe(sampleDirName('clip.mov'))
  })
})

describe('assignDirs — whole-corpus mapping with explicit collision detection (Finding #2)', () => {
  it('maps a mixed corpus to all-unique dirs', () => {
    const files = ['sample.mp3', 'sample.m4a', 'a b.mp4', 'a_b.mp4', 'clip.mov']
    const m = assignDirs(files)
    expect(m.size).toBe(files.length)
    expect(new Set([...m.values()]).size).toBe(files.length) // every dir distinct
  })
  it('DETECTS a collision and throws rather than silently overwriting', () => {
    expect(() => assignDirs(['dup.mov', 'dup.mov'])).toThrow(/collision/)
  })
})
