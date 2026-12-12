import prisma from '@prisma/client'
import type { Prisma, Song as PrismaSong } from '@prisma/client'
import type { MutationResolvers, QueryResolvers } from 'types/graphql'

import {
  context,
  ForbiddenError,
  ResolverArgs,
  UserInputError,
} from '@redwoodjs/graphql-server'

import { hasRole } from 'src/lib/auth'
import { clampTake, db } from 'src/lib/db'
import { enqueueThirdPartyJob } from 'src/lib/jobs'
import { loaders } from 'src/lib/loaders'
import { artist } from 'src/services/artists/artists'
import * as entitlements from 'src/services/entitlements/entitlements'
import { lyrics } from 'src/services/lyrics/lyrics'
import {
  postsV2,
  posts,
  premiumPosts,
  adminGetPosts,
} from 'src/services/posts/posts'
import { content, preview } from 'src/services/songContents/songContents'
import {
  adminGetTracks,
  tracks,
  premiumTracks,
} from 'src/services/tracks/tracks'

import { createRandomString, releaseSlug, slugify } from '../../lib/util'

export { importSong } from '../songs/import-song'
export { publishSong } from '../songs/publish-song'

// Every paid song sells at one price, because StoreKit sells fixed products: this
// maps to app.majr.songstory_699 through APPSTORE_PRODUCT_AMOUNTS.
export const PAID_SONG_PRICE = '6.99'

export const songs = async ({
  artistId,
  artistSlug,
  slug,
  limit,
}: {
  artistId: string
  slug: string
  artistSlug: string
  limit: number
}) => {
  if (hasRole('ADMIN')) {
    return adminGetSongs({ artistId })
  }

  return db.song.findMany({
    where: {
      slug: slug ?? undefined,
      artistId,
      artist: {
        slug: artistSlug,
        deletedAt: {
          equals: null,
        },
      },
      OR: [
        { status: 'RELEASED' },
        {
          artist: {
            id: { in: context.currentUser?.memberOf?.map((m) => m.id) ?? [] },
          },
        },
      ],
      deletedAt: {
        equals: null,
      },
    },
    orderBy: {
      updatedAt: 'desc',
    },
    // Bound the unpaginated path: a client omitting limit must not pull every
    // row. See clampTake in src/lib/db.
    take: clampTake(limit),
  })
}

export const songsV2 = async (
  { artistId, slug, first, after },
  { info: resolveInfo }
) => {
  // Admins see every (non-deleted) song for the artist; non-admins see
  // RELEASED songs plus any belonging to an artist they're a member of. Both
  // paths must go through findManyPaginated so the resolver returns a
  // SongConnection (edges/pageInfo/totalCount). The old admin short-circuit
  // returned a bare Song[] array, which violated the non-null SongConnection!
  // field type and made the query error for admins. An `undefined` OR is
  // ignored by Prisma, which is exactly the admin "see everything" case.
  return db.song.findManyPaginated(
    {
      where: {
        slug: slug ?? undefined,
        artistId,
        artist: {
          deletedAt: {
            equals: null,
          },
        },
        OR: hasRole('ADMIN')
          ? undefined
          : [
              { status: 'RELEASED' },
              {
                artist: {
                  id: {
                    in: context.currentUser?.memberOf?.map((m) => m.id) ?? [],
                  },
                },
              },
            ],
        deletedAt: {
          equals: null,
        },
      },
      orderBy: {
        updatedAt: 'desc',
      },
    },
    { first, after },
    resolveInfo
  )
}

export const adminGetSong = async ({ id, slug }) => {
  const song = await db.song.findFirst({
    where: {
      id,
      slug,
      deletedAt: null,
    },
    include: {
      tracks: {
        include: {
          audio: true,
        },
      },
      posts: {
        include: {
          videos: true,
          images: true,
        },
      },
      lyrics: {
        include: {
          commentary: {
            include: {
              audio: {
                include: {
                  audio: true,
                },
              },
            },
          },
        },
      },
    },
  })

  // A stale or deleted slug yields no song; fail cleanly instead of
  // dereferencing null below (`song.lyrics.map` would 500 the request).
  if (!song) {
    throw new UserInputError('Song not found')
  }

  // Only an admin or a member of the song's artist may read a song here. This
  // query returns DRAFT songs, which the public `song` query hides.
  const hasPermission =
    hasRole('ADMIN') ||
    (hasRole('ARTIST') &&
      context.currentUser?.memberOf?.some(
        ({ id }) => id === song.artistId.toLowerCase()
      ))

  if (!hasPermission) {
    throw new ForbiddenError("You can't do that")
  }

  // flat map the audio objects so we don't expose the junction table to the end user
  return {
    ...song,
    lyrics: song.lyrics.map((l) => ({
      ...l,
      commentary: l.commentary.map((c) => ({
        ...c,
        audio: c.audio.map((a) => ({
          ...a.audio,
        })),
      })),
    })),
  }
}

export const adminGetSongs = async ({ artistId }) => {
  const memberOf = hasRole('ADMIN')
    ? undefined
    : hasRole('ARTIST')
    ? context.currentUser?.memberOf
    : []

  return db.song.findMany({
    where: {
      deletedAt: null,
      artistId,
      artist: {
        id: memberOf ? { in: memberOf.map((m) => m.id) } : undefined,
        deletedAt: null,
      },
    },
  })
}

export const song: QueryResolvers['song'] = async ({
  id,
  artistSlug,
  songSlug,
}) => {
  if (id) {
    return db.song.findFirst({
      where: {
        id,
        OR: [
          { status: 'RELEASED' },
          {
            artist: {
              id: { in: context.currentUser?.memberOf?.map((m) => m.id) ?? [] },
            },
          },
        ],
        deletedAt: {
          equals: null,
        },
      },
    })
  } else if (artistSlug && songSlug) {
    return db.song.findFirst({
      where: {
        artist: {
          slug: artistSlug,
        },
        slug: songSlug,
        OR: [
          { status: 'RELEASED' },
          {
            artist: {
              id: { in: context.currentUser?.memberOf?.map((m) => m.id) ?? [] },
            },
          },
        ],
        deletedAt: {
          equals: null,
        },
      },
    })
  }
}

// `paid` starts the song on the paid tier at PAID_SONG_PRICE. Only createSong sets
// it, and only for an artist who can sell; every other caller (signup's starter
// project, imports) gets the schema default, FREE.
export const adminCreateSong = async ({ artistId, input, paid = false }) => {
  const data: Prisma.SongCreateInput = {
    title: input.title,
    slug: input.slug ?? slugify(input.title),
    status: 'DRAFT',
    ...(paid ? { tier: 'PAID', price: PAID_SONG_PRICE } : {}),
    artist: {
      connect: {
        id: artistId,
      },
    },
    coverImage: {
      create: {
        path: input.coverImage?.mediaURL ?? 'defaults/project.webp',
        aspectRatio: input.coverImage?.aspectRatio ?? 0.4622030237580994,
      },
    },
    coverVideo: input.coverVideo
      ? {
          create: {
            path: input.coverVideo?.mediaURL,
            aspectRatio: input.coverVideo?.aspectRatio ?? 1,
            duration: input.coverVideo?.duration,
            poster: {
              create: {
                path: input.coverVideo?.posterURL,
                aspectRatio: input.coverVideo?.aspectRatio ?? 1,
              },
            },
          },
        }
      : undefined,
    posts: {
      create: {
        title: '',
        caption: '',
        takenAt: new Date(),
        tier: 'FREE',
        price: null,
        status: 'READY',
        images: {
          create: {
            path: 'defaults/post.webp',
            aspectRatio: 0.4622030237580994,
          },
        },
      },
    },
  }

  return await db.song.create({ data })
}

export const createSong: MutationResolvers['createSong'] = async ({
  artistId,
  artistSlug,
  input,
}) => {
  if (!artistId && !artistSlug) {
    throw new Error(`You must provide either an artistId or artistSlug`)
  }

  const artist = await db.artist.findUnique({
    where: {
      id: artistId,
      slug: artistSlug,
    },
    select: {
      id: true,
      commerceEnabled: true,
    },
  })

  if (!artist) {
    throw new Error(`Artist not found`)
  }

  const hasPermission =
    hasRole('ADMIN') ||
    (hasRole('ARTIST') &&
      context.currentUser?.memberOf.some(
        ({ id }) => id === artist?.id?.toLowerCase()
      ))

  if (!hasPermission) {
    throw new ForbiddenError("You can't do that")
  }

  // An artist on the Sell on MX plan starts every new project paid: selling is
  // the default, and the Sell toggle turns it back to free in one click.
  return adminCreateSong({
    artistId: artist.id,
    input,
    paid: artist.commerceEnabled,
  })
}

const isSlugUnique = async (songId: string, slug: string) => {
  const collisions = await db.song.count({
    where: {
      AND: {
        id: {
          not: songId,
        },
        slug: slug,
      },
    },
  })

  return collisions === 0
}

export const updateSong: MutationResolvers['updateSong'] = async ({
  id,
  input,
}) => {
  const song = await db.song.findUnique({
    where: { id },
    select: {
      title: true,
      slug: true,
      tier: true,
      artist: { select: { id: true } },
    },
  })

  const hasPermission =
    hasRole('ADMIN') ||
    (hasRole('ARTIST') &&
      context.currentUser?.memberOf.some(
        ({ id }) => id === song?.artist?.id?.toLowerCase()
      ))

  if (!hasPermission) {
    throw new ForbiddenError("You can't do that")
  }

  // Compare the request against the stored record so a partial edit (e.g.
  // title-only, which omits `tier`) neither trips the commerce gate nor resets
  // the price. Only a real change ONTO a paid tier requires commerce; an
  // omitted tier means "unchanged". Mirrors the updatePost/updateTrack
  // hardening; see docs/paywall-and-entitlements.md §4.
  const resultingTier = input.tier ?? song.tier
  const tierChanged = input.tier != null && input.tier !== song.tier

  if (resultingTier !== 'FREE' && tierChanged) {
    const artist = await db.artist.findUnique({
      where: { id: song.artist.id },
      select: { commerceEnabled: true },
    })

    if (!artist?.commerceEnabled) {
      throw new ForbiddenError('Commerce is not enabled for this artist')
    }
  }

  // Song price is derived from tier. Derive it only when the tier is present;
  // `undefined` leaves the stored price untouched (Prisma ignores undefined),
  // so a title-only edit can no longer null out a PAID song's price.
  const price =
    input.tier == null
      ? undefined
      : input.tier === 'PAID'
      ? PAID_SONG_PRICE
      : null

  if (input.title === '') {
    throw new Error('Title cannot be empty')
  }

  if (input.title !== song.title && !input.slug) {
    input.slug = slugify(input.title)

    let uniqueSlug = await isSlugUnique(id, input.slug)

    while (!uniqueSlug) {
      input.slug = slugify(input.title + '-' + createRandomString(4))
      uniqueSlug = await isSlugUnique(id, input.slug)
    }
  }

  return db.song.update({ where: { id }, data: { ...input, price } })
}

export const deleteSong: MutationResolvers['deleteSong'] = async ({ id }) => {
  const s = await db.song.findUnique({
    where: { id },
    select: { slug: true, artist: { select: { id: true } } },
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

  if (!s) {
    return true
  }

  // Soft delete. The hard delete this replaces cascaded into Transaction and
  // Entitlement and erased every purchase of the song: the revenue vanished
  // from revenueReport, a refund had nothing to reconcile against, and buyers
  // silently lost content they had paid for — one artist-role click. The money
  // FKs are RESTRICT now (migration
  // 20260904130000_protect_money_rows_from_deletes), so a hard delete of sold
  // content would fail outright rather than destroy the record.
  //
  // Every read path already filters `deletedAt: null`, so the song disappears
  // for members exactly as it did before. Its tracks and posts are stamped in
  // the same transaction because they used to go with it via cascade, and the
  // slug is released because deleting used to free the title for reuse.
  const deletedAt = new Date()

  await db.$transaction([
    db.track.updateMany({
      where: { songId: id, deletedAt: null },
      data: { deletedAt },
    }),
    db.post.updateMany({
      where: { songId: id, deletedAt: null },
      data: { deletedAt },
    }),
    db.song.update({
      where: { id },
      data: { deletedAt, slug: releaseSlug(s.slug) },
    }),
  ])

  // The song's posts and tracks are stamped above rather than one at a time, so
  // neither per-post nor per-track archiving runs. Archive by song instead.
  // Queued (never inline): a song with many posts used to page through up to 50
  // Knock pages inside this mutation, and a Knock outage stalled deletes
  // entirely. The stamping above is what the artist is waiting on; the Knock
  // archive is not.
  await enqueueThirdPartyJob({
    name: 'archiveFeedEvents',
    data: { songId: id },
  })

  return true
}

export const setCoverMedia: MutationResolvers['setCoverMedia'] = async ({
  songId,
  input,
}) => {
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

  let image, video

  if (input.imageId) {
    image = await db.image.findUnique({ where: { id: input.imageId } })
  } else if (input.videoId) {
    video = await db.video.findUnique({
      where: { id: input.videoId },
      include: {
        poster: true,
      },
    })
  }

  return await db.song.update({
    where: { id: songId },
    data: {
      coverImage: image
        ? {
            connect: {
              id: image.id,
            },
          }
        : undefined,
      coverVideo: video
        ? {
            connect: {
              id: video.id,
            },
          }
        : undefined,
    },
    include: {
      coverImage: true,
      coverVideo: {
        include: {
          poster: true,
        },
      },
    },
  })
}

export const uploads = async ({ songId }) => {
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

  return db.upload.findMany({
    where: {
      songId,
    },
  })
}

export const Song = {
  artist: (_obj, { root }: ResolverArgs<ReturnType<typeof song>>) =>
    artist({ id: root.artistId }),
  hasPaidExtras: (_obj, { root }: ResolverArgs<ReturnType<typeof song>>) =>
    loaders().paidExtrasBySong.load(root.id),
  content: async (_obj, { root }: ResolverArgs<ReturnType<typeof song>>) =>
    content(root),
  preview: async (_obj, { root }: ResolverArgs<ReturnType<typeof song>>) =>
    preview(root),
  // Roots are the Prisma rows the query resolvers return, so type them as the
  // model — the codegen'd GraphQL type has no FK scalars like coverImageId.
  coverImage: (_obj, { root }: { root: PrismaSong }) =>
    root.coverImageId ? loaders().image.load(root.coverImageId) : null,
  coverVideo: (_obj, { root }: { root: PrismaSong }) =>
    root.coverVideoId ? loaders().video.load(root.coverVideoId) : null,
  isFollowing: async (_obj, { root }: ResolverArgs<ReturnType<typeof song>>) =>
    loaders().isFollowingSong(root.id),
  requiresEntitlement: (
    _obj,
    { root }: ResolverArgs<ReturnType<typeof song>>
  ) => root.tier !== 'FREE',
  userHasEntitlement: (_obj, { root }: ResolverArgs<ReturnType<typeof song>>) =>
    context.currentUser?.entitlements.songs.has(root.id),
  entitlements: (_obj, { root }) =>
    // root is a Song, so filter entitlements by songId. Passing the song id as
    // userId never matched any row, so this admin view was always empty.
    entitlements.entitlements({ songId: root.id }),
  posts: async ({ limit }, { root }: ResolverArgs<ReturnType<typeof song>>) =>
    posts({ songId: root.id, limit }),
  adminPosts: async (obj, { root }: ResolverArgs<ReturnType<typeof song>>) =>
    adminGetPosts({ songId: root.id }),
  adminTracks: async (obj, { root }: ResolverArgs<ReturnType<typeof song>>) =>
    adminGetTracks({ songId: root.id }),
  postsV2: async (
    { first, after },
    { root, ...rest }: ResolverArgs<ReturnType<typeof song>>
  ) => postsV2({ songId: root.id, first, after }, rest),
  premiumPosts: async (
    { limit },
    { root }: ResolverArgs<ReturnType<typeof song>>
  ) => premiumPosts({ songId: root.id, limit }),
  tracks: async ({ limit }, { root }: ResolverArgs<ReturnType<typeof song>>) =>
    tracks({ songId: root.id, limit }),
  premiumTracks: async (
    { limit },
    { root }: ResolverArgs<ReturnType<typeof song>>
  ) => premiumTracks({ songId: root.id, limit }),
  lyrics: async (obj, { root }: ResolverArgs<ReturnType<typeof song>>) =>
    lyrics({ songId: root.id }),
  uploads: async (obj, { root }: ResolverArgs<ReturnType<typeof song>>) =>
    uploads({ songId: root.id }),
}
