/**
 * Guards that close the LFI half of ffmpeg input-hardening: a source that is really an
 * HLS/ffconcat/DASH manifest must be rejected before ffprobe/ffmpeg opens it, and a
 * container that ffprobe reports as one able to reference external files must be rejected too.
 */

import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'

import { describe, it, expect, beforeAll, afterAll } from 'vitest'

import {
  assertNotFfmpegPlaylist,
  assertSafeContainer,
  assertDurationWithinLimit,
  maxProbedDurationSec,
} from '../src/mediaGuard'

describe('assertNotFfmpegPlaylist', () => {
  let dir: string
  beforeAll(() => {
    dir = mkdtempSync(path.join(os.tmpdir(), 'menc-guard-'))
  })
  afterAll(() => rmSync(dir, { recursive: true, force: true }))

  const write = (name: string, content: Buffer | string): string => {
    const p = path.join(dir, name)
    writeFileSync(p, content)
    return p
  }

  it.each([
    ['HLS master', '#EXTM3U\n#EXT-X-VERSION:3\n'],
    ['HLS tag', '#EXT-X-STREAM-INF:BANDWIDTH=1\n'],
    ['ffconcat script', "ffconcat version 1.0\nfile '/etc/passwd'\n"],
    ['DASH xml', '<?xml version="1.0"?>\n<MPD></MPD>'],
    ['MPD root', '<MPD xmlns="urn:mpeg:dash"></MPD>'],
    ['DASH with comment prolog', '<!--dash manifest--><MPD dash:profile="x"></MPD>'],
    ['DASH with xml decl + doctype', '<?xml version="1.0"?><!DOCTYPE MPD><MPD/>'],
    ['generic leading markup', '<whatever>'],
    ['BOM then XML comment then MPD', '﻿<!--c--><MPD/>'],
    ['BOM then HLS', '﻿#EXTM3U\n'],
    ['leading whitespace then HLS', '\n\t  #EXTM3U\n'],
    // Padding attacks: a manifest can't push its marker past the sniff window with whitespace.
    ['whitespace-padded HLS (within window)', ' '.repeat(100) + '#EXTM3U\n'],
    ['whitespace-padded DASH (past window → fail closed)', ' '.repeat(600) + '<MPD></MPD>'],
    ['whitespace-only header', '   \n\t   \r\n  '],
  ])('rejects a %s masquerading as media', async (_label, content) => {
    const p = write('src.bin', content)
    await expect(assertNotFfmpegPlaylist(p)).rejects.toThrow(/rejected source/)
  })

  it('accepts a binary MP4 header (ftyp)', async () => {
    // 00 00 00 18 'ftyp' 'isom'
    const buf = Buffer.from([
      0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d,
    ])
    const p = write('ok.mp4', buf)
    await expect(assertNotFfmpegPlaylist(p)).resolves.toBeUndefined()
  })

  it('accepts a JPEG header', async () => {
    const p = write('ok.jpg', Buffer.from([0xff, 0xd8, 0xff, 0xe0]))
    await expect(assertNotFfmpegPlaylist(p)).resolves.toBeUndefined()
  })

  it('accepts a RIFF/WAV header', async () => {
    const p = write('ok.wav', Buffer.from('RIFF....WAVEfmt '))
    await expect(assertNotFfmpegPlaylist(p)).resolves.toBeUndefined()
  })
})

describe('assertSafeContainer', () => {
  it.each(['hls', 'applehttp', 'dash', 'concat', 'sdp', 'mov,mp4,dash'])(
    'rejects the external-reference container %s',
    (fmt) => {
      expect(() => assertSafeContainer(fmt)).toThrow(/external files/)
    }
  )

  it.each([
    'mov,mp4,m4a,3gp,3g2,mj2',
    'mp3',
    'wav',
    'matroska,webm',
    'aac',
    undefined,
  ])('accepts the ordinary container %s', (fmt) => {
    expect(() => assertSafeContainer(fmt as string | undefined)).not.toThrow()
  })
})

describe('assertDurationWithinLimit', () => {
  it('accepts a finite duration at or under the limit', () => {
    expect(() => assertDurationWithinLimit(3600, 3600)).not.toThrow()
    expect(() => assertDurationWithinLimit(0.4, 3600)).not.toThrow()
  })
  it('rejects a duration over the limit', () => {
    expect(() => assertDurationWithinLimit(3601, 3600)).toThrow(/exceeds 3600s/)
  })
  it('fails closed on unknown/non-finite/zero duration', () => {
    expect(() => assertDurationWithinLimit(NaN, 3600)).toThrow(/unknown or zero/)
    expect(() => assertDurationWithinLimit(0, 3600)).toThrow(/unknown or zero/)
    expect(() => assertDurationWithinLimit(-5, 3600)).toThrow(/unknown or zero/)
  })
})

describe('maxProbedDurationSec', () => {
  it('takes the max across all streams and the container', () => {
    const probe = {
      streams: [{ duration: '5' }, { duration: '900' }],
      format: { duration: '120' },
    }
    // Longer audio stream (900) must win over a short video stream (5) and the container.
    expect(maxProbedDurationSec(probe)).toBe(900)
  })
  it('ignores non-finite stream durations but uses the container', () => {
    const probe = {
      streams: [{ duration: 'N/A' }, { duration: undefined }],
      format: { duration: '42' },
    }
    expect(maxProbedDurationSec(probe)).toBe(42)
  })
  it('returns NaN when nothing reports a finite duration (caller fails closed)', () => {
    const probe = { streams: [{ duration: 'N/A' }], format: {} }
    expect(Number.isNaN(maxProbedDurationSec(probe))).toBe(true)
  })
})
