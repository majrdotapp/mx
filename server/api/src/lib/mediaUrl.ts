/**
 * One place that decides what a media `path` field hands back to a client.
 *
 * THE PROBLEM. Encoded media is served from `MEDIA_BASE_URL` with no signature. The API returns a
 * bare storage path (`Image.path`, `Video.path`, `Audio.path`) and the clients join it to that
 * base — iOS `URL+mediaPath.swift`, web `web/src/lib/env.ts`. So the only thing between a paid
 * track and the open internet is the resolver declining to NAME it: docs/paywall-and-entitlements.md
 * §3 filters the read lanes by entitlement, and that filter is the whole paywall. Keys are
 * UUID-prefixed so nobody can enumerate them, but a buyer who has the URL can hand it to anyone,
 * forever, and no entitlement check ever runs again.
 *
 * WHAT THIS DOES. Appends a CloudFront signature to any path that is STORED under the protected
 * prefix, so the URL carries its own expiry and a shared link dies on its own.
 *
 * IT NEVER MOVES A PATH BETWEEN NAMESPACES, AND THAT IS THE WHOLE DESIGN. An earlier version of
 * this module synthesised the prefix: it took a public key and handed back `protected/<key>`,
 * expecting a CloudFront function to strip it again at the edge. That cannot work, and the reason
 * generalises. If an unauthenticated cache behavior can turn ANY url into a given object, that
 * object is public — so a rewrite from `protected/<key>` to `<key>` just creates a second,
 * unprotected name for the same bytes, and anyone holding a signed URL strips the prefix and the
 * query string and fetches it anyway. Protection is a property of WHERE THE OBJECT LIVES, never of
 * the URL used to ask for it.
 *
 * So the two namespaces are disjoint in storage (src/lib/mediaVisibility.ts owns the mapping), and
 * this module only ever reports which one a path is already in. `protected/<key>` names a real object that exists only there; the open cache
 * behavior cannot resolve it, because there is nothing at the bare key to resolve. Getting an
 * object from one namespace to the other is a copy-and-repoint, which is the mover job's business
 * and not a URL's. See docs/paid-media-url-signing.md.
 *
 * WHAT IT RETURNS. A RELATIVE path with a query string, never an absolute URL. Both clients build
 * `${MEDIA_BASE_URL}/${path}`, so returning an absolute URL would produce
 * `https://media.example.com/https://media.example.com/...` and break every image and player. Signing
 * against the same base means the URL they reconstruct is byte-for-byte the URL the signature
 * covers, and no client change is needed to ship this.
 *
 * THE EXPIRY IS BUCKETED, DELIBERATELY. A signature computed from `now` differs on every request,
 * so every request would be a fresh URL — and Kingfisher keys its image cache on the URL, as does
 * any HTTP cache between the app and the edge. Paid images would re-download on every feed
 * refresh. Rounding the expiry up to a fixed 6-hour boundary makes the signed path deterministic
 * for a given key and window, so those caches hit: at most four distinct URLs per object per day.
 * (CloudFront's own cache is not the reason — it excludes the signature parameters from its cache
 * key.) The cost is that a URL lives 6–12 hours rather than exactly 6. Against a threat of
 * indefinite resharing that is the right trade; against a threat of "leaked in the next hour" it
 * is not, and nothing here is a substitute for the entitlement filter that decides whether the
 * path is returned at all.
 *
 * INERT UNTIL THE DATA MOVES. Nothing is stored under the protected prefix today, so every path
 * falls through untouched and this module changes nothing. The data is the activation gate, which
 * is a stronger one than an env flag: there is no configuration mistake that turns signing on for
 * objects that are still public.
 */

import * as CloudfrontSigner from '@aws-sdk/cloudfront-signer'

import { logger } from 'src/lib/logger'
import { visibilityOf } from 'src/lib/mediaVisibility'
import { captureException } from 'src/lib/sentry'

/** How long a signed path stays valid, and the boundary its expiry snaps to. */
const SIGNATURE_WINDOW_MS = 6 * 60 * 60 * 1000

/**
 * The client-facing origin, as the clients themselves compute it. Trailing slash stripped so the
 * URL we sign and the URL a client rebuilds by joining with '/' are the same string — a mismatch
 * of one character produces a signature over a different resource and a 403 nobody can explain.
 */
const mediaBaseUrl = (): string | null => {
  const base = process.env.MEDIA_BASE_URL?.trim()
  if (!base) return null
  return base.replace(/\/+$/, '')
}

/** All three are needed to produce a signature at all. */
export const signingConfigured = (): boolean =>
  Boolean(
    process.env.CLOUDFRONT_URL_SIGNING_KEY_ID?.length &&
      process.env.CLOUDFRONT_URL_SIGNING_PRIVATE_KEY?.length &&
      mediaBaseUrl()
  )

/**
 * The expiry every signature in the current window shares. Rounding UP to the next boundary (and
 * adding one more window) is what makes the result deterministic: two requests a minute apart get
 * the identical string, so the device cache hits.
 */
export const signatureExpiry = (now: number = Date.now()): Date =>
  new Date((Math.floor(now / SIGNATURE_WINDOW_MS) + 2) * SIGNATURE_WINDOW_MS)

/**
 * Turn a stored media path into what the client receives.
 *
 * Paths outside the protected namespace are returned untouched: cover art, free media and HLS are
 * served from the open behavior and need no signature.
 *
 * FAILS CLOSED, and it costs nothing to do so. If signing is unconfigured or the signer throws,
 * this returns the unsigned protected path — which the restricted behavior answers with a 403. A
 * broken asset, not a leaked one. That is the right way round now that the object is genuinely
 * private, and it is also why the runbook sets the keys BEFORE moving any data.
 *
 * It still returns rather than throws: `path` is a non-null `String!`, so throwing would fail the
 * whole GraphQL query and blank an entire feed over one asset.
 */
export const signedMediaPath = (
  path: string,
  now: number = Date.now()
): string => {
  // The ONLY question asked here: what namespace is this object already in? Never "is its post
  // paid" — that decides placement (src/lib/mediaVisibility.ts), and re-deriving it at read time
  // is how a URL ends up promising protection the storage does not provide.
  if (visibilityOf(path) !== 'PROTECTED') return path

  const base = mediaBaseUrl()

  if (!signingConfigured()) {
    logger.error(
      { module: 'mediaUrl' },
      'protected media path with no signing config; serving it unsigned'
    )
    return path
  }

  try {
    const signed = CloudfrontSigner.getSignedUrl({
      keyPairId: process.env.CLOUDFRONT_URL_SIGNING_KEY_ID,
      // Fly secrets round-trip newlines as the two characters \ and n; a PEM with literal
      // backslash-n parses as garbage.
      privateKey: process.env.CLOUDFRONT_URL_SIGNING_PRIVATE_KEY.replace(
        /\\n/gm,
        '\n'
      ),
      url: `${base}/${path}`,
      dateLessThan: signatureExpiry(now).toISOString(),
    })

    // Hand back only what the client did not already have: the signed URL minus the base it will
    // re-add. Joining the two reproduces `signed` exactly, which is the URL the signature covers.
    //
    // The path part may come back PERCENT-ENCODED — the signer encodes a space as %20, é as
    // %C3%A9, and even `+` as %2B — so this is not always the stored key character for character.
    // That is correct and must be preserved: the signature covers the encoded form, so the client
    // has to request the encoded form. An earlier version compared the result against the raw
    // stored path and threw when they differed, which turned every key containing a space or a
    // non-ASCII character into a 403 for the buyer who paid for it.
    //
    // What is still checked is the part that matters for the join: the result sits under the base.
    // The signer cannot name a different object — it is a pure function of the URL passed in — so
    // there is nothing further to verify here.
    if (!signed.startsWith(`${base}/`)) {
      throw new Error('signed url is not under MEDIA_BASE_URL')
    }

    return signed.slice(base.length + 1)
  } catch (error) {
    captureException(error)
    logger.error(
      { module: 'mediaUrl' },
      'failed to sign a protected media path; serving it unsigned'
    )
    return path
  }
}
