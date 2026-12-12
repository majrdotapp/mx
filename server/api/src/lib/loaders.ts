import DataLoader from 'dataloader'

import { context } from '@redwoodjs/graphql-server'

import { db } from 'src/lib/db'

// Per-request batching and caching for the resolver fan-out. One app-open
// artistsV2 query used to issue ~1,300 sequential Prisma queries — a cover
// image, cover video and follow check per artist, plus posts, tracks and lyric
// commentary per song. Loaders collect the ids requested while a GraphQL
// response resolves and fetch each collection with a single findMany.
//
// Loaders MUST be created per request, never module-scoped: they cache, and
// what they cache (follows, entitlement-filtered posts) belongs to the current
// user. They are created in the per-request GraphQL context
// (api/src/functions/graphql.ts) and lazily by `loaders()` for code paths that
// don't go through it (tests, scripts).

const groupBy = <T>(rows: T[], key: (row: T) => string) => {
  const groups = new Map<string, T[]>()
  for (const row of rows) {
    const k = key(row)
    const group = groups.get(k)
    if (group) {
      group.push(row)
    } else {
      groups.set(k, [row])
    }
  }
  return groups
}

export const createLoaders = () => {
  // The current user's non-deleted follows, fetched at most once per request.
  // Replaces the per-artist and per-song fanProfile query behind `isFollowing`.
  let follows: Promise<{
    artistIds: Set<string>
    songIds: Set<string>
  }> | null = null

  const followsForCurrentUser = () => {
    follows ??= (async () => {
      const userId = context.currentUser?.id

      if (!userId) {
        return { artistIds: new Set<string>(), songIds: new Set<string>() }
      }

      const fanProfile = await db.fanProfile.findUnique({
        where: { userId },
        select: {
          artistsFollowing: {
            where: { deletedAt: null },
            select: { artistId: true },
          },
          songsFollowing: {
            where: { deletedAt: null },
            select: { songId: true },
          },
        },
      })

      return {
        artistIds: new Set(
          fanProfile?.artistsFollowing?.map((f) => f.artistId) ?? []
        ),
        songIds: new Set(
          fanProfile?.songsFollowing?.map((f) => f.songId) ?? []
        ),
      }
    })()

    return follows
  }

  return {
    isFollowingArtist: async (artistId: string) =>
      (await followsForCurrentUser()).artistIds.has(artistId),

    isFollowingSong: async (songId: string) =>
      (await followsForCurrentUser()).songIds.has(songId),

    // Same semantics as images.image({ id }): non-deleted image by id.
    image: new DataLoader(async (ids: readonly string[]) => {
      const images = await db.image.findMany({
        where: { id: { in: [...ids] }, deletedAt: null },
      })
      const byId = new Map(images.map((i) => [i.id, i]))
      return ids.map((id) => byId.get(id) ?? null)
    }),

    // Same semantics as videos.video({ id }): non-deleted video by id.
    video: new DataLoader(async (ids: readonly string[]) => {
      const videos = await db.video.findMany({
        where: { id: { in: [...ids] }, deletedAt: null },
      })
      const byId = new Map(videos.map((v) => [v.id, v]))
      return ids.map((id) => byId.get(id) ?? null)
    }),

    // Same semantics as the old Post.song findUnique: the song by id, deleted
    // or not (the post's own filters decide whether it is shown).
    song: new DataLoader(async (ids: readonly string[]) => {
      const songs = await db.song.findMany({ where: { id: { in: [...ids] } } })
      const byId = new Map(songs.map((s) => [s.id, s]))
      return ids.map((id) => byId.get(id) ?? null)
    }),

    // Same semantics as artists.artist({ id }): non-deleted artist by id.
    artist: new DataLoader(async (ids: readonly string[]) => {
      const artists = await db.artist.findMany({
        where: { id: { in: [...ids] }, deletedAt: null },
      })
      const byId = new Map(artists.map((a) => [a.id, a]))
      return ids.map((id) => byId.get(id) ?? null)
    }),

    // Same semantics as posts._posts: READY, non-deleted posts with their
    // non-deleted media, newest first. The loader cache also means `posts` and
    // `premiumPosts` on the same song share ONE fetch per request instead of
    // running the identical query twice.
    postsBySong: new DataLoader(async (songIds: readonly string[]) => {
      const posts = await db.post.findMany({
        where: {
          songId: { in: [...songIds] },
          status: 'READY',
          deletedAt: null,
        },
        include: {
          images: {
            where: {
              deletedAt: null,
            },
            orderBy: {
              createdAt: 'desc',
            },
          },
          videos: {
            where: {
              deletedAt: null,
            },
            orderBy: {
              createdAt: 'desc',
            },
          },
        },
        // Newest first, with `id` as a tiebreaker so equal takenAt values sort
        // the same way on every request — without it Postgres order for ties
        // is unspecified, and the new `limit` argument on Song.posts would
        // return a different first-N from one request to the next.
        orderBy: [
          {
            takenAt: {
              sort: 'desc',
              nulls: 'last',
            },
          },
          { id: 'asc' },
        ],
      })
      const bySong = groupBy(posts, (p) => p.songId)
      return songIds.map((id) => bySong.get(id) ?? [])
    }),

    // Same semantics as tracks._tracks: READY tracks with audio in sort order.
    // Shared by `tracks` and `premiumTracks` the same way as postsBySong.
    //
    // `deletedAt: null` is load-bearing, and its absence was a real bug: this
    // is the only read path to a song's tracks, so without it deleteTrack hid
    // nothing — the track stayed listed and stayed playable for every viewer,
    // and deleteSong/deleteArtist left whole catalogues audible. postsBySong
    // twelve lines up has always had it; this loader was written from the same
    // shape and lost the line.
    tracksBySong: new DataLoader(async (songIds: readonly string[]) => {
      const tracks = await db.track.findMany({
        where: {
          songId: { in: [...songIds] },
          status: 'READY',
          deletedAt: null,
        },
        include: {
          audio: true,
        },
        // sortOrder is nullable, so most tracks tie — break ties by createdAt
        // then id so the order (and therefore the first N under the new
        // `limit` argument) is stable across requests.
        orderBy: [
          { sortOrder: 'asc' },
          { createdAt: 'asc' },
          { id: 'asc' },
        ],
      })
      const bySong = groupBy(tracks, (t) => t.songId)
      return songIds.map((id) => bySong.get(id) ?? [])
    }),

    // Whether each song sells any paid post or track, for anyone: the catalogue
    // fact, not the viewer's entitlements. premiumPosts/premiumTracks can't
    // answer it — they return only paid items the viewer already owns, so
    // they are empty for exactly the fans who could still buy. Two grouped
    // counts per batch, no rows or media: the feed asks this for every card.
    // Same READY / not-deleted rule as postsBySong and tracksBySong, so an
    // item nobody can see never advertises itself.
    paidExtrasBySong: new DataLoader(async (songIds: readonly string[]) => {
      const where = {
        songId: { in: [...songIds] },
        status: 'READY' as const,
        deletedAt: null,
        tier: 'PAID' as const,
      }
      const [posts, tracks] = await Promise.all([
        db.post.groupBy({ by: ['songId'], where }),
        db.track.groupBy({ by: ['songId'], where }),
      ])
      const withExtras = new Set<string>([
        ...posts.map((p) => p.songId),
        ...tracks.map((t) => t.songId),
      ])
      return songIds.map((id) => withExtras.has(id))
    }),

    // Same semantics as lyrics.commentary({ sectionId }), batched across every
    // section of a song (and across songs) in one findMany.
    commentaryBySection: new DataLoader(async (sectionIds: readonly string[]) => {
      const results = await db.commentary.findMany({
        where: { sectionId: { in: [...sectionIds] } },
        select: {
          id: true,
          createdAt: true,
          updatedAt: true,
          start: true,
          length: true,
          text: true,
          sectionId: true,
          audio: {
            select: {
              audio: {
                select: {
                  id: true,
                  createdAt: true,
                  updatedAt: true,
                  path: true,
                  duration: true,
                },
              },
            },
          },
        },
      })

      // flatten nested properties caused by junction table
      const commentary = results.map((c) => ({
        ...c,
        audio: c.audio.map((a) => a.audio),
      }))

      const bySection = groupBy(commentary, (c) => c.sectionId)
      return sectionIds.map((id) => bySection.get(id) ?? [])
    }),
  }
}

export type Loaders = ReturnType<typeof createLoaders>

export const loaders = (): Loaders => {
  // The GraphQL context function creates a fresh set per request. Anything
  // that resolves outside a GraphQL request (tests, scripts) creates one
  // lazily on its own context here.
  if (!context.loaders) {
    context.loaders = createLoaders()
  }

  return context.loaders as Loaders
}
