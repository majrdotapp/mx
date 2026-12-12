import type { Artist as PrismaArtist, Prisma } from '@prisma/client'
import dayjs from 'dayjs'
import parsePhoneNumber from 'libphonenumber-js'
import type { Artist, MutationResolvers, QueryResolvers } from 'types/graphql'

import type { ResolverArgs } from '@redwoodjs/graphql-server'
import { context, ForbiddenError } from '@redwoodjs/graphql-server'

import { hasRole } from 'src/lib/auth'
import { clampTake, db } from 'src/lib/db'
import { enqueueThirdPartyJob } from 'src/lib/jobs'
import { loaders } from 'src/lib/loaders'
import { decodeCursor, encodeCursor } from 'src/lib/pagination'
import { captureException } from 'src/lib/sentry'
import { createRandomString, releaseSlug, slugify } from 'src/lib/util'
import {
  createContact,
  updateContactRecord,
} from 'src/services/contacts/contacts'
import { projectFeedEvents } from 'src/services/projectFeedEvents/projectFeedEvent'
import { songs, songsV2 } from 'src/services/songs/songs'
import { adminCreateSong } from 'src/services/songs/songs'
import { adminUpdateUser } from 'src/services/users/users'

export const artists = async ({ limit }) => {
  return db.artist.findMany({
    where: {
      deletedAt: {
        equals: null,
      },
      OR: [
        {
          songs: {
            some: {
              status: 'RELEASED',
              deletedAt: {
                equals: null,
              },
            },
          },
        },
        {
          id: { in: context.currentUser?.memberOf?.map((m) => m.id) ?? [] },
        },
      ],
    },
    orderBy: {
      updatedAt: 'desc',
    },
    // Bound the unpaginated path: a client omitting limit must not pull every
    // row. See clampTake in src/lib/db.
    take: clampTake(limit),
  })
}

export const artistsV2 = async ({ first, after }, { info: resolveInfo }) => {
  return db.artist.findManyPaginated(
    {
      where: {
        deletedAt: {
          equals: null,
        },
        OR: [
          {
            songs: {
              some: {
                status: 'RELEASED',
                deletedAt: {
                  equals: null,
                },
              },
            },
          },
          {
            id: { in: context.currentUser?.memberOf?.map((m) => m.id) ?? [] },
          },
        ],
      },
      orderBy: {
        updatedAt: 'desc',
      },
    },
    { first, after },
    resolveInfo
  )
}

export const adminGetArtists = async () => {
  const memberOf = hasRole('ADMIN')
    ? undefined
    : hasRole('ARTIST')
    ? context.currentUser?.memberOf
    : []

  return db.artist.findMany({
    where: {
      deletedAt: {
        equals: null,
      },
      id: memberOf ? { in: memberOf.map((m) => m.id) } : undefined,
    },
    orderBy: {
      name: 'asc',
    },
  })
}

export const adminGetArtist = async ({ id, slug }) => {
  if (!id && !slug) {
    throw new Error(`You must provide either an id or a slug`)
  }

  const artist = await db.artist.findUnique({
    where: {
      id,
      slug,
    },
  })

  // Only an admin or a member of the artist may read it here. Only an admin
  // sees a deleted artist.
  if (artist && !hasRole('ADMIN')) {
    const isMember =
      hasRole('ARTIST') &&
      context.currentUser?.memberOf?.some(
        ({ id: memberId }) => memberId === artist.id.toLowerCase()
      )
    if (!isMember || artist.deletedAt) {
      throw new ForbiddenError("You can't do that")
    }
  }

  return {
    artist,
    currentUserRole: context.currentUser?.roles,
  }
}

const latestArtistId = async () => {
  const { artistId } = await db.song.findFirst({
    where: {
      status: 'RELEASED',
    },
    orderBy: {
      updatedAt: 'desc',
    },
    select: {
      artistId: true,
    },
  })

  return artistId
}

export const artist: QueryResolvers['artist'] = async ({
  id,
  slug,
}: Prisma.ArtistWhereUniqueInput) => {
  if (!id && !slug) {
    id = await latestArtistId()
  }

  const artist = await db.artist.findUnique({
    where: {
      id,
      slug,
    },
  })

  if (!artist || artist.deletedAt) {
    return null
  }

  return artist
}

type CreateArtistParams = {
  name: string
  slug?: string
  coverImage?: {
    mediaURL: string
    aspectRatio: number
  }
  coverVideo?: {
    mediaURL: string
    aspectRatio: number
    duration: number
    posterURL: string
  }
  userId?: string
  contactId?: string
}

export const createUniqueSlug = async (input: {
  slug?: string
  name?: string
}) => {
  let slug = input.slug || slugify(input.name)
  let uniqueSlug = await isSlugUnique(slug)
  let attemptsRemaining = 10

  while (!uniqueSlug && attemptsRemaining > 0) {
    attemptsRemaining -= 1
    if (attemptsRemaining === 0) {
      throw new Error('Failed to generate a unique slug')
    }
    slug = slugify(input.slug || input.name + '-' + createRandomString(4))
    uniqueSlug = await isSlugUnique(slug)
  }

  return slug
}

const isSlugUnique = async (slug: string) => {
  const collisions = await db.artist.count({
    where: {
      slug,
    },
  })

  return collisions === 0
}

export const createArtist = async ({
  input,
}: {
  input: CreateArtistParams
}) => {
  const data = {
    name: input.name,
    slug: await createUniqueSlug({ slug: input.slug, name: input.name }),
    coverImage: {
      create: {
        path: input.coverImage?.mediaURL ?? 'defaults/artist.webp',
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
    members: input.userId
      ? {
          create: {
            user: { connect: { id: input.userId } },
          },
        }
      : undefined,
    contact: input.contactId ? { connect: { id: input.contactId } } : undefined,
  }

  return await db.artist.create({
    data,
  })
}

export const updateArtist: MutationResolvers['updateArtist'] = async ({
  id,
  input,
}) => {
  const hasPermission =
    hasRole('ADMIN') ||
    (hasRole('ARTIST') &&
      context.currentUser?.memberOf.some(
        (artist) => artist.id === id.toLowerCase()
      ))

  if (!hasPermission) {
    throw new ForbiddenError("You can't do that")
  }

  const { contactId } = await db.artist.findUnique({
    where: { id },
  })

  let contact

  if (contactId) {
    contact = await updateContactRecord({
      id: contactId,
      input: {
        email: input.email,
      },
    })
  } else {
    contact = await createContact({
      email: input.email,
      type: 'ARTIST',
    })
  }

  delete input.email

  const artist = await db.artist.update({
    where: { id },
    data: {
      ...input,
      contact: contact ? { connect: { id: contact.id } } : undefined,
    },
  })

  return artist
}

export const deleteArtist: MutationResolvers['deleteArtist'] = async ({
  id,
}) => {
  // `deletedAt: null` here and on the songs below is what makes this safe to
  // run twice. Without it a second call re-stamps deletedAt to today —
  // destroying the record of when the artist was actually deleted — and runs
  // the slug through releaseSlug again, so `blue-deleted-a1b2c3` becomes
  // `blue-deleted-a1b2c3-deleted-x9y8z7`. A retry after a partial failure is
  // the ordinary way to reach that.
  const artist = await db.artist.findFirst({
    where: { id, deletedAt: null },
    select: { slug: true },
  })

  if (!artist) {
    return false
  }

  // Soft delete. The hard delete this replaces cascaded artist -> songs ->
  // Transaction and Entitlement, so deleting an artist erased every sale they
  // ever made along with every buyer's access. The money FKs are RESTRICT now
  // (migration 20260904130000_protect_money_rows_from_deletes), which would
  // make that hard delete fail rather than destroy the record.
  //
  // Stamp the whole tree in one transaction, because that is what the cascade
  // did; every read path filters `deletedAt: null`, so the artist and their
  // catalogue disappear exactly as before. The slug is released so the name can
  // be reused, which deleting used to allow.
  const deletedAt = new Date()
  const songs = await db.song.findMany({
    where: { artistId: id, deletedAt: null },
    select: { id: true, slug: true },
  })
  const songIds = songs.map((s) => s.id)

  await db.$transaction([
    db.track.updateMany({
      where: { songId: { in: songIds }, deletedAt: null },
      data: { deletedAt },
    }),
    db.post.updateMany({
      where: {
        OR: [{ songId: { in: songIds } }, { artistId: id }],
        deletedAt: null,
      },
      data: { deletedAt },
    }),
    // Song slugs are globally unique, so each child releases its own — the same
    // reason deleteSong does. One updateMany can't rewrite them to different
    // values, hence the per-song update.
    ...songs.map((s) =>
      db.song.update({
        where: { id: s.id },
        data: { deletedAt, slug: releaseSlug(s.slug) },
      })
    ),
    // The hard delete cascaded through ArtistMember. Leaving memberships live
    // keeps the deleted artist in every member's `memberOf` (getCurrentUser
    // filters the membership's own deletedAt, not the artist's) while
    // adminGetArtists hides it — so the web Projects page renders neither the
    // artist nor its empty-state recovery, just nothing.
    db.artistMember.updateMany({
      where: { artistId: id, deletedAt: null },
      data: { deletedAt },
    }),
    db.artist.update({
      where: { id },
      data: { deletedAt, slug: releaseSlug(artist.slug) },
    }),
  ])

  // deleteSong, deletePost and deleteTrack each archive their Knock messages
  // after stamping. This resolver stamps the whole tree at once and archived
  // nothing, so every "new track" and "new post" message for the deleted
  // artist stayed live in What's New — each one deep-linking into a gallery
  // that every read path now hides.
  //
  // Queued per song, and this is the case that most needs it: inline, a
  // catalogue of N songs meant N sequential archives of up to 50 Knock pages
  // apiece, all inside the mutation. The stamping above is what the artist is
  // waiting on. Each job is independent and idempotent, so one Knock blip
  // retries alone rather than stalling the rest.
  //
  // Concurrently, not in sequence. Each enqueue is capped at ENQUEUE_TIMEOUT_MS
  // (1s) rather than failing instantly, so a black-holed Redis charged an
  // awaited loop that deadline once PER SONG: a 30-song catalogue held the
  // mutation open ~30s after its transaction had already committed, and the
  // artist saw a timeout on a delete that had in fact succeeded. Fanning them
  // out bounds the whole batch at one deadline. `enqueueThirdPartyJob` never
  // throws, so this cannot reject.
  await Promise.all(
    songIds.map((songId) =>
      enqueueThirdPartyJob({ name: 'archiveFeedEvents', data: { songId } })
    )
  )

  return true
}

export const setProfileMedia: MutationResolvers['setCoverMedia'] = async ({
  id,
  slug,
  input,
}) => {
  if (!id && !slug) {
    throw new Error(`You must provide either an id or a slug`)
  }
  const artist = await db.artist.findUnique({
    where: { id, slug },
    select: { id: true },
  })

  const hasPermission =
    hasRole('ADMIN') ||
    (hasRole('ARTIST') &&
      context.currentUser?.memberOf.some(
        ({ id }) => id === artist?.id?.toLowerCase()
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

  return await db.artist.update({
    where: { id: artist.id },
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

export const bootstrapArtist = async (input) => {
  // return if user already has an artist (nothing is created this call — the caller's rollback
  // must then be a no-op, so a pre-existing artist is never deleted)
  if (await getArtistByMemberPhone(input.phone)) {
    return null
  }

  const parsedPhoneNumber = parsePhoneNumber(input.phone, 'US')

  // The row is written inline — the artist FK needs it — and nothing else
  // happens here. The CRM sync is queued below, after the artist exists, so
  // signup never waits on a marketing service.
  const contact = await db.contact.create({
    data: {
      firstName: input.firstName,
      lastName: input.lastName,
      company: input.company,
      title: input.title,
      email: input.email,
      phone: parsedPhoneNumber.number,
      country: input.country,
      street: input.street,
      city: input.city,
      state: input.state,
      zip: input.zip,
      type: 'ARTIST',
    },
  })

  const artist = await createArtist({
    input: {
      name: input.artist,
      userId: input.userId,
      contactId: contact.id,
    },
  })

  // Best-effort CRM sync, off the request path (worker; see
  // contacts.syncArtistContact). enqueueThirdPartyJob never throws, so an
  // enqueue failure cannot reject the signup.
  await enqueueThirdPartyJob({
    name: 'syncArtistContact',
    data: {
      contactId: contact.id,
      artistName: input.artist,
      deepLink: `https://${process.env.APP_DOMAIN}/${artist.slug}`,
    },
  })

  // The artist now exists, so the user-has-an-artist invariant holds. The
  // remaining step is best-effort: a transient failure seeding a default song
  // must not fail the signup. Log and move on.
  try {
    await adminCreateSong({
      artistId: artist.id,
      input: {
        title:
          input.songs || `Untitled ${dayjs().format('YYYY-MM-DD-HH-mm-s')}`,
      },
    })
  } catch (error) {
    captureException(error)
  }

  // Report what this call created so a failed signup can roll it back precisely.
  return { artistId: artist.id, contactId: contact.id }
}

export const rollbackArtistBootstrap = async (
  created: { artistId: string; contactId: string } | null
) => {
  // Compensating cleanup when a signup fails after bootstrapArtist ran. Deletes exactly what this
  // bootstrap created — the Artist (which cascades ArtistMember + Song) and then its Contact — so
  // a retry's createCode phone guard doesn't see the half-provisioned artist. `created` is null
  // when the bootstrap short-circuited on an existing artist, so pre-existing records are never
  // touched. Order matters: the Artist holds the contactId FK, so it must be deleted first.
  if (!created) return
  await db.artist.delete({ where: { id: created.artistId } })
  await db.contact.delete({ where: { id: created.contactId } })
}

export const getArtistByMemberPhone = async (phone: string) => {
  const user = await db.user.findFirst({
    where: {
      phone,
    },
    include: {
      memberOf: {
        include: {
          artist: true,
        },
      },
    },
  })

  return user?.memberOf?.[0]?.artist
}

export const Artist = {
  songs: async (
    { slug, limit },
    { root }: ResolverArgs<ReturnType<typeof artist>>
  ) => songs({ artistId: root.id, slug, limit }),
  songsV2: async (
    { first, after },
    { root, ...rest }: ResolverArgs<ReturnType<typeof artist>>
  ) => songsV2({ artistId: root.id, first, after }, rest),
  // Roots are the Prisma rows the query resolvers return, so type them as the
  // model — the codegen'd GraphQL type has no FK scalars like coverImageId.
  coverImage: async (_obj, { root }: { root: PrismaArtist }) =>
    root.coverImageId ? loaders().image.load(root.coverImageId) : null,
  coverVideo: async (_obj, { root }: { root: PrismaArtist }) =>
    root.coverVideoId ? loaders().video.load(root.coverVideoId) : null,
  isFollowing: async (
    _obj,
    { root }: ResolverArgs<ReturnType<typeof artist>>
  ) => loaders().isFollowingArtist(root.id),
  feed: async ({ first, after }, { root, ...rest }) => {
    return projectFeedEvents({ artistId: root.id, first, after }, rest)
  },
  members: async (_obj, { root }: ResolverArgs<ReturnType<typeof artist>>) => {
    const hasPermission =
      hasRole('ADMIN') ||
      (hasRole('ARTIST') &&
        context.currentUser?.memberOf.some(
          ({ id }) => id === root.id.toLowerCase()
        ))

    if (!hasPermission) {
      return null
    }

    const artistMembers = await db.artistMember.findMany({
      where: {
        artistId: root.id,
        deletedAt: null,
      },
      include: {
        user: true,
      },
    })

    return artistMembers.map((am) => am.user)
  },
  contact: async (_obj, { root }: ResolverArgs<ReturnType<typeof artist>>) => {
    const hasPermission =
      hasRole('ADMIN') ||
      (hasRole('ARTIST') &&
        context.currentUser?.memberOf.some(
          ({ id }) => id === root.id.toLowerCase()
        ))

    if (!hasPermission) {
      return null
    }

    if (!root.contactId) {
      return null
    }

    return db.contact.findFirst({
      where: {
        id: root.contactId,
      },
    })
  },
}
