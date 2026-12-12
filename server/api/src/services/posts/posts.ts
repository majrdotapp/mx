import prisma from '@prisma/client'
import type { Prisma, Post as PrismaPost } from '@prisma/client'
import type { QueryResolvers, MutationResolvers } from 'types/graphql'

import type { ResolverArgs } from '@redwoodjs/graphql-server'
import { ForbiddenError, UserInputError } from '@redwoodjs/graphql-server'

import { hasRole } from 'src/lib/auth'
import { clampTake, db } from 'src/lib/db'
import { enqueueThirdPartyJob } from 'src/lib/jobs'
import { loaders } from 'src/lib/loaders'
import { assertSellablePrice } from 'src/lib/offer'
import Sentry from 'src/lib/sentry'
import { images } from 'src/services/images/images'
import { createProjectFeedEvent } from 'src/services/projectFeedEvents/projectFeedEvent'
import { song } from 'src/services/songs/songs'
import { uploads } from 'src/services/uploads/uploads'
import { videos } from 'src/services/videos/videos'

const _posts: QueryResolvers['posts'] = async ({ songId }) => {
  // Batched and cached per request: sibling songs resolve in one findMany, and
  // `posts`/`premiumPosts` on the same song share one fetch instead of running
  // the identical query twice. The query itself lives in src/lib/loaders.ts.
  const posts = await loaders().postsBySong.load(songId)

  posts.forEach((post) => {
    post.image = post.images[0] ?? null
    post.video = post.videos[0] ?? null
  })

  return posts
}

export const adminGetPosts: QueryResolvers['posts'] = async ({ songId }) => {
  const s = await db.song.findUnique({
    where: { id: songId },
    select: { artist: { select: { id: true } } },
  })

  const hasPermission =
    hasRole('ADMIN') ||
    (hasRole('ARTIST') &&
      context.currentUser?.memberOf.some(
        ({ id }) => id === s?.artist?.id?.toLowerCase()
      ))

  if (!hasPermission) {
    throw new ForbiddenError("You can't do that")
  }

  return _posts({ songId })
}

export const posts: QueryResolvers['posts'] = async ({ songId, limit }) => {
  const posts = await _posts({ songId })
  const visible = posts.filter(
    (p) =>
      p.tier === 'FREE' || context.currentUser?.entitlements.posts.has(p.id)
  )
  // Bound the payload AFTER entitlement filtering — `limit: 3` means "3 posts
  // the user can see", not 3 rows of which some were filtered away. Applied as
  // a slice over the loader's per-song result rather than in the query: the
  // loader still fetches every row in ONE batched findMany, and the win the
  // iOS feed needs is response/decode size, not DB rows. Omitted = all rows,
  // exactly the pre-limit behavior.
  return limit == null ? visible : visible.slice(0, clampTake(limit))
}

export const premiumPosts: QueryResolvers['posts'] = async ({
  songId,
  limit,
}) => {
  const posts = await _posts({ songId })
  // Only return paid posts the current user is entitled to — either by owning
  // the parent song (a song purchase grants a song-level entitlement, not
  // per-post ones) or by purchasing the post directly. @requireAuth alone would
  // expose paid content to any signed-in, non-purchasing user via the @skipAuth
  // song preview.
  const ownsSong = !!context.currentUser?.entitlements.songs.has(songId)
  const visible = posts.filter(
    (p) =>
      p.tier === 'PAID' &&
      (ownsSong || !!context.currentUser?.entitlements.posts.has(p.id))
  )
  // Applied after the premium filter — see `posts` above for the reasoning.
  return limit == null ? visible : visible.slice(0, clampTake(limit))
}

export const postsV2 = async (
  { songId, first, after },
  { info: resolveInfo }
) => {
  const currentUserId = context.currentUser?.id

  const posts = await db.post.findManyPaginated(
    {
      where: {
        songId,
        status: 'READY',
        // deletePost soft-deletes now (the hard delete used to cascade the
        // sale away with the post). Every other post read filters this; without
        // it here, a deleted post stays in the paginated feed forever — free
        // ones for everyone, paid ones for entitled members, media and all.
        deletedAt: null,
        // Anonymous users only see FREE posts. When authenticated, also unlock a
        // paid post the user owns directly (post-level entitlement) OR whose
        // parent song they purchased (song-level entitlement) — mirroring the
        // `ownsSong` rule used by premiumPosts. Song purchases create a
        // song-level entitlement (transactions.completeTransaction), so without
        // the song branch a member who bought the song would see only FREE posts
        // here. `deletedAt: null` on both branches so a revoked/refunded
        // entitlement (soft-deleted) no longer unlocks content — matching
        // getCurrentUser. Only add the filters when authenticated — `userId:
        // undefined` makes Prisma drop the filter entirely and match every
        // purchased post (paywall bypass).
        OR: [
          { tier: 'FREE' },
          ...(currentUserId
            ? [
                {
                  entitlements: {
                    some: { userId: currentUserId, deletedAt: null },
                  },
                },
                {
                  song: {
                    entitlements: {
                      some: { userId: currentUserId, deletedAt: null },
                    },
                  },
                },
              ]
            : []),
        ],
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
      orderBy: {
        takenAt: 'desc',
      },
    },
    { first, after },
    resolveInfo
  )

  return posts
}

const DISCOVER_DEFAULT_PAGE_SIZE = 10
const DISCOVER_MAX_PAGE_SIZE = 50

// What a fan may see in Discover. Free only: a locked post in a random feed is
// a dead end. A song is required: the card overlays it and swipes to it. The
// song rule is Search's (releasedAt set) on top of the song lists' (RELEASED,
// not deleted), and the artist must not be deleted, so this feed never shows
// an artist or song that Search and the artist pages hide. Song and artist
// join on their primary keys, so the page stays a range read on post. There
// is deliberately no "has live media" rule: Prisma writes it as IN (SELECT
// ...), which Postgres hashes by scanning the whole image table every page.
// READY already means at least one upload was processed.
export const DISCOVER_ELIGIBLE: Prisma.PostWhereInput = {
  status: 'READY',
  deletedAt: null,
  tier: 'FREE',
  songId: { not: null },
  song: {
    status: 'RELEASED',
    deletedAt: null,
    releasedAt: { not: null },
    artist: { deletedAt: null },
  },
}

// Position in the shuffle: the last post's (shuffleKey, id), and whether the
// walk has wrapped past 1.0 back to 0.
type DiscoverCursor = { k: number; id: string; w: boolean }

const encodeDiscoverCursor = (cursor: DiscoverCursor) =>
  Buffer.from(JSON.stringify(cursor)).toString('base64')

const decodeDiscoverCursor = (after: string): DiscoverCursor => {
  try {
    const cursor = JSON.parse(Buffer.from(after, 'base64').toString('utf8'))
    if (
      typeof cursor?.k === 'number' &&
      typeof cursor?.id === 'string' &&
      typeof cursor?.w === 'boolean'
    ) {
      return cursor
    }
  } catch {
    // fall through
  }
  throw new UserInputError('Invalid cursor')
}

// One seed is one shuffle. Posts are read in (shuffleKey, id) order starting
// at the seed; past 1.0 the walk wraps to 0 and ends just before the seed, so
// a fan sees each post at most once per seed. Every page is a keyset range
// read on the (shuffle_key, id) index: no ORDER BY random(), no OFFSET.
export const discoverPosts = async ({
  seed,
  after,
  first,
}: {
  seed: number
  after?: string | null
  first?: number | null
}) => {
  if (!(seed >= 0 && seed < 1)) {
    throw new UserInputError('seed must be at least 0 and less than 1')
  }

  const take = Math.min(
    Math.max(first ?? DISCOVER_DEFAULT_PAGE_SIZE, 1),
    DISCOVER_MAX_PAGE_SIZE
  )
  const cursor = after ? decodeDiscoverCursor(after) : null

  // The first lap reads [seed, 1); the wrapped lap reads [0, seed). After a
  // cursor, (shuffleKey, id) > (k, id). The plain `gte: k` duplicates the
  // first OR branch on purpose: it gives Postgres the index lower bound, so
  // the scan starts at the cursor instead of filtering from the start.
  //
  // `k` is not exact. The key makes a round trip through Prisma and the
  // Supabase pooler, and some keys come back one or two ulps (~1e-16) off the
  // stored value. When k lands just below the stored
  // key, `shuffleKey > k` matches the cursor's own post, and the last card of
  // a page came back as the first card of the next one. Excluding the cursor
  // id stops that. A different post is only affected if its key falls inside
  // that same ~1e-16 gap, which does not happen at any real table size.
  const lap = (wrapped: boolean, from: DiscoverCursor | null, n: number) =>
    db.post.findMany({
      where: {
        AND: [
          DISCOVER_ELIGIBLE,
          wrapped
            ? { shuffleKey: { lt: seed } }
            : { shuffleKey: { gte: seed } },
          ...(from
            ? [
                { shuffleKey: { gte: from.k } },
                { id: { not: from.id } },
                {
                  OR: [
                    { shuffleKey: { gt: from.k } },
                    { shuffleKey: from.k, id: { gt: from.id } },
                  ],
                },
              ]
            : []),
        ],
      },
      include: {
        images: { where: { deletedAt: null }, orderBy: { createdAt: 'desc' } },
        videos: { where: { deletedAt: null }, orderBy: { createdAt: 'desc' } },
      },
      orderBy: [{ shuffleKey: 'asc' }, { id: 'asc' }],
      take: n,
    })

  // Fetch one extra row to learn whether another page exists. When the first
  // lap runs out, the same page continues into the wrapped lap.
  const rows: { post: PrismaPost; wrapped: boolean }[] = []
  if (!cursor?.w) {
    for (const post of await lap(false, cursor, take + 1)) {
      rows.push({ post, wrapped: false })
    }
  }
  if (rows.length <= take) {
    const from = cursor?.w ? cursor : null
    for (const post of await lap(true, from, take + 1 - rows.length)) {
      rows.push({ post, wrapped: true })
    }
  }

  const edges = rows.slice(0, take).map(({ post, wrapped }) => ({
    node: post,
    cursor: encodeDiscoverCursor({
      k: post.shuffleKey,
      id: post.id,
      w: wrapped,
    }),
  }))

  return {
    edges,
    pageInfo: {
      hasNextPage: rows.length > take,
      endCursor: edges.at(-1)?.cursor ?? null,
    },
    // A function, so GraphQL counts only when a client selects totalCount.
    // The count is a full pass over eligible posts, not a range read; the feed
    // does not need it.
    totalCount: () => db.post.count({ where: DISCOVER_ELIGIBLE }),
  }
}

export const post: QueryResolvers['post'] = async ({ id }) => {
  if (!id) {
    return null
  }

  const post = await db.post.findUnique({
    where: { id },
  })

  if (!post || post.deletedAt) {
    return null
  }

  return post
}

export const createPost: MutationResolvers['createPost'] = async ({
  songId,
  songSlug,
  artistId,
  input,
}) => {
  let origin: 'FAN' | 'ARTIST' | 'ADMIN' = 'FAN'
  let song

  // A post must hang off a song. The artistId-only path was the fan share:
  // FanShareView called createPost(songID: nil, artistID:). That view is
  // commented out in the iOS RootView, so no such post is created, and none
  // could be read back if it were --
  // `posts`, `premiumPosts` and `postsV2` are all songId-scoped, and Artist
  // exposes no posts field. It produced write-only rows.
  //
  // It also skipped authorization entirely: the membership check below is
  // reached only when a song is named, so an artistId-only call let ANY
  // signed-in user attach a post to ANY artist.
  //
  // Rejected rather than removed from the schema: the shipped iOS artist share
  // sends artistId ALONGSIDE songId, so dropping the argument would break it.
  // The argument can go once no client sends it.
  if (!songId && !songSlug) {
    throw new Error(`You must provide either a songId or songSlug`)
  }

  if (songId || songSlug) {
    song = await db.song.findUnique({
      where: {
        id: songId,
        slug: songSlug,
      },
      select: {
        id: true,
        artistId: true,
        artist: { select: { commerceEnabled: true } },
      },
    })

    if (!song) {
      throw new Error(`Song not found`)
    }

    const canPost =
      hasRole('ADMIN') ||
      (hasRole('ARTIST') &&
        context.currentUser?.memberOf.some(
          ({ id }) => id.toLowerCase() === song.artistId.toLowerCase()
        ))

    if (!canPost) {
      // the user must be a member of the artist to post to a song
      throw new ForbiddenError("You don't have permission to do that")
    }

    // artistId is authorized against the SONG above, but was then connected
    // straight from the input — so a member of the song's artist could stamp
    // the post onto a different artist entirely. Require the two to agree.
    if (artistId && artistId.toLowerCase() !== song.artistId.toLowerCase()) {
      throw new ForbiddenError("You don't have permission to do that")
    }

    origin = hasRole('ADMIN') ? 'ADMIN' : 'ARTIST'
  }

  // A post created paid is a sale, so it passes the same gate updatePost
  // applies when a post is made paid. Without it, a tier sent on create skips
  // the commerce check entirely, and a PAID post with no price breaks
  // createTransaction's amount.
  const tier = input.tier ?? 'FREE'
  if (tier !== 'FREE' && !song.artist.commerceEnabled) {
    throw new ForbiddenError('Commerce is not enabled for this artist')
  }
  if (tier === 'PAID') {
    assertSellablePrice(input.price)
  }

  if (!input.uploadIds?.length) {
    throw new Error(`You must provide at least one uploadId`)
  }

  const post = await db.$transaction(async (tx) => {
    const post = await tx.post.create({
      data: {
        takenAt: input.takenAt || new Date(),
        title: input.title,
        caption: input.caption,
        tier,
        price: tier === 'FREE' ? null : input.price,
        origin,
        song: song?.id ? { connect: { id: song.id } } : undefined,
        artist: artistId ? { connect: { id: artistId } } : undefined,
        user: context.currentUser?.id
          ? { connect: { id: context.currentUser.id } }
          : undefined,
      },
      include: {
        song: {
          select: {
            id: true,
            artistId: true,
          },
        },
        images: true,
        videos: true,
      },
    })

    // Use only the caller's own uploads. Media paths show upload ids, so an
    // id alone does not prove ownership. Refuse the post if any id belongs to
    // another user.
    const requestedIds = [...new Set<string>(input.uploadIds ?? [])]
    const owned = await tx.upload.findMany({
      where: { id: { in: requestedIds }, userId: context.currentUser?.id },
      select: { id: true },
    })
    if (owned.length !== requestedIds.length) {
      throw new ForbiddenError("You don't have permission to do that")
    }
    const ownedIds = owned.map((upload) => upload.id)

    // add the postId to the relevant uploads
    await tx.upload.updateMany({
      where: {
        id: {
          in: ownedIds,
        },
        userId: context.currentUser?.id,
      },
      data: {
        postId: post.id,
        songId: song?.id,
      },
    })

    // also make the association if any uploads have already been processed
    // (the encoding services will handle this part if not)
    await Promise.all([
      tx.image.updateMany({
        where: {
          uploadId: {
            in: ownedIds,
          },
          postId: null,
        },
        data: {
          postId: post.id,
        },
      }),
      tx.video.updateMany({
        where: {
          uploadId: {
            in: ownedIds,
          },
          postId: null,
        },
        data: {
          postId: post.id,
        },
      }),
    ])

    return post
  })

  try {
    await refreshStatus(post)
  } catch (error) {
    console.error(error)
    Sentry.captureException(error)
  }

  return post
}

export const updatePost: MutationResolvers['updatePost'] = async ({
  id,
  input,
}) => {
  const p = await db.post.findUnique({
    where: { id },
    select: {
      tier: true,
      price: true,
      artist: { select: { id: true, commerceEnabled: true } },
      song: {
        select: { artist: { select: { id: true, commerceEnabled: true } } },
      },
    },
  })

  // A post belongs to either a song's artist or an artist directly (an
  // artist-only post has songId null); resolve whichever applies so the
  // rightful owner isn't locked out of editing it.
  // Prefer the song's artist for song-backed posts (the artist authorized to
  // create them); fall back to the direct artist only for artist-only posts.
  const owningArtist = p?.song?.artist ?? p?.artist

  const hasPermission =
    context.currentUser?.roles === 'ADMIN' ||
    context.currentUser?.memberOf.some(
      ({ id }) => id === owningArtist?.id?.toLowerCase()
    )

  if (!hasPermission) {
    throw new ForbiddenError("You can't do that")
  }

  // Gate commerce only when this edit genuinely creates or modifies paid
  // commerce while the artist has it disabled. Clients (PostForm autosaves the
  // whole form on blur; the MX app posts similarly) resubmit unchanged
  // tier/price even on a title-only edit, so compare the requested values
  // against the stored record and block only a real change that lands on a paid
  // configuration. Benign metadata-only edits — including the artist-only posts
  // that owner resolution enabled — stay unblocked, and a price change/clear on a paid
  // post can't slip through to leave it priced null (which breaks
  // createTransaction's amount).
  const resultingTier = input.tier ?? p?.tier
  const tierChanged = input.tier != null && input.tier !== p?.tier
  const priceChanged =
    input.price !== undefined &&
    (input.price == null
      ? p?.price != null
      : p?.price == null || Number(input.price) !== Number(p.price))

  if (
    resultingTier !== 'FREE' &&
    (tierChanged || priceChanged) &&
    !owningArtist?.commerceEnabled
  ) {
    throw new ForbiddenError('Commerce is not enabled for this artist')
  }

  if (input.tier === 'FREE') {
    input.price = null
  } else if (input.tier === 'PAID' && input.price === null) {
    input.tier = 'FREE'
  }

  // A paid post must stay buyable, so check the price the row will hold after
  // this edit. Only when the edit changes the tier or the price: a title-only
  // edit of an older post priced under the floor still saves.
  if ((tierChanged || priceChanged) && (input.tier ?? p?.tier) === 'PAID') {
    assertSellablePrice(input.price !== undefined ? input.price : p?.price)
  }

  const post = await db.post.update({
    where: { id },
    data: {
      ...input,
    },
  })

  return post
}

export const deletePost = async ({ id }) => {
  const p = await db.post.findUnique({
    where: { id },
    select: {
      artist: { select: { id: true } },
      song: { select: { artist: { select: { id: true } } } },
    },
  })

  // Prefer the song's artist for song-backed posts (the artist authorized to
  // create them); fall back to the direct artist only for artist-only posts.
  const owningArtist = p?.song?.artist ?? p?.artist

  const hasPermission =
    context.currentUser?.roles === 'ADMIN' ||
    context.currentUser?.memberOf.some(
      ({ id }) => id === owningArtist?.id?.toLowerCase()
    )

  if (!hasPermission) {
    throw new ForbiddenError("You can't do that")
  }

  // Soft delete, not a hard one. A hard delete used to cascade into Transaction
  // and Entitlement and erase every purchase of this post; the money FKs are
  // RESTRICT now (migration 20260904130000_protect_money_rows_from_deletes), so
  // a hard delete of a sold post would fail outright. Every post read filters
  // `deletedAt: null`, so it disappears for members exactly as before while the
  // sale survives.
  await db.post.update({ where: { id }, data: { deletedAt: new Date() } })

  // The project_feed_event row is not removed by a soft delete; the Knock
  // message never was. Archive both or What's New keeps offering content that
  // is gone. Queued (never inline): the archive pages through Knock's API, and
  // the delete must not wait on — or fail with — a third party.
  await enqueueThirdPartyJob({
    name: 'archiveFeedEvents',
    data: { postId: id },
  })
}

export const refreshStatus = async (post) => {
  const _uploads = await uploads({ postId: post.id })

  // A post only becomes READY once every attached upload has reached a terminal state
  // (PROCESSED or FAILED). Bail while any upload is still nonterminal (PENDING/PROCESSING) —
  // otherwise a multi-asset post would flip READY after the first sibling finished while the
  // others are still encoding.
  if (_uploads.some((u) => u.status !== 'PROCESSED' && u.status !== 'FAILED')) {
    return
  }

  if (_uploads.some((u) => u.status === 'PROCESSED')) {
    // Claim the READY transition atomically — the same compare-and-set
    // Upload.markProcessing uses, for the same reason. Uploads on one post
    // finish independently and every terminal one calls back here, so two
    // callbacks can both read a status that is still PENDING, both pass a
    // plain `post.status !== 'READY'` check, and both notify. That is not a
    // corner case: many posts carry more than one upload. Postgres serializes the row update, so exactly one caller
    // matches a row and owns the publish; the loser returns here rather than
    // sending a duplicate What's New notification.
    const { count } = await db.post.updateMany({
      where: { id: post.id, status: { not: 'READY' } },
      data: { status: 'READY' },
    })
    if (count === 0) return

    // Defense in depth. createPost now rejects song-less posts, but Post.songId
    // is nullable and ProjectFeedEvent.songId is NOT NULL, so any song-less row
    // that reaches here has no representable event. Skip it rather than let
    // createProjectFeedEvent throw into the catch below, which would record a
    // structural gap as if a publish had failed.
    if (!post.songId) return

    // Record the event in the project update log, whatever uploaded it.
    // This used to be gated on the upload's client being the iOS Share
    // Extension, which meant anything published from the web produced no
    // Knock notification and so no What's New entry in the app — the feed
    // looked broken for every artist whose content did not arrive that way.
    try {
      await createProjectFeedEvent({ post })
    } catch (error) {
      console.error(error)
      Sentry.captureException(error)
    }
  } else if (_uploads.length > 0 && post.status !== 'FAILED') {
    // Every attached upload is terminal and none PROCESSED → all FAILED. The parent can never
    // become READY, so fail it rather than leaving it stuck PENDING forever.
    await setStatus(post, 'FAILED')
  }
}

export const setStatus = async ({ id }, status) => {
  await db.post.update({
    where: { id },
    data: { status },
  })
}

// Untyped like Artist and Song: the roots here are Prisma rows, and the
// codegen'd PostRelationResolvers types them as the GraphQL shape (no FK
// scalars, resolver-backed fields required), which nothing can satisfy.
export const Post = {
  // Batched on the songId FK: a page of posts loads its songs in one query,
  // not one findUnique per post.
  song: (_obj, { root }: { root: PrismaPost }) =>
    root?.songId ? loaders().song.load(root.songId) : null,
  // Prefer the song's artist for song-backed posts (the artist authorized to
  // create them); fall back to the direct artist only for artist-only posts.
  // Both lookups are batched, so a page costs two queries, not two per post.
  artist: async (_obj, { root }: { root: PrismaPost }) => {
    const song = root.songId ? await loaders().song.load(root.songId) : null
    const artistId = song?.artistId ?? root.artistId
    return artistId ? loaders().artist.load(artistId) : null
  },
  images: (_obj, { root }) => root.images ?? images({ postId: root.id }),
  videos: (_obj, { root }) => root.videos ?? videos({ postId: root.id }),
  requiresEntitlement: (
    _obj,
    { root }: ResolverArgs<ReturnType<typeof post>>
  ) => root.tier !== 'FREE',
  userHasEntitlement: (_obj, { root }: ResolverArgs<ReturnType<typeof post>>) =>
    context.currentUser?.entitlements.posts.has(root.id),
}
