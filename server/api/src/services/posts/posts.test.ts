import { db } from 'src/lib/db'
import { enqueueThirdPartyJob } from 'src/lib/jobs'
import { createLoaders } from 'src/lib/loaders'

import {
  createPost,
  posts,
  postsV2,
  premiumPosts,
  refreshStatus,
  updatePost,
} from './posts'
import type { StandardScenario } from './posts.scenarios'

// Knock is a network call. Mocking only this module leaves the real db in
// place, so these stay scenario-backed.
jest.mock('src/lib/knock', () => ({
  __esModule: true,
  default: { workflows: { trigger: jest.fn() } },
}))

// The Knock trigger now rides the ThirdParty queue (src/lib/jobs); mock the
// enqueue seam so no Redis is needed. The worker-side payload/trigger behavior
// is covered in projectFeedEvent.test.ts.
jest.mock('src/lib/jobs', () => ({
  enqueueThirdPartyJob: jest.fn(async () => true),
}))

const enqueue = enqueueThirdPartyJob as jest.Mock

beforeEach(() => {
  jest.clearAllMocks()
  process.env.KNOCK_API_KEY = 'sk_test_unit'
})

// resolveInfo is optional for findManyPaginated — when absent, the relay
// connection helper returns the full result (edges/pageInfo/totalCount).
const titlesFrom = async (songId: string) => {
  const result = await postsV2({ songId }, { info: undefined as never })
  return result.edges.map((e) => e.node.title).sort()
}

describe('postsV2 paywall gating', () => {
  scenario(
    'anonymous users see only FREE posts',
    async (scenario: StandardScenario) => {
      mockCurrentUser(null)
      expect(await titlesFrom(scenario.song.one.id)).toEqual(['Free post'])
    }
  )

  scenario(
    'a member who bought the SONG sees its FREE and PAID posts',
    async (scenario: StandardScenario) => {
      // Regression: song purchase creates a song-level entitlement; postsV2 must
      // honor it. Before the fix this returned only ['Free post'].
      mockCurrentUser(scenario.user.owner)
      expect(await titlesFrom(scenario.song.one.id)).toEqual([
        'Free post',
        'Paid post',
      ])
    }
  )

  scenario(
    'an authenticated non-owner sees only FREE posts',
    async (scenario: StandardScenario) => {
      mockCurrentUser(scenario.user.stranger)
      expect(await titlesFrom(scenario.song.one.id)).toEqual(['Free post'])
    }
  )

  scenario(
    'a member whose song entitlement was revoked sees only FREE posts',
    async (scenario: StandardScenario) => {
      // Revoked/refunded entitlements are soft-deleted; the deletedAt: null
      // filter must exclude them, or a refunded buyer keeps paid access.
      mockCurrentUser(scenario.user.revoked)
      expect(await titlesFrom(scenario.song.one.id)).toEqual(['Free post'])
    }
  )
})

// deletePost soft-deletes now — the hard delete used to cascade the sale away
// with the post. Every other read path filtered deletedAt; this one did not, so
// a "deleted" post stayed in the paginated feed indefinitely.
describe('postsV2 excludes deleted posts', () => {
  scenario(
    'a soft-deleted free post disappears for everyone',
    async (scenario: StandardScenario) => {
      mockCurrentUser(null)
      expect(await titlesFrom(scenario.song.one.id)).toEqual(['Free post'])

      await db.post.updateMany({
        where: { songId: scenario.song.one.id, title: 'Free post' },
        data: { deletedAt: new Date() },
      })

      expect(await titlesFrom(scenario.song.one.id)).toEqual([])
    }
  )

  scenario(
    'a soft-deleted paid post disappears for the member who bought it',
    async (scenario: StandardScenario) => {
      mockCurrentUser(scenario.user.owner)

      await db.post.updateMany({
        where: { songId: scenario.song.one.id, title: 'Paid post' },
        data: { deletedAt: new Date() },
      })

      expect(await titlesFrom(scenario.song.one.id)).toEqual(['Free post'])
    }
  )
})

describe('posts/premiumPosts limit', () => {
  // Song.posts and Song.premiumPosts take an optional `limit` so the iOS feed
  // can bound its payload per song. The limit applies AFTER tier/entitlement
  // filtering — `limit: 1` means "the 1 newest post you can see", never "1 row
  // of which some get filtered away" — and an omitted limit keeps the
  // unbounded behavior every existing client relies on.
  const noEntitlements = {
    songs: new Set(),
    posts: new Set(),
    tracks: new Set(),
  }

  const stamp = (id: string, takenAt: string) =>
    db.post.update({ where: { id }, data: { takenAt: new Date(takenAt) } })

  const freePost = (songId: string, title: string, takenAt: string) =>
    db.post.create({
      data: {
        title,
        status: 'READY',
        tier: 'FREE',
        takenAt: new Date(takenAt),
        song: { connect: { id: songId } },
      },
    })

  scenario(
    'applies the limit after tier filtering, newest first',
    async (scenario: StandardScenario) => {
      // The PAID post is the newest row. If the limit sliced before the tier
      // filter, limit: 1 would take that paid row and return nothing.
      await stamp(scenario.post.paid.id, '2024-01-03T00:00:00Z')
      await stamp(scenario.post.free.id, '2024-01-02T00:00:00Z')
      await freePost(scenario.song.one.id, 'Older free', '2024-01-01T00:00:00Z')
      mockCurrentUser({
        ...scenario.user.stranger,
        entitlements: noEntitlements,
      })

      const result = await posts({ songId: scenario.song.one.id, limit: 1 })
      expect(result.map((p) => p.title)).toEqual(['Free post'])
    }
  )

  scenario(
    'free posts do not consume a premiumPosts limit',
    async (scenario: StandardScenario) => {
      // The free post is newest; the buyer still gets a paid post back from
      // premiumPosts with limit: 1 because the limit counts premium posts only.
      await stamp(scenario.post.free.id, '2024-01-03T00:00:00Z')
      await stamp(scenario.post.paid.id, '2024-01-02T00:00:00Z')
      mockCurrentUser({
        ...scenario.user.owner,
        entitlements: {
          ...noEntitlements,
          songs: new Set([scenario.song.one.id]),
        },
      })

      const result = await premiumPosts({
        songId: scenario.song.one.id,
        limit: 1,
      })
      expect(result.map((p) => p.title)).toEqual(['Paid post'])
    }
  )

  scenario(
    'an omitted limit returns every visible post, and out-of-range limits clamp',
    async (scenario: StandardScenario) => {
      await freePost(
        scenario.song.one.id,
        'Second free',
        '2024-01-01T00:00:00Z'
      )
      mockCurrentUser({
        ...scenario.user.stranger,
        entitlements: noEntitlements,
      })

      const songId = scenario.song.one.id
      expect(await posts({ songId })).toHaveLength(2) // omitted = unbounded
      expect(await posts({ songId, limit: 999 })).toHaveLength(2) // capped, not an error
      expect(await posts({ songId, limit: 0 })).toHaveLength(0)
      expect(await posts({ songId, limit: -3 })).toHaveLength(0) // floored, not take-from-the-end
    }
  )
})

const attachUpload = (
  postId: string,
  status: 'PENDING' | 'PROCESSING' | 'PROCESSED' | 'FAILED',
  client?: string
) =>
  db.upload.create({
    data: {
      filename: 'shot',
      fileExtension: 'jpg',
      contentType: 'image/jpeg',
      status,
      client,
      post: { connect: { id: postId } },
    },
  })

const statusOf = async (id: string) =>
  (await db.post.findUnique({ where: { id } }))?.status

describe('createPost authorization', () => {
  // createPost is @requireAuth with NO roles, and the artist-membership check
  // sits inside the `if (songId || songSlug)` branch. Anything that reached the
  // mutation without naming a song therefore skipped authorization entirely.
  const asArtistMember = (scenario: StandardScenario) =>
    mockCurrentUser({
      ...scenario.user.owner,
      roles: 'ARTIST',
      memberOf: [{ id: scenario.artist.one.id }],
    })

  const uploadFor = async (userId: string) =>
    db.upload.create({
      data: {
        filename: 'shot',
        fileExtension: 'jpg',
        contentType: 'image/jpeg',
        status: 'PENDING',
        user: { connect: { id: userId } },
      },
    })

  scenario(
    'refuses a post that names an artist but no song',
    async (scenario: StandardScenario) => {
      // Any signed-in user could do this for any artist — the caller here is
      // deliberately NOT a member of the artist.
      mockCurrentUser({ ...scenario.user.stranger, roles: 'FAN', memberOf: [] })
      const upload = await uploadFor(scenario.user.stranger.id)

      await expect(
        createPost({
          artistId: scenario.artist.one.id,
          input: { uploadIds: [upload.id] },
        } as never)
      ).rejects.toThrow('You must provide either a songId or songSlug')

      expect(await db.post.count({ where: { songId: null } })).toEqual(0)
    }
  )

  scenario(
    'refuses an artistId that does not own the song',
    async (scenario: StandardScenario) => {
      // Authorized for song.one's artist, but stamping the post onto another.
      const other = await db.artist.create({
        data: {
          updatedAt: new Date(),
          name: 'Other Artist',
          slug: 'other-artist-createpost',
        },
      })
      asArtistMember(scenario)
      const upload = await uploadFor(scenario.user.owner.id)

      await expect(
        createPost({
          songId: scenario.song.one.id,
          artistId: other.id,
          input: { uploadIds: [upload.id] },
        } as never)
      ).rejects.toThrow("You don't have permission to do that")

      expect(await db.post.count({ where: { artistId: other.id } })).toEqual(0)
    }
  )

  scenario(
    'accepts artistId alongside its own song, the shipped iOS share shape',
    async (scenario: StandardScenario) => {
      // ArtistShareView sends songID AND artistID together. That must keep
      // working — this is why the argument is rejected case-by-case rather
      // than removed from the schema.
      asArtistMember(scenario)
      const upload = await uploadFor(scenario.user.owner.id)

      const created = await createPost({
        songId: scenario.song.one.id,
        artistId: scenario.artist.one.id,
        input: { uploadIds: [upload.id] },
      } as never)

      // Read the row back rather than trusting the GraphQL return type, which
      // does not expose songId/artistId/origin at all.
      const row = await db.post.findUnique({ where: { id: created.id } })
      expect(row?.songId).toEqual(scenario.song.one.id)
      expect(row?.artistId).toEqual(scenario.artist.one.id)
      expect(row?.origin).toEqual('ARTIST')
    }
  )

  scenario(
    "refuses another user's upload ids and leaves that user's media in place",
    async (scenario: StandardScenario) => {
      // Media paths show upload ids, so an id alone must not let one artist
      // move another user's processed image into a new post.
      asArtistMember(scenario)
      const mine = await uploadFor(scenario.user.owner.id)
      const theirs = await uploadFor(scenario.user.stranger.id)
      const theirImage = await db.image.create({
        data: { path: `${theirs.id}/image.webp`, uploadId: theirs.id },
      })

      await expect(
        createPost({
          songId: scenario.song.one.id,
          input: { uploadIds: [mine.id, theirs.id] },
        } as never)
      ).rejects.toThrow("You don't have permission to do that")

      const image = await db.image.findUnique({ where: { id: theirImage.id } })
      expect(image?.postId).toBeNull()
    }
  )
})

describe('paid post offers', () => {
  // The iOS share sheet is about to send tier and price on createPost. Until
  // now only updatePost checked commerce, so a create skipped the gate.
  const asArtistMember = (scenario: StandardScenario) =>
    mockCurrentUser({
      ...scenario.user.owner,
      roles: 'ARTIST',
      memberOf: [{ id: scenario.artist.one.id }],
    })

  const enableCommerce = (scenario: StandardScenario) =>
    db.artist.update({
      where: { id: scenario.artist.one.id },
      data: { commerceEnabled: true },
    })

  const create = async (
    scenario: StandardScenario,
    offer: { tier?: 'FREE' | 'PAID'; price?: string | null }
  ) => {
    const upload = await db.upload.create({
      data: {
        filename: 'shot',
        fileExtension: 'jpg',
        contentType: 'image/jpeg',
        status: 'PENDING',
        user: { connect: { id: scenario.user.owner.id } },
      },
    })
    return createPost({
      songId: scenario.song.one.id,
      input: { uploadIds: [upload.id], ...offer },
    } as never)
  }

  scenario(
    'refuses to create a paid post for an artist without commerce',
    async (scenario: StandardScenario) => {
      asArtistMember(scenario)
      const before = await db.post.count()

      await expect(
        create(scenario, { tier: 'PAID', price: '1.99' })
      ).rejects.toThrow('Commerce is not enabled for this artist')

      expect(await db.post.count()).toEqual(before)
    }
  )

  scenario(
    'creates a paid post at the price set',
    async (scenario: StandardScenario) => {
      await enableCommerce(scenario)
      asArtistMember(scenario)

      const created = await create(scenario, { tier: 'PAID', price: '2.99' })

      const row = await db.post.findUnique({ where: { id: created.id } })
      expect(row?.tier).toEqual('PAID')
      expect(row?.price?.toString()).toEqual('2.99')
    }
  )

  scenario(
    'refuses to create a paid post under $0.50',
    async (scenario: StandardScenario) => {
      await enableCommerce(scenario)
      asArtistMember(scenario)
      const before = await db.post.count()

      await expect(
        create(scenario, { tier: 'PAID', price: '0.25' })
      ).rejects.toThrow('The price must be at least $0.50.')

      expect(await db.post.count()).toEqual(before)
    }
  )

  scenario(
    'refuses an edit that prices a paid post under $0.50',
    async (scenario: StandardScenario) => {
      await enableCommerce(scenario)
      asArtistMember(scenario)

      await expect(
        updatePost({
          id: scenario.post.paid.id,
          input: { price: '0.25' },
        } as never)
      ).rejects.toThrow('The price must be at least $0.50.')

      const row = await db.post.findUnique({
        where: { id: scenario.post.paid.id },
      })
      expect(row?.price?.toString()).toEqual('5')
    }
  )

  scenario(
    'saves a title-only edit of an older post priced under the floor',
    async (scenario: StandardScenario) => {
      // PostForm autosaves the whole form, so the unchanged tier and price come
      // back with every title edit. That must not lock the artist out.
      await enableCommerce(scenario)
      asArtistMember(scenario)
      await db.post.update({
        where: { id: scenario.post.paid.id },
        data: { price: 0.25 },
      })

      await updatePost({
        id: scenario.post.paid.id,
        input: { title: 'Renamed', tier: 'PAID', price: '0.25' },
      } as never)

      const row = await db.post.findUnique({
        where: { id: scenario.post.paid.id },
      })
      expect(row?.title).toEqual('Renamed')
    }
  )
})

describe('posts.refreshStatus multi-asset readiness', () => {
  scenario(
    'keeps a post out of READY while a sibling upload is still PROCESSING',
    async (scenario: StandardScenario) => {
      // A multi-asset post: one upload already PROCESSED, one still encoding.
      const post = await db.post.create({
        data: {
          title: 'Multi',
          song: { connect: { id: scenario.song.one.id } },
        },
      })
      await attachUpload(post.id, 'PROCESSED')
      await attachUpload(post.id, 'PROCESSING')

      await refreshStatus(post)
      // Regression: before the fix refreshStatus only blocked on PENDING, so the
      // first PROCESSED sibling flipped the parent READY while others were still PROCESSING.
      expect(await statusOf(post.id)).not.toEqual('READY')

      // Finish the straggler: every upload terminal + one PROCESSED → READY.
      await db.upload.updateMany({
        where: { postId: post.id, status: 'PROCESSING' },
        data: { status: 'PROCESSED' },
      })
      await refreshStatus(await db.post.findUnique({ where: { id: post.id } }))
      expect(await statusOf(post.id)).toEqual('READY')
    }
  )

  scenario(
    'does not block READY on a terminal FAILED sibling alongside a PROCESSED one',
    async (scenario: StandardScenario) => {
      const post = await db.post.create({
        data: {
          title: 'Mixed',
          song: { connect: { id: scenario.song.one.id } },
        },
      })
      await attachUpload(post.id, 'PROCESSED')
      await attachUpload(post.id, 'FAILED')

      await refreshStatus(post)
      // FAILED is terminal, so it doesn't hold the parent back; the PROCESSED asset wins.
      expect(await statusOf(post.id)).toEqual('READY')
    }
  )

  scenario(
    'marks the post FAILED when every attached upload has FAILED',
    async (scenario: StandardScenario) => {
      const post = await db.post.create({
        data: {
          title: 'AllFailed',
          song: { connect: { id: scenario.song.one.id } },
        },
      })
      await attachUpload(post.id, 'FAILED')
      await attachUpload(post.id, 'FAILED')

      await refreshStatus(post)
      // All terminal, none PROCESSED → the post can never be READY, so it fails rather than
      // sitting stuck at PENDING forever.
      expect(await statusOf(post.id)).toEqual('FAILED')
    }
  )

  scenario(
    'a single FAILED upload fails the post',
    async (scenario: StandardScenario) => {
      const post = await db.post.create({
        data: {
          title: 'OneFailed',
          song: { connect: { id: scenario.song.one.id } },
        },
      })
      await attachUpload(post.id, 'FAILED')

      await refreshStatus(post)
      expect(await statusOf(post.id)).toEqual('FAILED')
    }
  )

  scenario(
    'waits while an upload is still PROCESSING, then fails once every upload is terminal',
    async (scenario: StandardScenario) => {
      const post = await db.post.create({
        data: {
          title: 'Eventual',
          song: { connect: { id: scenario.song.one.id } },
        },
      })
      await attachUpload(post.id, 'FAILED')
      await attachUpload(post.id, 'PROCESSING')

      await refreshStatus(post)
      const blocked = await statusOf(post.id)
      expect(blocked).not.toEqual('READY')
      expect(blocked).not.toEqual('FAILED')

      // The straggler fails → every upload terminal, none PROCESSED → FAILED.
      await db.upload.updateMany({
        where: { postId: post.id, status: 'PROCESSING' },
        data: { status: 'FAILED' },
      })
      await refreshStatus(await db.post.findUnique({ where: { id: post.id } }))
      expect(await statusOf(post.id)).toEqual('FAILED')
    }
  )
})

describe('posts.refreshStatus project feed events', () => {
  // The feed event is what becomes a Knock notification and, in the app, the
  // What's New bell. It used to fire only for uploads whose client was the iOS
  // Share Extension, so anything published from the web notified nobody.

  scenario(
    'records a feed event for an upload with no client',
    async (scenario: StandardScenario) => {
      // A post carries the user that created it — createPost connects
      // context.currentUser — and createProjectFeedEvent needs one, because
      // refreshStatus runs from the encoding callback where there is no
      // current user to fall back on.
      const post = await db.post.create({
        data: {
          title: 'Web',
          song: { connect: { id: scenario.song.one.id } },
          user: { connect: { id: scenario.user.owner.id } },
        },
      })
      await attachUpload(post.id, 'PROCESSED')

      await refreshStatus(post)

      expect(await statusOf(post.id)).toEqual('READY')
      expect(
        await db.projectFeedEvent.count({ where: { postId: post.id } })
      ).toEqual(1)

      // The row alone is not the feature — the queued Knock trigger is what
      // becomes a notification and the What's New bell. The publish enqueues
      // exactly one notify job carrying the event's id (the worker rebuilds
      // the payload from it; see projectFeedEvent.test.ts).
      const event = await db.projectFeedEvent.findFirst({
        where: { postId: post.id },
      })
      expect(event.artistId).toEqual(scenario.artist.one.id)
      expect(enqueue).toHaveBeenCalledTimes(1)
      expect(enqueue).toHaveBeenCalledWith({
        name: 'notifyProjectFeedEvent',
        data: { projectFeedEventId: event.id },
      })
    }
  )

  scenario(
    'still records one for a Share Extension upload',
    async (scenario: StandardScenario) => {
      const post = await db.post.create({
        data: {
          title: 'Phone',
          song: { connect: { id: scenario.song.one.id } },
          user: { connect: { id: scenario.user.owner.id } },
        },
      })
      await attachUpload(post.id, 'PROCESSED', 'app.majr.mx.ShareExtension')

      await refreshStatus(post)

      expect(
        await db.projectFeedEvent.count({ where: { postId: post.id } })
      ).toEqual(1)
    }
  )

  scenario(
    'records nothing when the post never reaches READY',
    async (scenario: StandardScenario) => {
      const post = await db.post.create({
        data: {
          title: 'Dead',
          song: { connect: { id: scenario.song.one.id } },
          user: { connect: { id: scenario.user.owner.id } },
        },
      })
      await attachUpload(post.id, 'FAILED')

      await refreshStatus(post)

      expect(await statusOf(post.id)).toEqual('FAILED')
      expect(
        await db.projectFeedEvent.count({ where: { postId: post.id } })
      ).toEqual(0)
      expect(enqueue).not.toHaveBeenCalled()
    }
  )

  scenario(
    'notifies once when two upload callbacks race for one post',
    async (scenario: StandardScenario) => {
      // Uploads on a post finish independently and each terminal one calls
      // refreshStatus with the post AS IT WAS READ. Two that land together
      // therefore both see a status that is still PENDING. Before the atomic
      // claim both passed `post.status !== 'READY'` and both triggered Knock —
      // one publish, two What's New notifications. Many posts carry more than
      // one upload, so this is the ordinary multi-asset path, not a corner.
      const post = await db.post.create({
        data: {
          title: 'Race',
          song: { connect: { id: scenario.song.one.id } },
          user: { connect: { id: scenario.user.owner.id } },
        },
      })
      await attachUpload(post.id, 'PROCESSED')
      await attachUpload(post.id, 'PROCESSED')

      // Both callers hold the same pre-transition snapshot. That stale read is
      // the bug, not an artifact of the test.
      await Promise.all([refreshStatus(post), refreshStatus(post)])

      expect(await statusOf(post.id)).toEqual('READY')
      expect(
        await db.projectFeedEvent.count({ where: { postId: post.id } })
      ).toEqual(1)
      expect(enqueue).toHaveBeenCalledTimes(1)
    }
  )

  scenario(
    'publishes an artist-only post without a feed event',
    async (scenario: StandardScenario) => {
      // createPost accepts artistId with no songId, but ProjectFeedEvent.songId
      // is NOT NULL, so there is no event to record. The post must still reach
      // READY, and the skip must be deliberate — not an exception swallowed by
      // the catch, which would log a structural gap as a failure.
      const post = await db.post.create({
        data: {
          title: 'Artist only',
          artist: { connect: { id: scenario.artist.one.id } },
          user: { connect: { id: scenario.user.owner.id } },
        },
      })
      await attachUpload(post.id, 'PROCESSED')

      const errors = jest.spyOn(console, 'error').mockImplementation(() => {})
      await refreshStatus(post)
      const logged = errors.mock.calls
      errors.mockRestore()

      expect(logged).toEqual([])
      expect(await statusOf(post.id)).toEqual('READY')
      expect(
        await db.projectFeedEvent.count({ where: { postId: post.id } })
      ).toEqual(0)
      expect(enqueue).not.toHaveBeenCalled()
    }
  )
})

describe('Song.hasPaidExtras (paidExtrasBySong)', () => {
  // The iOS feed tags a card "+ EXTRAS" from this. It must be true for a fan
  // who owns nothing (premiumPosts is empty for them, which is why this
  // field exists), and false once the only paid item is gone.
  scenario(
    'is true for a song with a READY paid post, whoever is asking',
    async (scenario: StandardScenario) => {
      mockCurrentUser({
        ...scenario.user.stranger,
        entitlements: { songs: new Set(), posts: new Set(), tracks: new Set() },
      })

      const hasExtras = await createLoaders().paidExtrasBySong.load(
        scenario.song.one.id
      )
      expect(hasExtras).toBe(true)
    }
  )

  scenario(
    'ignores deleted and not-yet-ready paid posts',
    async (scenario: StandardScenario) => {
      await db.post.update({
        where: { id: scenario.post.paid.id },
        data: { deletedAt: new Date() },
      })
      await db.post.create({
        data: {
          title: 'Encoding',
          status: 'PENDING',
          tier: 'PAID',
          price: 5,
          song: { connect: { id: scenario.song.one.id } },
        },
      })

      const hasExtras = await createLoaders().paidExtrasBySong.load(
        scenario.song.one.id
      )
      expect(hasExtras).toBe(false)
    }
  )
})
