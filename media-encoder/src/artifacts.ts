/**
 * Required-artifact validation (managed storage). A managed result is only
 * valid when EVERY artifact the persisted terminal manifest requires is actually present in the
 * listed inventory. Early lifecycle deletion can remove one object (a playlist, a segment, the
 * poster) while siblings remain — polling must not then return SUCCEEDED with a manifest pointing at
 * absent files. The persisted manifest is the authority; this runs after listing and BEFORE any URL
 * is minted, so an incomplete set is refused with no presigned URLs handed out.
 *
 * Deliberately self-contained (no FFmpeg comparator, no ffprobe): manifest-path presence for every
 * type, plus a tiny m3u8 parse to resolve each HLS variant's segment references.
 */

import type { Manifest } from './contract'
import { isNotFoundError } from './storage'

export type ArtifactValidation = { ok: true } | { ok: false; missing: string }

/**
 * Resolve the RELATIVE URIs in an HLS playlist (segment URIs in a media/variant playlist, variant
 * URIs in a master) to full object keys, relative to the playlist's own directory. Comment/tag lines
 * (`#…`) and blank lines are skipped; absolute URLs and root-absolute paths are ignored (our encoders
 * only ever emit sibling relative names). Exported for direct unit testing.
 */
export function resolveHlsUris(playlistText: string, playlistKey: string): string[] {
  const lastSlash = playlistKey.lastIndexOf('/')
  const dir = lastSlash >= 0 ? playlistKey.slice(0, lastSlash) : ''
  const uris: string[] = []
  for (const raw of playlistText.split('\n')) {
    const line = raw.trim()
    if (!line || line.startsWith('#')) continue
    if (line.startsWith('/') || /^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(line)) continue
    uris.push(dir ? `${dir}/${line}` : line)
  }
  return uris
}

/**
 * Validate that every artifact the manifest declares (and, for HLS, every segment each variant
 * playlist references) exists. `getText` reads a playlist's bytes (HLS only; never called for
 * image/audio). Presence is checked against `inventory` (the LIST); an HLS playlist is ALSO read, so
 * a playlist that was listed but has since vanished (NoSuchKey between LIST and GET) is reported as
 * missing rather than bubbling a storage 500. A non-not-found read
 * error (permission/network) is re-thrown for the caller to classify as a real storage failure.
 */
export async function validateManagedArtifacts(
  manifest: Manifest,
  inventory: ReadonlySet<string>,
  getText: (key: string) => Promise<string>
): Promise<ArtifactValidation> {
  const miss = (path: string): ArtifactValidation => ({ ok: false, missing: path })

  if (manifest.type === 'image' || manifest.type === 'audio') {
    return inventory.has(manifest.primary.path) ? { ok: true } : miss(manifest.primary.path)
  }

  // video / HLS: master (= primaryPlayback), poster if declared, and every variant must be present…
  if (!inventory.has(manifest.primary.path)) return miss(manifest.primary.path)
  if (manifest.poster && !inventory.has(manifest.poster.path)) return miss(manifest.poster.path)
  for (const r of manifest.renditions) {
    if (!inventory.has(r.path)) return miss(r.path)
  }

  // Read the master to detect a vanish-before-GET (its content is unused — manifest.renditions is the
  // authority for variants). A NoSuchKey ⇒ the master was deleted after listing ⇒ incomplete.
  const master = await readPlaylistOrMissing(getText, manifest.primary.path)
  if (master.missing) return miss(manifest.primary.path)

  // …and every segment each variant playlist references must be present (reading each variant, so a
  // vanished variant is `incomplete`, not a 500).
  for (const r of manifest.renditions) {
    const variant = await readPlaylistOrMissing(getText, r.path)
    if (variant.missing) return miss(r.path)
    for (const segment of resolveHlsUris(variant.text, r.path)) {
      if (!inventory.has(segment)) return miss(segment)
    }
  }
  return { ok: true }
}

/** Read a playlist's text, mapping a not-found (vanished between LIST and GET) to `{missing:true}`.
 *  A permission/network error is re-thrown so the caller treats it as a real storage failure. */
async function readPlaylistOrMissing(
  getText: (key: string) => Promise<string>,
  key: string
): Promise<{ missing: true } | { missing: false; text: string }> {
  try {
    return { missing: false, text: await getText(key) }
  } catch (err) {
    if (isNotFoundError(err)) return { missing: true }
    throw err
  }
}
