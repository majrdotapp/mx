/**
 * The access class of a media object, and the storage namespace that enforces it.
 *
 * This is the ONE place that maps product state onto storage placement. Everything downstream —
 * where the encoder writes, what the tier-change mover copies, whether a URL gets signed — reads
 * from here rather than re-deriving "is this paid?" on its own. A second copy of that rule is how,
 * six months from now, a new tier or promotional state ends up stored on the wrong side of the
 * boundary while every individual check still looks correct.
 *
 * WHY PLACEMENT IS THE BOUNDARY AT ALL. CloudFront enforces signatures per cache behavior, not per
 * object, and the two namespaces below are served by different behaviors. The tempting shortcut —
 * one behavior open, one restricted, and an edge function rewriting `protected/<key>` to `<key>` so
 * both read the same object — does not work and cannot be made to. If an unauthenticated behavior
 * can turn ANY url into a given object, that object is public; the rewrite just gives the same
 * bytes a second, unprotected name, and anyone holding a signed URL strips the prefix and the
 * query string. So the namespaces are disjoint IN STORAGE. `protected/foo` names an object that
 * exists only there, and the open behavior cannot reach it because there is nothing at the bare
 * key to reach.
 *
 * The database `path` column therefore holds the real storage path, prefix included. That is what
 * makes `visibilityOf(path)` a property of the object rather than a naming convention, and it is
 * why moving between classes is a copy-and-repoint and never a URL change.
 *
 * AND THE ORIGIN MUST BE PRIVATE. Disjoint namespaces only stop the open CACHE BEHAVIOR reaching a
 * protected object; they say nothing about the bucket's own endpoint. While the origin is publicly
 * readable, a buyer lifts the key out of a signed URL and fetches it straight from S3, unsigned,
 * forever — the same aliasing failure one layer down. Both conditions are required and neither is
 * sufficient. docs/paid-media-url-signing.md step 2.
 */

import type { OfferTier } from '@prisma/client'

export type MediaVisibility = 'PUBLIC' | 'PROTECTED'

/** Open cache behavior, no signature. Cover art, free media, and all HLS. */
export const PUBLIC_PREFIX = 'public/'

/** Restricted cache behavior, trusted key group. Paid post and track images and audio. */
export const PROTECTED_PREFIX = 'protected/'

/**
 * HLS video is a playlist plus segment files, and the player fetches the segments itself. A
 * signature on the playlist URL does not reach those requests, so a protected video would 403
 * halfway through and simply not play. Video therefore stays PUBLIC whatever its tier, until
 * signed cookies land — a deliberate hole, not an oversight.
 */
const isHls = (key: string): boolean => key.toLowerCase().endsWith('.m3u8')

/**
 * The product rule, stated once: anything that is not FREE is paid content.
 *
 * `PROMOTIONAL` counts as paid here, matching `requiresEntitlement` on Post and Track and the
 * filters in docs/paywall-and-entitlements.md §3. Media with no owning post or track — cover art
 * on a song, artist or track — has no tier and is storefront by definition.
 */
export const visibilityFor = ({
  tier,
  key,
}: {
  tier: OfferTier | null | undefined
  key: string
}): MediaVisibility => {
  if (tier == null || tier === 'FREE') return 'PUBLIC'
  if (isHls(key)) return 'PUBLIC'
  return 'PROTECTED'
}

/** Where an object of this class lives. */
export const prefixFor = (visibility: MediaVisibility): string =>
  visibility === 'PROTECTED' ? PROTECTED_PREFIX : PUBLIC_PREFIX

/**
 * What a stored path already IS, which is the only question anything at read time should ask.
 *
 * Legacy paths carry no prefix at all — everything written before the namespace migration sits at a
 * bare key served by the open behavior — and they read as PUBLIC, which is exactly what they are.
 * That is what lets the signing code ship ahead of the migration as a genuine no-op.
 */
export const visibilityOf = (path: string): MediaVisibility =>
  path?.startsWith(PROTECTED_PREFIX) ? 'PROTECTED' : 'PUBLIC'

/** The key inside its namespace: the stable identity an object keeps across a move. */
export const keyOf = (path: string): string => {
  for (const prefix of [PROTECTED_PREFIX, PUBLIC_PREFIX]) {
    if (path?.startsWith(prefix)) return path.slice(prefix.length)
  }
  return path
}

/**
 * The path an object of this class should live at. Applied at write time and by the mover; never
 * used to reinterpret a path that already exists, since that would be the aliasing mistake in a
 * different costume.
 */
export const pathFor = (key: string, visibility: MediaVisibility): string =>
  `${prefixFor(visibility)}${keyOf(key)}`
