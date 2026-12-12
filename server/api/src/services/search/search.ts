import Fuse from 'fuse.js'
import type { QueryResolvers } from 'types/graphql'

export { importSong } from '../songs/import-song'
export { publishSong } from '../songs/publish-song'
import { db } from 'src/lib/db'
import { logger } from 'src/lib/logger'
import Sentry from 'src/lib/sentry'

// The search field is @skipAuth, so every request used to pay for a full
// released-songs table scan plus a fresh Fuse index build on the event loop.
// Instead, build the index once and reuse it for INDEX_TTL_MS. Newly released
// songs appear in search within a minute, which is invisible to customers,
// and the cached index is tiny (id/title/artist per song).
const INDEX_TTL_MS = 60_000

// After a failed rebuild, wait this long before trying the database again
// so a slow/down database is not hammered by every search request while we
// serve the stale index.
const REBUILD_BACKOFF_MS = 5_000

// Server-side cap on result count. The iOS client asks for 5; nothing
// legitimate needs more than a couple dozen.
const MAX_RESULTS = 25

const FUSE_OPTIONS = {
  keys: [
    {
      name: 'title',
      weight: 0.7,
    },
    {
      name: 'artist.name',
      weight: 0.7,
    },
  ],
  minMatchCharLength: 1,
  includeScore: true,
  threshold: 0.1,
}

type SearchSong = {
  id: string
  title: string
  artist: { id: string; name: string }
}

let cachedFuse: Fuse<SearchSong> | null = null
let cacheBuiltAt = 0
let inFlightBuild: Promise<Fuse<SearchSong>> | null = null
let nextRebuildAllowedAt = 0
let now: () => number = () => Date.now()

async function buildIndex(): Promise<Fuse<SearchSong>> {
  const songs = await db.song.findMany({
    select: {
      id: true,
      title: true,
      artist: {
        select: {
          id: true,
          name: true,
        },
      },
    },
    where: {
      releasedAt: {
        not: null,
      },
      // Deletion is a soft delete, so a deleted song (or every song under a
      // deleted artist) would otherwise sit in the index until someone noticed
      // — public results linking to a route that returns nothing.
      deletedAt: null,
      artist: {
        deletedAt: null,
      },
    },
  })
  return new Fuse(songs, FUSE_OPTIONS)
}

async function getIndex(): Promise<Fuse<SearchSong>> {
  const fresh = cachedFuse !== null && now() - cacheBuiltAt < INDEX_TTL_MS
  // Backoff only applies while we hold a stale index to serve; with no index
  // at all a rebuild is the only way to answer, so always attempt one.
  const inBackoff = cachedFuse !== null && now() < nextRebuildAllowedAt

  // Share one rebuild between concurrent expired requests.
  let build = inFlightBuild
  if (!fresh && !build && !inBackoff) {
    build = buildIndex()
      .then((fuse) => {
        cachedFuse = fuse
        cacheBuiltAt = now()
        nextRebuildAllowedAt = 0
        return fuse
      })
      .catch((error) => {
        nextRebuildAllowedAt = now() + REBUILD_BACKOFF_MS
        throw error
      })
      .finally(() => {
        inFlightBuild = null
      })
    inFlightBuild = build
    // When a stale index is served below, nothing awaits this rebuild and
    // requests keep succeeding from the stale cache, so the GraphQL error
    // handler never sees the failure. Report it here — customers are being
    // served an index that silently stopped refreshing — and swallow the
    // rejection so it never becomes an unhandled rejection. On cold start
    // (no cache yet) the caller awaits the build, the GraphQL handler
    // reports the error, and reporting here too would double-count it —
    // so this catch only swallows in that case.
    const servingStale = cachedFuse !== null
    build.catch((error) => {
      if (servingStale) {
        logger.error({ module: 'search', error }, 'search index rebuild failed')
        Sentry.captureException(error)
      }
    })
  }

  // Stale-while-revalidate: once any index exists, never make a customer
  // wait on a rebuild (or on a slow/failed database) — serve what we have
  // and let the in-flight rebuild refresh the cache in the background.
  if (cachedFuse) {
    return cachedFuse
  }
  if (build) {
    return build
  }
  // Unreachable: with no cached index there is no backoff, so a build is
  // always started or already in flight.
  throw new Error('search index unavailable')
}

// Test seam: drop the cached index (and optionally inject a clock) so tests
// can exercise rebuild behavior. The jest environment blocks Date.now spies.
export function _resetSearchIndexCache(clock?: () => number) {
  cachedFuse = null
  cacheBuiltAt = 0
  inFlightBuild = null
  nextRebuildAllowedAt = 0
  now = clock ?? (() => Date.now())
}

export const search: QueryResolvers['search'] = async ({ query, n }) => {
  const fuse = await getIndex()
  const limit = Math.max(0, Math.min(n ?? MAX_RESULTS, MAX_RESULTS))
  const results = fuse
    .search(query, { limit: MAX_RESULTS })
    .slice(0, limit)
    .map((r, index) => ({
      rank: index + 1,
      label: `${r.item.title} by ${r.item.artist.name}`,
      songId: r.item.id,
      songTitle: r.item.title,
      artistId: r.item.artist.id,
      artistName: r.item.artist.name,
    }))

  return results
}

export const SearchResults = {}
