/**
 * Content guards that close the local-file-read (LFI) half of the ffmpeg input-hardening.
 *
 * The protocol whitelist (ffmpeg.ts) blocks network protocols, but `file:` must stay allowed
 * to open the input we downloaded — so a source that is really an HLS/ffconcat/DASH manifest
 * could still make ffmpeg's playlist demuxer open `file:///etc/passwd` and fold its bytes
 * into a rendition the caller reads back. Every media source we legitimately accept is a
 * BINARY container; these text/XML manifest formats never are. So:
 *   - `assertNotFfmpegPlaylist` sniffs the leading bytes and rejects the manifest formats
 *     BEFORE ffprobe/ffmpeg ever opens the file.
 *   - `assertSafeContainer` re-checks the demuxer ffprobe actually selected, as defense in
 *     depth against a manifest that slips past the byte sniff.
 */

import { open } from 'node:fs/promises'

const TEXT_MARKERS: { marker: Buffer; kind: string }[] = [
  { marker: Buffer.from('#EXTM3U'), kind: 'HLS playlist' },
  { marker: Buffer.from('#EXT-X-'), kind: 'HLS playlist' },
  { marker: Buffer.from('ffconcat'), kind: 'ffconcat script' },
]

const WHITESPACE = new Set([0x20, 0x09, 0x0a, 0x0d]) // space, tab, LF, CR

// Sniff window. Larger than any legitimate leading run so a manifest can't push its marker
// past it with whitespace padding; if the whole window is whitespace we fail closed.
const SNIFF_BYTES = 512

/**
 * Reject a source file whose leading bytes look like an ffmpeg playlist/manifest/script
 * rather than a real media container. A binary media container never starts with (a BOM
 * plus) only whitespace, so a fully-whitespace window is itself a rejection — otherwise a
 * DASH/XML manifest padded with leading whitespace could slip past this sniff and reach the
 * ffprobe/demuxer (which can still resolve `file:` refs) before assertSafeContainer runs.
 */
export async function assertNotFfmpegPlaylist(filePath: string): Promise<void> {
  const fh = await open(filePath, 'r')
  try {
    const buf = Buffer.alloc(SNIFF_BYTES)
    const { bytesRead } = await fh.read(buf, 0, SNIFF_BYTES, 0)
    const head = buf.subarray(0, bytesRead)

    // Skip a UTF-8 BOM, then all leading ASCII whitespace within the sniff window.
    let i = 0
    if (head.length >= 3 && head[0] === 0xef && head[1] === 0xbb && head[2] === 0xbf) i = 3
    while (i < head.length && WHITESPACE.has(head[i])) i++

    if (i >= head.length) {
      // Empty, or nothing but whitespace across the whole window — not a media container.
      throw new Error('rejected source: header is empty or only whitespace, not a media file')
    }

    const start = head.subarray(i)

    // Any XML/markup manifest (a DASH .mpd — with or without an <?xml?> prolog, an XML
    // comment, or a DOCTYPE before the <MPD> root) begins with '<'. No binary media container
    // we accept does, so reject on the leading '<' rather than matching specific roots, which
    // a prolog/comment can hide past a fixed-width check (the dash demuxer would otherwise
    // resolve file: segment URIs during ffprobe, before assertSafeContainer runs).
    if (start[0] === 0x3c /* '<' */) {
      throw new Error('rejected source: looks like an XML/markup manifest, not a media file')
    }
    for (const { marker, kind } of TEXT_MARKERS) {
      if (start.subarray(0, marker.length).equals(marker)) {
        throw new Error(`rejected source: looks like an ffmpeg ${kind}, not a media file`)
      }
    }
  } finally {
    await fh.close()
  }
}

// Demuxers that can reference external files/URLs. A legitimate video/audio source never
// probes as one of these; a manifest masquerading as media would.
const UNSAFE_CONTAINERS = new Set(['hls', 'applehttp', 'dash', 'concat', 'sdp'])

/**
 * Reject if the container ffprobe detected is one that can pull in external files/URLs.
 * `formatName` is ffprobe's `format.format_name` (a comma-separated list).
 */
export function assertSafeContainer(formatName: string | undefined): void {
  if (!formatName) return
  for (const name of formatName.split(',')) {
    if (UNSAFE_CONTAINERS.has(name.trim().toLowerCase())) {
      throw new Error(
        `rejected source: container "${name.trim()}" can reference external files`
      )
    }
  }
}

/**
 * The longest finite duration across ALL probed streams and the container. ffmpeg encodes
 * until the LONGEST selected stream ends (the HLS/audio commands don't pass `-shortest`, and
 * auto stream-selection may pick a non-first audio stream), so the cap must be checked against
 * the max — a short video/first-audio stream must not let a long companion stream bypass it.
 * Returns NaN when nothing reports a finite duration (caller fails closed).
 */
export function maxProbedDurationSec(probeData: {
  streams?: ReadonlyArray<{ duration?: string | number }>
  format?: { duration?: string | number }
}): number {
  const candidates: number[] = []
  for (const stream of probeData.streams ?? []) {
    const d = Number(stream.duration)
    if (Number.isFinite(d)) candidates.push(d)
  }
  const formatDuration = Number(probeData.format?.duration)
  if (Number.isFinite(formatDuration)) candidates.push(formatDuration)
  return candidates.length ? Math.max(...candidates) : NaN
}

/**
 * Reject audio/video whose probed duration exceeds the limit — a multi-hour or looped source
 * would otherwise run ffmpeg for a very long time and flood the destination with segments.
 * Rejected outright (not truncated with -t) so in-limit media keeps byte-for-byte fidelity.
 *
 * Fails closed on an unknown/non-finite/zero duration: ffprobe reporting no duration (or "N/A")
 * must not slip past the cap and tie up a worker until the much-longer ffmpeg timeout.
 */
export function assertDurationWithinLimit(durationSec: number, maxSec: number): void {
  if (!Number.isFinite(durationSec) || durationSec <= 0) {
    throw new Error('source duration is unknown or zero; refusing to encode')
  }
  if (durationSec > maxSec) {
    throw new Error(`source duration ${Math.round(durationSec)}s exceeds ${maxSec}s limit`)
  }
}
