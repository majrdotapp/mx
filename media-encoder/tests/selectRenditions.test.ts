/**
 * Regression pin for the `selectRenditions` production seam.
 *
 * `selectRenditions` is exported (from a module-private const) purely so the encoded-output
 * comparator's in-container driver can invoke each image's OWN default ladder instead of a
 * host-supplied copy. Exporting it must not change what `encode()` selects, so this test pins
 * the exact default ladder + the selector's filter/fallback semantics. If the production ladder
 * ever changes, this test — and the comparator that reads the same function — both surface it.
 */
import { describe, it, expect } from 'vitest'

import { selectRenditions } from '../src/encoders/video'

// The authoritative default ladder (portrait-oriented mobile ladder; `width` is the short-edge
// target, not the output width — the encoder recomputes real dims from the source).
const LADDER = [
  { name: '240p', height: 426, width: 240, videoBitrate: 400000, audioBitrate: 64000 },
  { name: '360p', height: 640, width: 360, videoBitrate: 800000, audioBitrate: 128000 },
  { name: '480p', height: 842, width: 480, videoBitrate: 1400000, audioBitrate: 192000 },
  { name: '720p', height: 1280, width: 720, videoBitrate: 2800000, audioBitrate: 192000 },
  { name: '1080p', height: 1920, width: 1080, videoBitrate: 5000000, audioBitrate: 256000 },
]

describe('selectRenditions (production seam — behavior unchanged)', () => {
  it('no argument → the full default ladder in order', () => {
    expect(selectRenditions()).toEqual(LADDER)
  })

  it('empty request → the full default ladder (empty is treated as "default")', () => {
    expect(selectRenditions([])).toEqual(LADDER)
  })

  it('name filter → exactly the requested rungs, in ladder order', () => {
    expect(selectRenditions(['360p', '1080p'])).toEqual([LADDER[1], LADDER[4]])
    // Order follows the ladder, not the request order.
    expect(selectRenditions(['1080p', '240p'])).toEqual([LADDER[0], LADDER[4]])
  })

  it('unknown-only request → falls back to the full ladder (never an empty encode)', () => {
    expect(selectRenditions(['does-not-exist'])).toEqual(LADDER)
  })

  it('yields a distinct array + rung objects on every call (no shared reference)', () => {
    const a = selectRenditions()
    const b = selectRenditions()
    expect(a).toEqual(b)
    expect(a).not.toBe(b) // different array instances
    expect(a[0]).not.toBe(b[0]) // different rung objects too
    expect(selectRenditions(['240p'])).toEqual([LADDER[0]])
  })

  it('returns read-only copies — mutating the result cannot corrupt the ladder for later calls', () => {
    const first = selectRenditions()
    // Sort, append, and edit a rung — exactly the mutations the review flagged.
    first.sort((x, y) => y.height - x.height)
    first.push({ name: 'evil', height: 1, width: 1, videoBitrate: 1, audioBitrate: 1 })
    first[0].videoBitrate = 999999
    // A later default call is completely unaffected.
    expect(selectRenditions()).toEqual(LADDER)
    // And a filtered call still returns pristine rungs.
    expect(selectRenditions(['240p'])).toEqual([LADDER[0]])
  })
})
