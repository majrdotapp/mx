// What these protect.
//
// 1. The namespace check, and nothing else. This module must never decide FROM TIER whether to
//    sign — that decision belongs to placement (src/lib/mediaVisibility.ts). A URL that promises
//    protection the storage does not provide is the exact bug this design was rebuilt to remove.
// 2. Inertness. Nothing is stored under the protected prefix yet, so every real path today falls
//    through untouched. A regression there changes every media URL in the product at once, and
//    the first symptom would be broken images in the app, not a failing check.
// 3. The shape of what is returned. Both clients build `${MEDIA_BASE_URL}/${path}`, so the value
//    must stay RELATIVE and must name the same object it was given. An absolute URL here produces
//    `https://media.example.com/https://media.example.com/...` on iOS and web alike.
// 4. Determinism inside a window. A signature computed from `now` would differ on every request,
//    which silently costs a device-cache miss per image. That is invisible in a code review and
//    expensive in production, so it is asserted.

import { generateKeyPairSync } from 'crypto'

const mockError = jest.fn()
const mockCapture = jest.fn()

jest.mock('src/lib/logger', () => ({
  logger: {
    warn: jest.fn(),
    error: (...args: unknown[]) => mockError(...args),
    info: jest.fn(),
  },
}))
jest.mock('src/lib/sentry', () => ({
  captureException: (...args: unknown[]) => mockCapture(...args),
}))

import { signatureExpiry, signedMediaPath, signingConfigured } from './mediaUrl'

// A real key pair, so the signer runs for real rather than against a mock that would pass
// whatever we fed it. CloudFront wants RSA.
const { privateKey } = generateKeyPairSync('rsa', {
  modulusLength: 2048,
  privateKeyEncoding: { type: 'pkcs1', format: 'pem' },
  publicKeyEncoding: { type: 'spki', format: 'pem' },
})

const BASE = 'https://media.example.com'
const HOUR = 60 * 60 * 1000
const PAID = 'protected/abc-123/master.mp3'

const original = {
  base: process.env.MEDIA_BASE_URL,
  keyId: process.env.CLOUDFRONT_URL_SIGNING_KEY_ID,
  key: process.env.CLOUDFRONT_URL_SIGNING_PRIVATE_KEY,
}

const configure = () => {
  process.env.MEDIA_BASE_URL = BASE
  process.env.CLOUDFRONT_URL_SIGNING_KEY_ID = 'K123456789'
  process.env.CLOUDFRONT_URL_SIGNING_PRIVATE_KEY = privateKey
}

describe('mediaUrl', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    configure()
  })

  afterAll(() => {
    for (const [name, value] of [
      ['MEDIA_BASE_URL', original.base],
      ['CLOUDFRONT_URL_SIGNING_KEY_ID', original.keyId],
      ['CLOUDFRONT_URL_SIGNING_PRIVATE_KEY', original.key],
    ] as const) {
      if (value === undefined) delete process.env[name]
      else process.env[name] = value
    }
  })

  describe('signingConfigured', () => {
    it('needs all three variables', () => {
      expect(signingConfigured()).toBe(true)

      delete process.env.CLOUDFRONT_URL_SIGNING_KEY_ID
      expect(signingConfigured()).toBe(false)

      configure()
      delete process.env.MEDIA_BASE_URL
      // Without the base there is nothing to sign AGAINST — a signature over a guessed origin
      // would verify nowhere.
      expect(signingConfigured()).toBe(false)
    })
  })

  describe('signatureExpiry', () => {
    it('snaps to a 6-hour boundary and keeps at least one window of life', () => {
      const window = 6 * HOUR
      const justAfterBoundary = 4 * window + 1
      const justBeforeNext = 5 * window - 1

      // Both instants inside the same window produce the same expiry — that identity is what
      // makes the whole signed path deterministic.
      expect(signatureExpiry(justAfterBoundary).getTime()).toEqual(
        signatureExpiry(justBeforeNext).getTime()
      )

      // ...and the shortest life any URL gets is a full window, not a few seconds.
      expect(
        signatureExpiry(justBeforeNext).getTime() - justBeforeNext
      ).toBeGreaterThan(window)
      expect(
        signatureExpiry(justAfterBoundary).getTime() - justAfterBoundary
      ).toBeLessThanOrEqual(2 * window)
    })
  })

  describe('signedMediaPath', () => {
    // The inertness guarantee, and the whole reason this can ship before the migration: no stored
    // path carries the protected prefix today, so nothing is signed and nothing changes.
    it.each([
      ['a legacy unprefixed path', 'abc-123/photo.jpg'],
      ['an explicitly public path', 'public/abc-123/photo.jpg'],
      ['cover art', 'cover.jpg'],
      [
        'an HLS playlist, which is never placed protected',
        'public/abc/playlist.m3u8',
      ],
    ])('leaves %s untouched', (_label, path) => {
      expect(signedMediaPath(path)).toEqual(path)
    })

    it('signs a protected path, relative to the base the clients rebuild', () => {
      const signed = signedMediaPath(PAID)

      // Relative: the client joins it to MEDIA_BASE_URL. An absolute URL here breaks both apps.
      expect(signed.startsWith('http')).toBe(false)
      // ...and it names the SAME object it was given. The path part is untouched; all that is
      // added is a query string. Anything else would mean a URL and an object that disagree.
      expect(signed.startsWith(`${PAID}?`)).toBe(true)

      const url = new URL(`${BASE}/${signed}`)
      expect(url.pathname).toEqual('/protected/abc-123/master.mp3')
      expect(url.searchParams.get('Key-Pair-Id')).toEqual('K123456789')
      expect(url.searchParams.get('Signature')).toBeTruthy()
      expect(Number(url.searchParams.get('Expires'))).toEqual(
        Math.floor(signatureExpiry().getTime() / 1000)
      )
    })

    // The signer percent-encodes the path — %20 for a space, %C3%A9 for é, and %2B even for `+`.
    // The signature covers the ENCODED form, so that is what the client must request. Comparing
    // the result against the raw stored key (an earlier version did) turned every such key into a
    // 403 for the buyer who paid for it.
    it.each([
      ['a space', 'protected/abc/My Track.mp3'],
      ['a non-ASCII character', 'protected/abc/Café.mp3'],
      ['a plus', 'protected/abc/a+b.mp3'],
      ['an ampersand', 'protected/abc/a&b.mp3'],
    ])('signs a key containing %s, and stays joinable', (_label, path) => {
      const signed = signedMediaPath(path)

      expect(signed).toContain('Signature=')
      // The round trip is the whole contract: base + '/' + result must be the signed URL.
      const rebuilt = `${BASE}/${signed}`
      expect(new URL(rebuilt).searchParams.get('Signature')).toBeTruthy()
      // ...and it still names the same object once the encoding is undone.
      expect(decodeURIComponent(new URL(rebuilt).pathname)).toEqual(`/${path}`)
    })

    it('produces the identical string twice inside one window', () => {
      const now = 9 * 6 * HOUR + 1

      // Byte-identical, so Kingfisher's URL-keyed cache and every HTTP cache in between hit. This
      // is the whole reason the expiry is bucketed rather than `now + 6h`.
      expect(signedMediaPath(PAID, now)).toEqual(
        signedMediaPath(PAID, now + 5 * HOUR)
      )
    })

    it('produces a different string once the window rolls over', () => {
      const now = 9 * 6 * HOUR + 1

      expect(signedMediaPath(PAID, now + 7 * HOUR)).not.toEqual(
        signedMediaPath(PAID, now)
      )
    })

    it('accepts a private key whose newlines survived as backslash-n', () => {
      // How a PEM comes back out of `fly secrets` if it went in escaped.
      process.env.CLOUDFRONT_URL_SIGNING_PRIVATE_KEY = privateKey.replace(
        /\n/g,
        '\\n'
      )

      expect(signedMediaPath(PAID)).toContain('Signature=')
    })

    it('tolerates a trailing slash on the base', () => {
      process.env.MEDIA_BASE_URL = `${BASE}/`

      // A doubled slash would be a different resource than the one the client requests, and the
      // 403 that follows would be blamed on anything but a stray character in an env var.
      expect(signedMediaPath(PAID).startsWith(`${PAID}?`)).toBe(true)
    })

    // Both failure paths hand back the unsigned PROTECTED path, which the restricted behavior
    // answers with a 403 — a broken asset, never a leaked one. Loud either way: a paywall that
    // quietly stopped working is worse than one that visibly did.
    it('returns the unsigned path, loudly, when signing is unconfigured', () => {
      delete process.env.CLOUDFRONT_URL_SIGNING_KEY_ID

      expect(signedMediaPath(PAID)).toEqual(PAID)
      expect(mockError).toHaveBeenCalled()
    })

    it('returns the unsigned path when the signer throws', () => {
      process.env.CLOUDFRONT_URL_SIGNING_PRIVATE_KEY = 'not-a-pem'

      // Returns rather than throws: `path` is `String!`, so throwing would fail the whole query
      // and blank an entire feed over one asset.
      expect(signedMediaPath(PAID)).toEqual(PAID)
      expect(mockCapture).toHaveBeenCalled()
      expect(mockError).toHaveBeenCalled()
    })
  })
})
