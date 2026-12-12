import type { Track as PrismaTrack } from '@prisma/client'
import type { QueryResolvers, MutationResolvers } from 'types/graphql'

import { ForbiddenError, UserInputError } from '@redwoodjs/graphql-server'
import type { ResolverArgs } from '@redwoodjs/graphql-server'

import { hasRole } from 'src/lib/auth'
import { clampTake, db } from 'src/lib/db'
import { enqueueThirdPartyJob } from 'src/lib/jobs'
import { loaders } from 'src/lib/loaders'
import { assertSellablePrice } from 'src/lib/offer'
import Sentry from 'src/lib/sentry'
import { createProjectFeedEvent } from 'src/services/projectFeedEvents/projectFeedEvent'
import { uploads } from 'src/services/uploads/uploads'

const _tracks: QueryResolvers['tracks'] = async ({ songId }) => {
  // Batched and cached per request: sibling songs resolve in one findMany, and
  // `tracks`/`premiumTracks` on the same song share one fetch instead of
  // running the identical query twice. The query itself lives in
  // src/lib/loaders.ts.
  return loaders().tracksBySong.load(songId)
}

export const adminGetTracks: QueryResolvers['tracks'] = async ({ songId }) => {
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

  return _tracks({ songId })
}

export const tracks: QueryResolvers['tracks'] = async ({ songId, limit }) => {
  const tracks = await _tracks({ songId })
  const visible = tracks.filter(
    (t) =>
      t.audio &&
      (t.tier === 'FREE' || context.currentUser?.entitlements.tracks.has(t.id))
  )
  // Bound the payload AFTER entitlement filtering — `limit: 3` means "3 tracks
  // the user can see". A slice over the loader's per-song result rather than a
  // query `take`: the loader still fetches every row in ONE batched findMany,
  // and the win the iOS feed needs is response/decode size, not DB rows.
  // Omitted = all rows, exactly the pre-limit behavior.
  return limit == null ? visible : visible.slice(0, clampTake(limit))
}

export const premiumTracks: QueryResolvers['tracks'] = async ({
  songId,
  limit,
}) => {
  const tracks = await _tracks({ songId })
  // Only return paid tracks the current user is entitled to — either by owning
  // the parent song (a song purchase grants a song-level entitlement, not
  // per-track ones) or by purchasing the track directly. @requireAuth alone
  // would expose paid audio to any signed-in, non-purchasing user via the
  // @skipAuth song preview.
  const ownsSong = !!context.currentUser?.entitlements.songs.has(songId)
  const visible = tracks.filter(
    (t) =>
      t.tier === 'PAID' &&
      (ownsSong || !!context.currentUser?.entitlements.tracks.has(t.id))
  )
  // Applied after the premium filter — see `tracks` above for the reasoning.
  return limit == null ? visible : visible.slice(0, clampTake(limit))
}

export const track: QueryResolvers['track'] = ({ id }) => {
  // findFirst, not findUnique: deleted tracks are soft-deleted now, and this is
  // the one read path that doesn't go through loaders().tracksBySong (which
  // filters for it). Without the filter a deleted track stays fetchable by id.
  return db.track.findFirst({
    where: { id, deletedAt: null },
  })
}

export const createTrack: MutationResolvers['createTrack'] = async ({
  songId,
  songSlug,
  input,
}) => {
  if (!songId && !songSlug) {
    throw new Error(`You must provide either a songId or songSlug`)
  }

  const song = await db.song.findUnique({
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

  // the user must be a member of the artist to post to a song
  const canPost =
    hasRole('ADMIN') ||
    (hasRole('ARTIST') &&
      context.currentUser?.memberOf.some(
        ({ id }) => id.toLowerCase() === song.artistId.toLowerCase()
      ))

  if (!canPost) {
    throw new ForbiddenError("You don't have permission to do that")
  }

  // A track created paid is a sale, so it passes the same gate updateTrack
  // applies when a track is made paid. Without it, a tier sent on create skips
  // the commerce check entirely, and a PAID track with no price breaks
  // createTransaction's amount.
  const tier = input.tier ?? 'FREE'
  if (tier !== 'FREE' && !song.artist.commerceEnabled) {
    throw new ForbiddenError('Commerce is not enabled for this artist')
  }
  if (tier === 'PAID') {
    assertSellablePrice(input.price)
  }

  const userId = context.currentUser?.id

  // Scope the upload to the current user so a track can't be created from
  // someone else's upload, and guard against a missing upload (a valid-looking
  // but nonexistent uploadId) instead of dereferencing null below.
  const upload = await db.upload.findFirst({
    where: { id: input.uploadId, userId },
    select: { filename: true },
  })

  if (!upload) {
    throw new UserInputError('Upload not found')
  }

  const track = await db.$transaction(async (tx) => {
    const track = await tx.track.create({
      data: {
        title: input.title,
        filename: upload.filename,
        caption: input.caption,
        type: input.type ?? 'MASTER',
        tier,
        price: tier === 'FREE' ? null : input.price,
        song: { connect: { id: song.id } },
        user: userId ? { connect: { id: userId } } : undefined,
      },
      include: {
        song: {
          select: {
            id: true,
            artistId: true,
          },
        },
        audio: true,
      },
    })

    // add the trackId to the relevant uploads
    await tx.upload.updateMany({
      where: {
        id: input.uploadId,
        userId: context.currentUser?.id,
      },
      data: {
        trackId: track.id,
        songId: song?.id,
      },
    })

    // also make the association if the upload has already been processed
    // (the encoding services will handle this part if not)
    await tx.audio.updateMany({
      where: {
        uploadId: input.uploadId,
      },
      data: {
        trackId: track.id,
      },
    })

    return track
  })

  try {
    await refreshStatus(track)
  } catch (error) {
    console.error(error)
    Sentry.captureException(error)
  }

  return track
}

export const updateTrack: MutationResolvers['updateTrack'] = async ({
  id,
  input,
}) => {
  const t = await db.track.findUnique({
    where: { id },
    select: {
      filename: true,
      tier: true,
      price: true,
      song: {
        select: { artist: { select: { id: true, commerceEnabled: true } } },
      },
    },
  })

  const hasPermission =
    context.currentUser?.roles === 'ADMIN' ||
    context.currentUser?.memberOf.some(
      ({ id }) => id === t?.song?.artist?.id?.toLowerCase()
    )

  if (!hasPermission) {
    throw new ForbiddenError("You can't do that")
  }

  // Gate commerce only when this edit genuinely creates or modifies paid
  // commerce while the artist has it disabled. Clients (TrackForm autosaves the
  // whole form on blur; the MX app posts similarly) resubmit unchanged
  // tier/price even on a title-only edit, so compare the requested values
  // against the stored record and block only a real change that lands on a paid
  // configuration. Benign metadata-only edits stay unblocked, and a price
  // change/clear on a paid track can't slip through to leave it priced null
  // (which breaks createTransaction's amount).
  const resultingTier = input.tier ?? t?.tier
  const tierChanged = input.tier != null && input.tier !== t?.tier
  const priceChanged =
    input.price !== undefined &&
    (input.price == null
      ? t?.price != null
      : t?.price == null || Number(input.price) !== Number(t.price))

  if (
    resultingTier !== 'FREE' &&
    (tierChanged || priceChanged) &&
    !t?.song?.artist?.commerceEnabled
  ) {
    throw new ForbiddenError('Commerce is not enabled for this artist')
  }

  if (input.tier === 'FREE') {
    input.price = null
  } else if (input.tier === 'PAID' && input.price === null) {
    input.tier = 'FREE'
  }

  // A paid track must stay buyable, so check the price the row will hold after
  // this edit. Only when the edit changes the tier or the price: a title-only
  // edit of an older track priced under the floor still saves.
  if ((tierChanged || priceChanged) && (input.tier ?? t?.tier) === 'PAID') {
    assertSellablePrice(input.price !== undefined ? input.price : t?.price)
  }

  const track = await db.track.update({
    where: { id },
    data: {
      ...input,
      title: input.title ?? t.filename ?? '',
    },
  })

  return track
}

export const deleteTrack = async ({ id }) => {
  const t = await db.track.findUnique({
    where: { id },
    select: { song: { select: { artist: { select: { id: true } } } } },
  })

  const hasPermission =
    context.currentUser?.roles === 'ADMIN' ||
    context.currentUser?.memberOf.some(
      ({ id }) => id === t?.song?.artist?.id?.toLowerCase()
    )

  if (!hasPermission) {
    throw new ForbiddenError("You can't do that")
  }

  // Soft delete, not a hard one. A hard delete used to cascade into Transaction
  // and Entitlement and erase every purchase of this track; the money FKs are
  // RESTRICT now (migration 20260904130000_protect_money_rows_from_deletes), so
  // a hard delete of a sold track would fail outright. Reads all go through
  // loaders().tracksBySong, which filters `deletedAt: null`, so the track
  // disappears for members exactly as before while the sale survives.
  await db.track.update({ where: { id }, data: { deletedAt: new Date() } })

  // The project_feed_event row is not removed by a soft delete; the Knock
  // message never was. Archive both or What's New keeps offering content that
  // is gone. Queued (never inline): the archive pages through Knock's API, and
  // the delete must not wait on — or fail with — a third party.
  await enqueueThirdPartyJob({
    name: 'archiveFeedEvents',
    data: { trackId: id },
  })
}

export const refreshStatus = async (track) => {
  const _uploads = await uploads({ trackId: track.id })

  // A track only becomes READY once every attached upload has reached a terminal state
  // (PROCESSED or FAILED). Bail while any upload is still nonterminal (PENDING/PROCESSING) —
  // otherwise a multi-asset track would flip READY after the first sibling finished while the
  // others are still encoding.
  if (_uploads.some((u) => u.status !== 'PROCESSED' && u.status !== 'FAILED')) {
    return
  }

  if (_uploads.some((u) => u.status === 'PROCESSED')) {
    // Claim the READY transition atomically. Same race as on Post: two
    // terminal upload callbacks for one track can both read a stale PENDING
    // status and both notify. Exactly one updateMany matches a row.
    // Track.songId is NOT NULL, so tracks need no song guard.
    const { count } = await db.track.updateMany({
      where: { id: track.id, status: { not: 'READY' } },
      data: { status: 'READY' },
    })
    if (count === 0) return

    // Record the event in the project update log, whatever uploaded it.
    // This used to be gated on the upload's client being the iOS Share
    // Extension, which meant anything published from the web produced no
    // Knock notification and so no What's New entry in the app — the feed
    // looked broken for every artist whose content did not arrive that way.
    try {
      await createProjectFeedEvent({ track })
    } catch (error) {
      console.error(error)
      Sentry.captureException(error)
    }
  } else if (_uploads.length > 0 && track.status !== 'FAILED') {
    // Every attached upload is terminal and none PROCESSED → all FAILED. The parent can never
    // become READY, so fail it rather than leaving it stuck PENDING forever.
    await setStatus(track, 'FAILED')
  }
}

export const setStatus = async ({ id }, status) => {
  await db.track.update({
    where: { id },
    data: { status },
  })
}

// Untyped like Artist and Song: the roots here are Prisma rows, and the
// codegen'd TrackRelationResolvers types them as the GraphQL shape (no FK
// scalars, resolver-backed fields required), which nothing can satisfy.
export const Track = {
  // One query on the FK instead of the fluent-relation pair (findUnique on the
  // track + a second query for its relation).
  song: (_obj, { root }: { root: PrismaTrack }) => {
    return db.song.findUnique({ where: { id: root.songId } })
  },
  coverImage: (_obj, { root }: { root: PrismaTrack }) => {
    return root?.coverImageId
      ? db.image.findUnique({ where: { id: root.coverImageId } })
      : null
  },
  requiresEntitlement: (
    _obj,
    { root }: ResolverArgs<ReturnType<typeof track>>
  ) => root.tier !== 'FREE',
  userHasEntitlement: (
    _obj,
    { root }: ResolverArgs<ReturnType<typeof track>>
  ) => context.currentUser?.entitlements.tracks.has(root.id),
}
