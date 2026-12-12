/**
 * Metering: event shape per media type and outcome, the privacy invariant (counts and enums
 * only — nothing from source/destination/callback/jobId may reach the ledger), and
 * postUsageEvent's never-throw / disabled-when-unconfigured semantics.
 */

import { describe, expect, it, vi } from 'vitest'

import type { Manifest } from '../src/contract'
import { logEvent } from '../src/logging'
import { accumulateMeasures, buildUsageEvent, postUsageEvent } from '../src/metering'

// Spy on logEvent so the log-only path's content is assertable — in disabled mode that log
// line IS the usage record.
vi.mock('../src/logging', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/logging')>()
  return { ...actual, logEvent: vi.fn() }
})

const ATTRIBUTION = { account: 'majr', product: 'majr' }
const MEASURES = { inputBytes: 51_200_000, outputBytes: 128_000_000, encodeMs: 51_234 }

// Deliberately hostile fixture: every content-ish string is a marker that must NEVER appear
// in a serialized usage event.
const VIDEO_MANIFEST: Manifest = {
  type: 'video',
  primary: { path: 'SECRET-prefix/playlist.m3u8', aspectRatio: 1.78, durationSec: 62.4 },
  poster: { path: 'SECRET-prefix/poster.webp', aspectRatio: 1.78 },
  renditions: [
    { height: 240, bandwidth: 400_000, path: 'SECRET-prefix/240p.m3u8' },
    { height: 480, bandwidth: 1_400_000, path: 'SECRET-prefix/480p.m3u8' },
    { height: 720, bandwidth: 2_800_000, path: 'SECRET-prefix/720p.m3u8' },
    { height: 1080, bandwidth: 5_000_000, path: 'SECRET-prefix/1080p.m3u8' },
  ],
}

describe('buildUsageEvent', () => {
  it('shapes a SUCCEEDED video event with full quantities', () => {
    const event = buildUsageEvent({
      attribution: ATTRIBUTION,
      contentType: 'video/mp4',
      outcome: 'SUCCEEDED',
      manifest: VIDEO_MANIFEST,
      measures: MEASURES,
    })
    expect(event).toEqual({
      service: 'media-encoding',
      account: 'majr',
      product: 'majr',
      via: 'http',
      quantities: {
        jobs: 1,
        input_bytes: 51_200_000,
        output_bytes: 128_000_000,
        encode_ms: 51_234,
        duration_seconds: 62.4,
        renditions: 4,
      },
      labels: { media_type: 'video', status: 'SUCCEEDED' },
    })
  })

  it('audio events carry duration but no renditions; image events carry neither', () => {
    const audio = buildUsageEvent({
      attribution: ATTRIBUTION,
      contentType: 'audio/mpeg',
      outcome: 'SUCCEEDED',
      manifest: {
        type: 'audio',
        primary: { path: 'SECRET/audio.m4a', durationSec: 240.5 },
        metadata: null,
      },
      measures: MEASURES,
    })
    expect(audio.quantities.duration_seconds).toBe(240.5)
    expect(audio.quantities.renditions).toBeUndefined()
    expect(audio.labels.media_type).toBe('audio')

    const image = buildUsageEvent({
      attribution: ATTRIBUTION,
      contentType: 'image/heic',
      outcome: 'SUCCEEDED',
      manifest: { type: 'image', primary: { path: 'SECRET/image.webp', aspectRatio: 1 } },
      measures: MEASURES,
    })
    expect(image.quantities.duration_seconds).toBeUndefined()
    expect(image.labels.media_type).toBe('image')
  })

  it('FAILED events without manifest/measures still meter the job with a media_type', () => {
    const event = buildUsageEvent({
      attribution: ATTRIBUTION,
      contentType: 'video/quicktime',
      outcome: 'FAILED',
    })
    expect(event.quantities).toEqual({ jobs: 1 })
    expect(event.labels).toEqual({ media_type: 'video', status: 'FAILED' })
  })

  it('FAILED events carry the PARTIAL costs actually incurred (download-then-reject case)', () => {
    // A 2 GiB download that ffmpeg then rejects cost real bytes and worker time — the event
    // must say so, with no fabricated output_bytes.
    const event = buildUsageEvent({
      attribution: ATTRIBUTION,
      contentType: 'video/mp4',
      outcome: 'FAILED',
      measures: { inputBytes: 2_147_483_648, encodeMs: 8_500 },
    })
    expect(event.quantities).toEqual({
      jobs: 1,
      input_bytes: 2_147_483_648,
      encode_ms: 8_500,
    })
    expect(event.quantities.output_bytes).toBeUndefined()
    expect(event.labels.status).toBe('FAILED')
  })

  it('never leaks paths, buckets, keys, URLs, or jobIds into the event (privacy invariant)', () => {
    const serialized = JSON.stringify(
      buildUsageEvent({
        attribution: ATTRIBUTION,
        contentType: 'video/mp4',
        outcome: 'SUCCEEDED',
        manifest: VIDEO_MANIFEST,
        measures: MEASURES,
      })
    )
    expect(serialized).not.toContain('SECRET')
    expect(serialized).not.toContain('path')
    expect(serialized).not.toContain('bucket')
    expect(serialized).not.toContain('url')
    expect(serialized).not.toContain('jobId')
  })
})

describe('accumulateMeasures', () => {
  it('sums attempt costs onto prior attempts (every retry re-downloads and re-encodes)', () => {
    // Two failed downloads then a success: the job cost THREE downloads' bytes and the sum
    // of all attempts' worker time, not the last attempt's.
    const afterFail1 = accumulateMeasures(undefined, { inputBytes: 500, encodeMs: 1_000 })
    const afterFail2 = accumulateMeasures(afterFail1, { inputBytes: 500, encodeMs: 1_200 })
    const afterSuccess = accumulateMeasures(afterFail2, {
      inputBytes: 500,
      outputBytes: 2_000,
      encodeMs: 5_000,
    })
    expect(afterSuccess).toEqual({ inputBytes: 1_500, outputBytes: 2_000, encodeMs: 7_200 })
  })

  it('never fabricates a zero: a field unknown on both sides stays absent', () => {
    // A pre-download failure knows no byte counts; the FAILED event must omit input_bytes,
    // not claim 0 (buildUsageEvent skips undefined fields).
    const measures = accumulateMeasures(undefined, { encodeMs: 300 })
    expect(measures.inputBytes).toBeUndefined()
    expect(measures.outputBytes).toBeUndefined()
    expect(
      buildUsageEvent({
        attribution: ATTRIBUTION,
        contentType: 'video/mp4',
        outcome: 'FAILED',
        measures,
      }).quantities
    ).toEqual({ jobs: 1, encode_ms: 300 })
  })
})

describe('postUsageEvent', () => {
  const EVENT = buildUsageEvent({
    attribution: ATTRIBUTION,
    contentType: 'image/jpeg',
    outcome: 'SUCCEEDED',
    measures: MEASURES,
  })

  function withPlane<T>(fn: () => Promise<T>): Promise<T> {
    // config reads env at import; flip the already-imported object for the test's duration.
    return (async () => {
      const { config } = await import('../src/config')
      const mutable = config as unknown as { usageIngestUrl: string; keyMapToken: string }
      const prior = { url: mutable.usageIngestUrl, token: mutable.keyMapToken }
      mutable.usageIngestUrl = 'https://keymap.example/v1/usage-events'
      mutable.keyMapToken = 'km-secret'
      try {
        return await fn()
      } finally {
        mutable.usageIngestUrl = prior.url
        mutable.keyMapToken = prior.token
      }
    })()
  }

  it('is a no-op (log-only) when the key-map service is not configured', async () => {
    let called = false
    const spy = (async () => {
      called = true
      return new Response('{}', { status: 202 })
    }) as typeof fetch
    vi.mocked(logEvent).mockClear()
    await postUsageEvent(EVENT, spy) // env unset in tests
    expect(called).toBe(false)
    // The disabled log is the ONLY usage record in this mode — it must carry the full
    // attribution pair (product names are unique per account), EVERY label (reconciliation
    // must be able to split usage by media_type, not just status), and the counts.
    expect(logEvent).toHaveBeenCalledWith(
      'meter_disabled_event',
      expect.objectContaining({
        account: 'majr',
        product: 'majr',
        media_type: 'image',
        status: 'SUCCEEDED',
        jobs: 1,
      })
    )
  })

  it('POSTs the event with the key-map token when configured — and drains the response', async () => {
    await withPlane(async () => {
      const seen: { url?: string; auth?: string; body?: string } = {}
      let served: Response | undefined
      const spy = (async (url: unknown, init?: RequestInit) => {
        seen.url = String(url)
        seen.auth = (init?.headers as Record<string, string>)?.authorization
        seen.body = String(init?.body)
        return (served = new Response('{"accepted":true}', { status: 202 }))
      }) as typeof fetch
      await postUsageEvent(EVENT, spy)
      expect(seen.url).toBe('https://keymap.example/v1/usage-events')
      expect(seen.auth).toBe('Bearer km-secret')
      expect(JSON.parse(seen.body!)).toEqual(EVENT)
      // The 202 body must be consumed: undici pins the socket to the response until it is
      // read or canceled, and this fires once per completed job.
      expect(served?.bodyUsed).toBe(true)
    })
  })

  it('never throws — not on HTTP errors, not on network failures — and drains error bodies', async () => {
    await withPlane(async () => {
      let served: Response | undefined
      const http503 = (async () => (served = new Response('down', { status: 503 }))) as typeof fetch
      await expect(postUsageEvent(EVENT, http503)).resolves.toBeUndefined()
      expect(served?.bodyUsed).toBe(true)
      const boom = (async () => {
        throw new Error('network down')
      }) as typeof fetch
      await expect(postUsageEvent(EVENT, boom)).resolves.toBeUndefined()
    })
  })

  it('meter_write_failed carries every label and count the lost event held', async () => {
    await withPlane(async () => {
      vi.mocked(logEvent).mockClear()
      const http503 = (async () => new Response('down', { status: 503 })) as typeof fetch
      await postUsageEvent(EVENT, http503)
      // During a key-map outage this log line is the only place the usage exists — media_type
      // included, or reconciliation collapses audio/image/video together.
      expect(logEvent).toHaveBeenCalledWith(
        'meter_write_failed',
        expect.objectContaining({
          account: 'majr',
          product: 'majr',
          media_type: 'image',
          status: 'SUCCEEDED',
          jobs: 1,
          error: 'HTTP 503',
        })
      )
    })
  })
})
