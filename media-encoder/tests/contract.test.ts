import { describe, it, expect } from 'vitest'

import { EncodeRequestSchema, UploadRequestSchema } from '../src/contract'

const base = {
  jobId: 'abc-123',
  caller: 'majr',
  contentType: 'video/mp4',
  source: { bucket: 'uploads', key: 'abc-123.mp4' },
  destination: { bucket: 'public', prefix: 'abc-123' },
  callback: { url: 'https://api.example.com/encodingCallback' },
}

describe('EncodeRequestSchema', () => {
  it('accepts a minimal valid request', () => {
    const parsed = EncodeRequestSchema.safeParse(base)
    expect(parsed.success).toBe(true)
  })

  it('applies output defaults when an output block is partially given', () => {
    const parsed = EncodeRequestSchema.parse({
      ...base,
      outputs: { video: {}, audio: {}, image: {} },
    })
    expect(parsed.outputs?.video).toMatchObject({ format: 'hls', poster: true })
    expect(parsed.outputs?.audio).toMatchObject({ format: 'm4a', bitrate: '192k' })
    expect(parsed.outputs?.image).toMatchObject({ format: 'webp', maxWidth: 1080 })
  })

  it('rejects an unknown top-level field (strict contract)', () => {
    const parsed = EncodeRequestSchema.safeParse({ ...base, surprise: true })
    expect(parsed.success).toBe(false)
  })

  it('accepts an omitted callback (polling-first)', () => {
    const { callback, ...noCallback } = base
    expect(EncodeRequestSchema.safeParse(noCallback).success).toBe(true)
  })

  it('still rejects a callback object without a url (malformed, not omitted)', () => {
    // Optionality is on the whole `callback`, not on its `url`: sending {} is a malformed
    // callback, distinct from omitting it, and must still 422.
    expect(EncodeRequestSchema.safeParse({ ...base, callback: {} }).success).toBe(false)
  })

  it('accepts an omitted destination (managed default assigned at the edge)', () => {
    const { destination, ...noDest } = base
    expect(EncodeRequestSchema.safeParse(noDest).success).toBe(true)
  })

  it('accepts an omitted caller (defaults to the credential product)', () => {
    const { caller, ...noCaller } = base
    expect(EncodeRequestSchema.safeParse(noCaller).success).toBe(true)
  })

  it('accepts the minimal managed-storage body: only jobId + contentType + source', () => {
    const minimal = {
      jobId: base.jobId,
      contentType: base.contentType,
      source: base.source,
    }
    expect(EncodeRequestSchema.safeParse(minimal).success).toBe(true)
  })

  it('rejects a non-url callback', () => {
    const parsed = EncodeRequestSchema.safeParse({
      ...base,
      callback: { url: 'not-a-url' },
    })
    expect(parsed.success).toBe(false)
  })

  it('rejects an unknown rendition label', () => {
    const parsed = EncodeRequestSchema.safeParse({
      ...base,
      outputs: { video: { renditions: ['4k'] } },
    })
    expect(parsed.success).toBe(false)
  })

  it('rejects a jobId with path traversal or separators', () => {
    for (const jobId of ['..', '../etc', 'a/b', 'a\\b', '.', 'a b']) {
      expect(EncodeRequestSchema.safeParse({ ...base, jobId }).success).toBe(false)
    }
  })

  it('accepts a caller longer than any schema cap (the identity store is the gate)', () => {
    // The key-map service accepts any non-empty product name; a length cap here would make a
    // long-named product's ONLY truthful request a 422. Empty stays out.
    const caller = 'p'.repeat(300)
    expect(EncodeRequestSchema.safeParse({ ...base, caller }).success).toBe(true)
    expect(EncodeRequestSchema.safeParse({ ...base, caller: '' }).success).toBe(false)
  })

  it('rejects a non-http(s) callback url', () => {
    for (const url of ['ftp://x/y', 'data:text/plain,hi', 'mailto:a@b.c']) {
      expect(
        EncodeRequestSchema.safeParse({ ...base, callback: { url } }).success
      ).toBe(false)
    }
  })

  it('validates the audio bitrate syntax', () => {
    expect(
      EncodeRequestSchema.safeParse({
        ...base,
        outputs: { audio: { bitrate: '128k' } },
      }).success
    ).toBe(true)
    for (const bitrate of ['128 -f bad', 'abc', '']) {
      expect(
        EncodeRequestSchema.safeParse({
          ...base,
          outputs: { audio: { bitrate } },
        }).success
      ).toBe(false)
    }
  })

  it('rejects a destination prefix with traversal or absolute path', () => {
    for (const prefix of ['../x', 'a/../b', '/abs']) {
      expect(
        EncodeRequestSchema.safeParse({
          ...base,
          destination: { bucket: 'public', prefix },
        }).success
      ).toBe(false)
    }
  })
})

describe('UploadRequestSchema', () => {
  it('accepts an empty body (no fields required)', () => {
    expect(UploadRequestSchema.safeParse({}).success).toBe(true)
  })

  it('accepts an optional contentType', () => {
    expect(UploadRequestSchema.safeParse({ contentType: 'image/jpeg' }).success).toBe(true)
  })

  it('rejects an empty contentType and unknown fields (strict)', () => {
    expect(UploadRequestSchema.safeParse({ contentType: '' }).success).toBe(false)
    expect(UploadRequestSchema.safeParse({ surprise: true }).success).toBe(false)
  })
})
