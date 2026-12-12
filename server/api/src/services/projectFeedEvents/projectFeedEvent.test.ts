import { db } from 'src/lib/db'
import knock from 'src/lib/knock'
import { Post } from 'src/services/posts/posts'

import {
  ProjectFeedEvent,
  notifyProjectFeedEvent,
  projectFeedEvents,
} from './projectFeedEvent'
import type { StandardScenario } from './projectFeedEvent.scenarios'

// Knock is a network call. Mocking only this module leaves the real db in
// place, so these stay scenario-backed.
jest.mock('src/lib/knock', () => ({
  __esModule: true,
  default: { workflows: { trigger: jest.fn() } },
}))

// createProjectFeedEvent enqueues onto the ThirdParty queue; these tests call
// the worker-side handler directly, so stub the enqueue seam (no Redis).
jest.mock('src/lib/jobs', () => ({
  enqueueThirdPartyJob: jest.fn(async () => true),
}))

const trigger = knock.workflows.trigger as jest.Mock

beforeEach(() => {
  jest.clearAllMocks()
  process.env.KNOCK_API_KEY = 'sk_test_unit'
})

const makeEvent = (scenario: StandardScenario, postId?: string) =>
  db.projectFeedEvent.create({
    data: {
      user: { connect: { id: scenario.user.one.id } },
      artist: { connect: { id: scenario.artist.one.id } },
      song: { connect: { id: scenario.song.one.id } },
      post: { connect: { id: postId ?? scenario.post.one.id } },
      eventType: 'CREATE',
    },
  })

const payloadFor = async (scenario: StandardScenario, postId: string) => {
  const event = await makeEvent(scenario, postId)
  await notifyProjectFeedEvent({ projectFeedEventId: event.id })
  return trigger.mock.calls[0][1]
}

// The worker-side half of the publish fan-out: rebuild the Knock payload from
// the event id (all fresh DB reads) and trigger the workflow. This is the
// coverage that used to live in posts/tracks refreshStatus tests when the
// trigger ran inline.
describe('projectFeedEvents.notifyProjectFeedEvent', () => {
  scenario(
    'rebuilds the payload from the DB and triggers Knock',
    async (scenario: StandardScenario) => {
      const event = await makeEvent(scenario)

      await notifyProjectFeedEvent({ projectFeedEventId: event.id })

      expect(trigger).toHaveBeenCalledTimes(1)
      const [workflow, payload] = trigger.mock.calls[0]
      expect(workflow).toEqual('project-updates')
      expect(payload.actor).toEqual(scenario.user.one.id)
      // artistId is how the app filters the What's New feed per artist.
      expect(payload.data.artistId).toEqual(scenario.artist.one.id)
      expect(payload.data.songTitle).toEqual('Feed Song')
      expect(payload.data.artistName).toEqual('Feed Artist')
      expect(payload.data.title).toEqual('Fresh post')
      expect(payload.data.caption).toEqual('hot off the press')
      // No media attached in this scenario — nullable fields must be sent as
      // explicit nulls/zero, not crash the payload build.
      expect(payload.data.previewImage).toBeNull()
      expect(payload.data.mediaCount).toEqual(0)
      expect(payload.data.songCoverImage).toBeNull()
      expect(payload.data.artistCoverImage).toBeNull()
    }
  )

  // A Knock message is a permanent record and is never re-read from our database, so a media path
  // that goes into one is handed out for as long as the message exists, to everyone the
  // notification reaches, with no entitlement check ever running again.
  scenario(
    'sends no preview image for a paid post',
    async (scenario: StandardScenario) => {
      const payload = await payloadFor(scenario, scenario.post.paid.id)

      // The client falls back to songCoverImage, which is cover art and public by nature.
      expect(payload.data.previewImage).toBeNull()
      // The event itself still goes out — the notification is the shop window.
      expect(payload.data.title).toEqual('Paid post')
    }
  )

  scenario(
    'sends no preview image for a FREE post either',
    async (scenario: StandardScenario) => {
      // The one that is easy to get wrong. `updatePost` lets an artist flip this post to PAID
      // tomorrow, and by then its media path has already shipped to every follower in a record
      // that cannot be recalled — archiving hides a Knock message from the feed, it does not
      // revoke the payload. So the rule is about what a path might BECOME.
      const payload = await payloadFor(scenario, scenario.post.freeWithMedia.id)

      expect(payload.data.previewImage).toBeNull()
      expect(payload.data.title).toEqual('Free post with media')
    }
  )

  scenario(
    'skips quietly when the event row is gone (content deleted after publish)',
    async (scenario: StandardScenario) => {
      const event = await makeEvent(scenario)
      await db.projectFeedEvent.delete({ where: { id: event.id } })

      await notifyProjectFeedEvent({ projectFeedEventId: event.id })

      expect(trigger).not.toHaveBeenCalled()
    }
  )

  scenario('does nothing when KNOCK_API_KEY is empty', async (scenario: StandardScenario) => {
    process.env.KNOCK_API_KEY = ''
    const event = await makeEvent(scenario)

    await notifyProjectFeedEvent({ projectFeedEventId: event.id })

    expect(trigger).not.toHaveBeenCalled()
  })

  // The delete/notify race. Deletes are soft, and they leave the
  // ProjectFeedEvent behind, so the previous "is the event row still there?"
  // check passed for deleted content: a notifier that had already read its
  // event could finish after the delete's archive job and put a live What's New
  // entry back, pointing at a post nothing renders any more.
  scenario(
    'skips a soft-deleted post rather than re-advertising deleted content',
    async (scenario: StandardScenario) => {
      const event = await makeEvent(scenario)
      await db.post.update({
        where: { id: scenario.post.one.id },
        data: { deletedAt: new Date() },
      })

      await notifyProjectFeedEvent({ projectFeedEventId: event.id })

      expect(trigger).not.toHaveBeenCalled()
    }
  )

  // Same race one level up. deleteArtist stamps the whole tree in a single
  // transaction, so the song carries deletedAt even though the artist was the
  // thing deleted — checking the song is what covers both.
  scenario('skips a soft-deleted song', async (scenario: StandardScenario) => {
    const event = await makeEvent(scenario)
    await db.song.update({
      where: { id: scenario.song.one.id },
      data: { deletedAt: new Date() },
    })

    await notifyProjectFeedEvent({ projectFeedEventId: event.id })

    expect(trigger).not.toHaveBeenCalled()
  })
})

// The read half.
//
// Honest about what each of these proves. Only the first FAILS against the
// unordered resolver — that is the user-visible defect, the feed not being
// chronological. The two paging tests pass either way on a freshly-reset test
// database: three sequential inserts with no updates leave heap order stable,
// so a cursor walk agrees with a full read under any consistent order.
//
// They are kept as contract guards rather than proofs. What they pin is that
// the cursor and the sort key stay compatible — a later change that ordered by
// a non-unique column with no tiebreaker, or moved the cursor off `id`, breaks
// the walk here rather than in someone's feed.
describe('projectFeedEvents ordering and paging', () => {
  // Distinct timestamps, inserted out of order on purpose: heap order would
  // hand these back in insertion order, which is neither newest-first nor
  // stable, so a test that inserted in the desired order would pass either way.
  const at = (iso: string, scenario: StandardScenario) =>
    db.projectFeedEvent.create({
      data: {
        user: { connect: { id: scenario.user.one.id } },
        artist: { connect: { id: scenario.artist.one.id } },
        song: { connect: { id: scenario.song.one.id } },
        eventType: 'CREATE',
        updatedAt: new Date(iso),
      },
    })

  const page = async (first: number, after?: string) =>
    projectFeedEvents(
      { artistId: undefined, songId: undefined, first, after },
      // resolveInfo is optional for findManyPaginated — absent, the relay
      // helper returns the full result (edges/pageInfo/totalCount). Same stub
      // the postsV2 tests use.
      { info: undefined as never }
    )

  scenario(
    'returns newest first, not insertion order',
    async (scenario: StandardScenario) => {
      const middle = await at('2024-02-02T00:00:00.000Z', scenario)
      const oldest = await at('2024-01-01T00:00:00.000Z', scenario)
      const newest = await at('2024-03-03T00:00:00.000Z', scenario)

      const result = await page(10)
      const ids = result.edges.map((e) => e.node.id)

      expect(ids).toEqual([newest.id, middle.id, oldest.id])
    }
  )

  // Two pages of one must cover two DIFFERENT rows, and the walk must agree
  // with reading the list in one go.
  scenario(
    'pages without repeating or skipping a row',
    async (scenario: StandardScenario) => {
      await at('2024-02-02T00:00:00.000Z', scenario)
      await at('2024-01-01T00:00:00.000Z', scenario)
      await at('2024-03-03T00:00:00.000Z', scenario)

      const first = await page(1)
      const second = await page(1, first.pageInfo.endCursor)
      const third = await page(1, second.pageInfo.endCursor)

      const walked = [first, second, third].map((p) => p.edges[0].node.id)
      expect(new Set(walked).size).toEqual(3)

      // And the walk agrees with reading the whole list in one go.
      const all = await page(10)
      expect(walked).toEqual(all.edges.map((e) => e.node.id))
    }
  )

  // Why `id` is in the orderBy. This does NOT reproduce a failure without it —
  // three rows sort deterministically at this size, and I checked. The
  // tiebreaker is there on the documented rule that Prisma cursor pagination
  // needs a total order, and `updatedAt` is not unique; at scale, ties ordered
  // arbitrarily per query are the paging bug again, rarer and near-impossible
  // to reproduce on demand. This test pins the intent so the pair is not
  // "simplified" back to one key.
  scenario(
    'stays stable when timestamps collide',
    async (scenario: StandardScenario) => {
      const same = '2024-04-04T00:00:00.000Z'
      await at(same, scenario)
      await at(same, scenario)
      await at(same, scenario)

      const all = await page(10)
      const expected = all.edges.map((e) => e.node.id)

      const walked: string[] = []
      let cursor: string | undefined
      for (let i = 0; i < 3; i++) {
        const p = await page(1, cursor)
        walked.push(p.edges[0].node.id)
        cursor = p.pageInfo.endCursor
      }

      expect(walked).toEqual(expected)
    }
  )
})

// The hole this closes. `Artist.feed` is @skipAuth and ProjectFeedEvent.post is the one route to a
// Post that does not pass through the entitlement filters in posts.ts — and the iOS feed selects
// `post { images { path } videos { path } }`. So every paid post's media was readable by anyone
// with the artist's slug, signed or not. Signing paid URLs is pointless while a public route
// hands out fresh ones, which is why this lands in the same change.
describe('ProjectFeedEvent media gating', () => {
  // Only the two fields the guard reads. `as never` because CurrentUser is the full decoded
  // identity — roles, memberOf, the lot — and building one here would say nothing extra about
  // what is being tested.
  const entitled = (sets: {
    songs?: string[]
    posts?: string[]
    tracks?: string[]
  }) =>
    ({
      id: '00000000-0000-0000-0000-0000000000ff',
      entitlements: {
        songs: new Set(sets.songs ?? []),
        posts: new Set(sets.posts ?? []),
        tracks: new Set(sets.tracks ?? []),
      },
    } as never)

  const postFor = (postId: string) =>
    ProjectFeedEvent.post(null, { root: { postId } } as never)

  // What the client actually receives. The guard works by handing `Post.images` an empty array
  // instead of nothing: `root.images ?? images({ postId })` short-circuits on `[]` and falls
  // through on `undefined`, so asserting on the composed result is the only way to tell a blanked
  // post from an untouched one.
  const mediaOf = async (post: unknown) => ({
    images: (await Post.images(null, { root: post })).map((i) => i.path),
    videos: (await Post.videos(null, { root: post })).map((v) => v.path),
  })

  scenario(
    "hides a paid post's media from an anonymous caller",
    async (scenario: StandardScenario) => {
      mockCurrentUser(null)

      const result = await postFor(scenario.post.paid.id)

      // The event still shows — caption, tier and requiresEntitlement are the shop window.
      expect(result.caption).toEqual('behind the paywall')
      // What is for sale does not.
      expect(await mediaOf(result)).toEqual({ images: [], videos: [] })
    }
  )

  scenario(
    'hides it from a signed-in caller who has not bought it',
    async (scenario: StandardScenario) => {
      // @requireAuth would have passed this person, which is exactly the bug class §2 of the
      // paywall doc warns about — and this route does not even have @requireAuth.
      mockCurrentUser(entitled({}))

      const result = await postFor(scenario.post.paid.id)

      expect(await mediaOf(result)).toEqual({ images: [], videos: [] })
    }
  )

  scenario(
    'gives the media to someone who bought the post',
    async (scenario: StandardScenario) => {
      mockCurrentUser(entitled({ posts: [scenario.post.paid.id] }))

      const result = await postFor(scenario.post.paid.id)

      expect(await mediaOf(result)).toEqual({
        images: ['paid/photo.jpg'],
        videos: ['paid/playlist.m3u8'],
      })
    }
  )

  scenario(
    'gives the media to someone who bought the SONG',
    async (scenario: StandardScenario) => {
      // A song purchase writes ONE song-level entitlement and no per-post rows. Checking only
      // the post id would lock every song-buyer out of what they paid for.
      mockCurrentUser(entitled({ songs: [scenario.song.one.id] }))

      const result = await postFor(scenario.post.paid.id)

      expect((await mediaOf(result)).images).toEqual(['paid/photo.jpg'])
    }
  )

  scenario(
    'leaves a free post untouched',
    async (scenario: StandardScenario) => {
      mockCurrentUser(null)

      const result = await postFor(scenario.post.freeWithMedia.id)

      // Nothing to gate, and the media must still resolve through the normal fetch rather than
      // being blanked — the guard returns the row unmodified so `Post.images` does its own read.
      expect((await mediaOf(result)).images).toEqual(['free/photo.jpg'])
      expect(result.caption).toEqual('free and visible')
    }
  )

  scenario(
    "keeps a paid track's audio null for a caller who has not bought it",
    async (scenario: StandardScenario) => {
      mockCurrentUser(null)

      const result = await ProjectFeedEvent.track(null, {
        root: { trackId: scenario.track.paid.id },
      } as never)

      expect(result.title).toEqual('Paid master')
      expect(result.audio).toBeNull()
    }
  )
})
