import type { QueryResolvers } from 'types/graphql'

import type { ResolverArgs } from '@redwoodjs/graphql-server'

import { db } from 'src/lib/db'
import { enqueueThirdPartyJob } from 'src/lib/jobs'
import knock from 'src/lib/knock'
import { artist } from 'src/services/artists/artists'
import { post } from 'src/services/posts/posts'
import { song } from 'src/services/songs/songs'
import { track } from 'src/services/tracks/tracks'

export const projectFeedEvents: QueryResolvers['projectFeedEvents'] = async (
  { artistId, songId, first, after },
  { info: resolveInfo }
) => {
  return db.projectFeedEvent.findManyPaginated(
    {
      where: {
        artistId,
        songId,
        // ProjectFeedEvent has no deletedAt of its own; its FKs were
        // `onDelete: Cascade`, so a hard delete took its events with it. Once
        // deleting a song became a soft delete the events stayed, pointing at
        // a song that `song()` now returns null for — against `song: Song!` in
        // the SDL. A single non-null violation propagates up the chain
        // Song! -> ProjectFeedEvent! -> [ProjectFeedEventEdge!]! ->
        // ProjectFeedEventConnection! to Artist, so one deleted song took out
        // the whole artist page's feed, for anonymous visitors included.
        //
        // Filtering rather than deleting the rows: it fixes every caller at
        // once instead of each delete path in turn, and it is reversible.
        // Restoring the song brings its history back, which a cascade never
        // could.
        song: { deletedAt: null },
        artist: { deletedAt: null },
      },
      // A feed is reverse-chronological, and — less obviously — a cursor
      // connection is only correct over a TOTAL order. Postgres guarantees no
      // row order without ORDER BY, so without this the resolver returned rows
      // in heap order and `after` meant "everything following an undefined
      // position": page 2 could repeat or skip rows against page 1.
      //
      // `updatedAt` rather than a creation column because the model has no
      // createdAt. That is safe here specifically: `create` is the only write
      // to this table, so @updatedAt never fires and the value is the insert
      // time. Should anything ever update a feed event, it would jump to the
      // top mid-pagination and this comment is the warning.
      //
      // `id` breaks ties. Two events sharing a timestamp would otherwise order
      // arbitrarily between pages, which is the same defect in miniature; id is
      // unique, so the pair is a total order and the cursor is stable.
      //
      // The schema already carries @@index([artistId, updatedAt]) and
      // @@index([songId, updatedAt]) — built for this ordering, unused until
      // now — so both filters sort from the index rather than the heap.
      orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
    },
    { first, after },
    resolveInfo
  )
}

// Inline half of the publish fan-out: the DB writes that belong to the user
// action (the event row the projectFeedEvents query reads, plus the freshness
// bumps). The Knock notification — a third-party HTTP call that used to run
// here, synchronously on the upload-callback path — is enqueued to the
// ThirdParty queue and delivered by notifyProjectFeedEvent on the worker.
export const createProjectFeedEvent = async ({ post, track }) => {
  if (!post?.songId && !track?.songId) {
    throw new Error('post or track is required')
  }

  const userId = context.currentUser?.id ?? post?.userId ?? track?.userId
  if (!userId) {
    throw new Error('user is required')
  }

  const songId = post?.songId ?? track?.songId
  const song = await db.song.findUnique({
    where: {
      id: songId,
    },
    select: { id: true, artistId: true },
  })

  // update the updatedAt fields on artist and song
  await db.song.update({
    where: {
      id: song.id,
    },
    data: {
      updatedAt: new Date(),
      artist: {
        update: {
          updatedAt: new Date(),
        },
      },
    },
  })

  const event = await db.projectFeedEvent.create({
    data: {
      user: { connect: { id: userId } },
      artist: { connect: { id: song.artistId } },
      song: { connect: { id: song.id } },
      post: post?.id ? { connect: { id: post.id } } : undefined,
      track: track?.id ? { connect: { id: track.id } } : undefined,
      eventType: 'CREATE',
    },
  })

  await enqueueThirdPartyJob({
    name: 'notifyProjectFeedEvent',
    data: { projectFeedEventId: event.id },
  })

  return event
}

// Worker half of the publish fan-out (ThirdParty queue): rebuild the Knock
// payload from the event id and trigger the workflow. Everything is re-read
// from the DB so the job data stays a single id and a retry always sends
// current truth.
//
// Idempotency: safe to re-run in the failure cases that matter (a retry after
// a failed trigger just sends the notification that never went out). The one
// duplicate window — the trigger succeeds but the worker dies before marking
// the job complete — costs an extra feed entry, which the app tolerates.
//
// If the event row is gone by the time the job runs, the content was deleted
// right after publish; there is nothing to advertise, so skip.
//
// Every read below filters `deletedAt: null`, and that is load-bearing rather
// than tidiness. Deletes are SOFT: the post/track row survives, and so does its
// ProjectFeedEvent, so `findUnique` happily returns content that every read path
// now hides (there is no global soft-delete filter on the client — the only
// `$extends` in src/lib/db is a query counter). With the worker running five
// jobs at once, a notifier that had already read its event could otherwise
// finish AFTER the delete's archive job and hand members a fresh What's New
// entry pointing at content that is gone. Re-reading the deletion state here,
// immediately before the trigger, is what closes that.
//
// It narrows the window rather than eliminating it — a delete landing in the
// milliseconds between these reads and the trigger still slips through. The
// airtight version is a durable deletion/notification handshake, which is a lot
// of machinery for a race whose losing outcome is one stale feed row.
export const notifyProjectFeedEvent = async ({
  projectFeedEventId,
}: {
  projectFeedEventId: string
}) => {
  if (!process.env.KNOCK_API_KEY) return

  const event = await db.projectFeedEvent.findUnique({
    where: { id: projectFeedEventId },
  })
  if (!event) return

  // findFirst, not findUnique: `deletedAt` is not part of the unique selector.
  const song = await db.song.findFirst({
    where: { id: event.songId, deletedAt: null },
    include: {
      coverImage: true,
      artist: {
        include: {
          coverImage: true,
        },
      },
    },
  })
  // Covers a deleted artist too — deleteArtist stamps the whole tree, songs
  // included, in one transaction.
  if (!song) return

  const post = event.postId
    ? await db.post.findFirst({ where: { id: event.postId, deletedAt: null } })
    : null
  const track = event.trackId
    ? await db.track.findFirst({
        where: { id: event.trackId, deletedAt: null },
      })
    : null

  // The event NAMES a post or track but the live row is gone, so it was deleted
  // between publish and now. Skip rather than carry on: the payload below falls
  // back through `post?.title ?? track?.title`, which would otherwise send a
  // titleless notification for deleted content instead of sending nothing.
  if ((event.postId && !post) || (event.trackId && !track)) return

  let mediaCount = 0
  if (post) {
    mediaCount += await db.image.count({ where: { postId: post.id } })
    mediaCount += await db.video.count({ where: { postId: post.id } })
  } else if (track) {
    mediaCount += await db.audio.count({ where: { trackId: track.id } })
  }

  // No post media in the payload, for any tier.
  //
  // A Knock message is a permanent record. It is never re-read from our database when the client
  // renders What's New, and archiving only excludes it from the app's feed — the payload stays
  // retrievable — so whatever goes in here is handed out for as long as the message exists, with
  // no entitlement check ever running again.
  //
  // FREE is not a safe exception, which is the part that is easy to miss. `updatePost` lets an
  // artist flip a post to PAID afterwards, and by then the free post's notification has already
  // shipped its media path to every follower, permanently. So the rule is about what a path MIGHT
  // become, not what it is at send time: a permanent record never holds a raw media path, nor an
  // expiring signed URL.
  //
  // The client already falls back to `songCoverImage` (`payload.previewImage ??
  // payload.songCoverImage` in WhatsNewItemView), which is cover art and public by nature, so
  // every card still has an image. If per-post thumbnails come back, they have to be a media id
  // resolved at render time, or a deliberately public derivative — not the original.
  const previewImage = null

  await knock.workflows.trigger('project-updates', {
    recipients: [process.env.KNOCK_FEED_USER_ID],
    actor: event.userId,
    data: {
      ...event,
      songTitle: song.title,
      songSlug: song.slug,
      // Optional chaining, not a bare dereference. Song.coverImage and
      // Artist.coverImage are both nullable — a song or artist with no cover
      // image must not throw and drop the notification.
      songCoverImage: song.coverImage?.path ?? null,
      artistName: song.artist?.name ?? null,
      artistSlug: song.artist?.slug ?? null,
      artistCoverImage: song.artist?.coverImage?.path ?? null,
      title: post?.title ?? track?.title,
      caption: post?.caption ?? track?.caption,
      previewImage,
      mediaCount,
    },
  })
}

/**
 * Can the caller have this item's MEDIA, as opposed to the fact that it exists?
 *
 * The rule from docs/paywall-and-entitlements.md §1, both halves: a song purchase grants a
 * song-level entitlement and no per-item rows, so checking only the item locks song-buyers out of
 * what they paid for; checking only the song locks out à-la-carte buyers.
 */
const entitledTo = ({
  tier,
  id,
  songId,
}: {
  tier: string
  id: string
  songId: string | null
}) => {
  if (tier === 'FREE') return true

  const entitlements = context.currentUser?.entitlements
  if (!entitlements) return false

  return (
    (!!songId && entitlements.songs.has(songId)) ||
    entitlements.posts.has(id) ||
    entitlements.tracks.has(id)
  )
}

export const ProjectFeedEvent = {
  artist: async (
    _obj,
    { root }: ResolverArgs<ReturnType<typeof createProjectFeedEvent>>
  ) => artist({ id: root.artistId }),
  song: async (
    _obj,
    { root }: ResolverArgs<ReturnType<typeof createProjectFeedEvent>>
  ) => song({ id: root.songId }),
  // `Artist.feed` is @skipAuth, and this is the one route to a Post that does not go through the
  // entitlement filters in posts.ts — `post({ id })` reads by primary key and returns whatever it
  // finds. The iOS feed selects `post { images { path } videos { path } }`, so until this guard
  // every paid post's media was readable by an anonymous caller: the paywall the read lanes
  // enforce did not exist on this path at all.
  //
  // The EVENT still shows. Someone browsing an artist page should see that a new post landed, its
  // caption, its tier and `requiresEntitlement` — that is the shop window, and it is what makes
  // the feed worth having. What they do not get is the thing being sold. Empty arrays rather than
  // a null post, because `Post.images` reads `root.images ?? images({ postId })` and an empty
  // array short-circuits that fetch; a missing key would fall through and re-leak.
  post: async (
    _obj,
    { root }: ResolverArgs<ReturnType<typeof createProjectFeedEvent>>
  ) => {
    if (!root.postId) return null

    const p = await post({ id: root.postId })
    if (!p) return null

    return entitledTo(p)
      ? p
      : { ...p, images: [], videos: [], image: null, video: null }
  },
  // Paid audio does not leak here today only by accident: `track({ id })` does not include its
  // audio, so `Track.audio` resolves from a root that has no such key and answers null. One
  // `include: { audio: true }` added for an unrelated reason would turn that into the same hole
  // the post branch above just closed, so make it deliberate instead of lucky.
  track: async (
    _obj,
    { root }: ResolverArgs<ReturnType<typeof createProjectFeedEvent>>
  ) => {
    if (!root.trackId) return null

    const t = await track({ id: root.trackId })
    if (!t) return null

    return entitledTo(t) ? t : { ...t, audio: null }
  },
}
