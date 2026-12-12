import { db } from 'src/lib/db'
import { enqueueThirdPartyJob } from 'src/lib/jobs'
import { projectFeedEvents } from 'src/services/projectFeedEvents/projectFeedEvent'

import {
  createTrack,
  premiumTracks,
  refreshStatus,
  tracks,
  updateTrack,
} from './tracks'
import type { StandardScenario } from './tracks.scenarios'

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

const attachUpload = (
  trackId: string,
  status: 'PENDING' | 'PROCESSING' | 'PROCESSED' | 'FAILED',
  client?: string
) =>
  db.upload.create({
    data: {
      filename: 'clip',
      fileExtension: 'wav',
      contentType: 'audio/wav',
      status,
      client,
      track: { connect: { id: trackId } },
    },
  })

const makeTrack = (
  songId: string,
  title: string,
  tier: 'FREE' | 'PAID',
  sortOrder: number
) =>
  db.track.create({
    data: {
      title,
      type: 'MASTER',
      tier,
      status: 'READY',
      sortOrder,
      song: { connect: { id: songId } },
      audio: { create: { path: `tracks/${sortOrder}`, duration: 1 } },
    },
  })

const statusOf = async (id: string) =>
  (await db.track.findUnique({ where: { id } }))?.status

describe('tracks/premiumTracks limit', () => {
  // Song.tracks and Song.premiumTracks take an optional `limit` so the iOS
  // feed can bound its payload per song. The limit applies AFTER
  // tier/entitlement filtering — `limit: 1` means "the 1 first track you can
  // see" in sortOrder — and an omitted limit keeps the unbounded behavior.
  const noEntitlements = {
    songs: new Set(),
    posts: new Set(),
    tracks: new Set(),
  }

  scenario(
    'applies the limit after tier filtering, in sort order',
    async (scenario: StandardScenario) => {
      const songId = scenario.song.one.id
      // The PAID track holds the first sortOrder slot. If the limit sliced
      // before the tier filter, limit: 1 would take that paid row and return
      // nothing to a non-buyer.
      await makeTrack(songId, 'Paid opener', 'PAID', 0)
      await makeTrack(songId, 'Free A', 'FREE', 1)
      await makeTrack(songId, 'Free B', 'FREE', 2)
      mockCurrentUser({ ...scenario.user.one, entitlements: noEntitlements })

      const result = await tracks({ songId, limit: 1 })
      expect(result.map((t) => t.title)).toEqual(['Free A'])
    }
  )

  scenario(
    'free tracks do not consume a premiumTracks limit',
    async (scenario: StandardScenario) => {
      const songId = scenario.song.one.id
      await makeTrack(songId, 'Free opener', 'FREE', 0)
      await makeTrack(songId, 'Paid A', 'PAID', 1)
      await makeTrack(songId, 'Paid B', 'PAID', 2)
      mockCurrentUser({
        ...scenario.user.one,
        entitlements: { ...noEntitlements, songs: new Set([songId]) },
      })

      const result = await premiumTracks({ songId, limit: 1 })
      expect(result.map((t) => t.title)).toEqual(['Paid A'])
    }
  )

  scenario(
    'an omitted limit returns every visible track, and out-of-range limits clamp',
    async (scenario: StandardScenario) => {
      const songId = scenario.song.one.id
      await makeTrack(songId, 'Free A', 'FREE', 0)
      await makeTrack(songId, 'Free B', 'FREE', 1)
      mockCurrentUser({ ...scenario.user.one, entitlements: noEntitlements })

      expect(await tracks({ songId })).toHaveLength(2) // omitted = unbounded
      expect(await tracks({ songId, limit: 999 })).toHaveLength(2) // capped, not an error
      expect(await tracks({ songId, limit: 0 })).toHaveLength(0)
      expect(await tracks({ songId, limit: -3 })).toHaveLength(0) // floored, not take-from-the-end
    }
  )
})

describe('deleted tracks and songs stay hidden', () => {
  const noEntitlements = {
    songs: new Set(),
    posts: new Set(),
    tracks: new Set(),
  }

  scenario(
    'a soft-deleted track disappears from the song',
    async (scenario: StandardScenario) => {
      // loaders().tracksBySong is the only read path to a song's tracks, and it
      // filtered `status: READY` and nothing else. So deleteTrack stamped
      // deletedAt and changed nothing anyone could see: the track stayed
      // listed, and its audio stayed playable, for every viewer. deleteSong and
      // deleteArtist stamp tracks the same way, so they left whole catalogues
      // audible too.
      const songId = scenario.song.one.id
      await makeTrack(songId, 'Still here', 'FREE', 0)
      const gone = await makeTrack(songId, 'Deleted', 'FREE', 1)

      // Stamped directly rather than through deleteTrack: the row state is what
      // every delete path produces, and it is the loader that has to honour it.
      await db.track.update({
        where: { id: gone.id },
        data: { deletedAt: new Date() },
      })
      mockCurrentUser({ ...scenario.user.one, entitlements: noEntitlements })

      const result = await tracks({ songId })
      expect(result.map((t) => t.title)).toEqual(['Still here'])
    }
  )

  scenario(
    'a soft-deleted paid track disappears for a buyer too',
    async (scenario: StandardScenario) => {
      // premiumTracks shares the loader, so entitlement holders saw it as well
      // — the people most likely to notice a deleted track still playing.
      const songId = scenario.song.one.id
      await makeTrack(songId, 'Paid keep', 'PAID', 0)
      const gone = await makeTrack(songId, 'Paid gone', 'PAID', 1)

      await db.track.update({
        where: { id: gone.id },
        data: { deletedAt: new Date() },
      })
      mockCurrentUser({
        ...scenario.user.one,
        entitlements: { ...noEntitlements, songs: new Set([songId]) },
      })

      const result = await premiumTracks({ songId })
      expect(result.map((t) => t.title)).toEqual(['Paid keep'])
    }
  )

  scenario(
    'feed events for a deleted song are not returned',
    async (scenario: StandardScenario) => {
      // ProjectFeedEvent has no deletedAt of its own and its FKs were
      // `onDelete: Cascade`, so a hard delete took its events with it. Once
      // deleting a song became a soft delete the rows stayed, pointing at a
      // song that song() now returns null for — against `song: Song!`. One such
      // row failed the whole Artist.feed query, anonymous visitors included.
      const track = await db.track.create({
        data: {
          title: 'Published then deleted',
          type: 'MASTER',
          song: { connect: { id: scenario.song.one.id } },
          user: { connect: { id: scenario.user.one.id } },
        },
      })
      await attachUpload(track.id, 'PROCESSED')
      await refreshStatus(track)

      expect(
        await projectFeedEvents(
          { artistId: scenario.artist.one.id },
          { info: undefined }
        ).then((c) => c.totalCount)
      ).toEqual(1)

      await db.song.update({
        where: { id: scenario.song.one.id },
        data: { deletedAt: new Date() },
      })

      expect(
        await projectFeedEvents(
          { artistId: scenario.artist.one.id },
          { info: undefined }
        ).then((c) => c.totalCount)
      ).toEqual(0)
    }
  )
})

describe('tracks.refreshStatus multi-asset readiness', () => {
  scenario(
    'keeps a track out of READY while a sibling upload is still PROCESSING',
    async (scenario: StandardScenario) => {
      const track = await db.track.create({
        data: {
          title: 'Multi',
          type: 'MASTER',
          song: { connect: { id: scenario.song.one.id } },
          user: { connect: { id: scenario.user.one.id } },
        },
      })
      await attachUpload(track.id, 'PROCESSED')
      await attachUpload(track.id, 'PROCESSING')

      await refreshStatus(track)
      // One sibling finished but another is still encoding — must NOT be READY yet.
      expect(await statusOf(track.id)).not.toEqual('READY')

      // Finish the straggler: now every upload is terminal and one PROCESSED → READY.
      await db.upload.updateMany({
        where: { trackId: track.id, status: 'PROCESSING' },
        data: { status: 'PROCESSED' },
      })
      await refreshStatus(
        await db.track.findUnique({ where: { id: track.id } })
      )
      expect(await statusOf(track.id)).toEqual('READY')
    }
  )

  scenario(
    'does not block READY on a terminal FAILED sibling alongside a PROCESSED one',
    async (scenario: StandardScenario) => {
      const track = await db.track.create({
        data: {
          title: 'Mixed',
          type: 'MASTER',
          song: { connect: { id: scenario.song.one.id } },
          user: { connect: { id: scenario.user.one.id } },
        },
      })
      await attachUpload(track.id, 'PROCESSED')
      await attachUpload(track.id, 'FAILED')

      await refreshStatus(track)
      expect(await statusOf(track.id)).toEqual('READY')
    }
  )

  scenario(
    'marks the track FAILED when every attached upload has FAILED',
    async (scenario: StandardScenario) => {
      const track = await db.track.create({
        data: {
          title: 'AllFailed',
          type: 'MASTER',
          song: { connect: { id: scenario.song.one.id } },
          user: { connect: { id: scenario.user.one.id } },
        },
      })
      await attachUpload(track.id, 'FAILED')
      await attachUpload(track.id, 'FAILED')

      await refreshStatus(track)
      // All terminal, none PROCESSED → the track can never be READY, so it fails rather than
      // sitting stuck at PENDING forever.
      expect(await statusOf(track.id)).toEqual('FAILED')
    }
  )

  scenario(
    'waits while an upload is still PROCESSING, then fails once every upload is terminal',
    async (scenario: StandardScenario) => {
      const track = await db.track.create({
        data: {
          title: 'Eventual',
          type: 'MASTER',
          song: { connect: { id: scenario.song.one.id } },
          user: { connect: { id: scenario.user.one.id } },
        },
      })
      await attachUpload(track.id, 'FAILED')
      await attachUpload(track.id, 'PROCESSING')

      await refreshStatus(track)
      const blocked = await statusOf(track.id)
      expect(blocked).not.toEqual('READY')
      expect(blocked).not.toEqual('FAILED')

      await db.upload.updateMany({
        where: { trackId: track.id, status: 'PROCESSING' },
        data: { status: 'FAILED' },
      })
      await refreshStatus(
        await db.track.findUnique({ where: { id: track.id } })
      )
      expect(await statusOf(track.id)).toEqual('FAILED')
    }
  )
})

describe('tracks.refreshStatus project feed events', () => {
  // Same gate removal as posts: the feed event used to fire only for uploads
  // whose client was the iOS Share Extension, so a track published from the web
  // notified nobody and never appeared in What's New.

  scenario(
    'records a feed event and triggers Knock for an upload with no client',
    async (scenario: StandardScenario) => {
      const track = await db.track.create({
        data: {
          title: 'Web',
          type: 'MASTER',
          song: { connect: { id: scenario.song.one.id } },
          user: { connect: { id: scenario.user.one.id } },
        },
      })
      await attachUpload(track.id, 'PROCESSED')

      await refreshStatus(track)

      expect(await statusOf(track.id)).toEqual('READY')
      expect(
        await db.projectFeedEvent.count({ where: { trackId: track.id } })
      ).toEqual(1)

      // The publish enqueues exactly one notify job carrying the event's id
      // (the worker rebuilds the Knock payload from it; see
      // projectFeedEvent.test.ts).
      const event = await db.projectFeedEvent.findFirst({
        where: { trackId: track.id },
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
      const track = await db.track.create({
        data: {
          title: 'Phone',
          type: 'MASTER',
          song: { connect: { id: scenario.song.one.id } },
          user: { connect: { id: scenario.user.one.id } },
        },
      })
      await attachUpload(track.id, 'PROCESSED', 'app.majr.mx.ShareExtension')

      await refreshStatus(track)

      expect(enqueue).toHaveBeenCalledTimes(1)
    }
  )

  scenario(
    'notifies once when two upload callbacks race for one track',
    async (scenario: StandardScenario) => {
      // Same race as on Post: each terminal upload calls refreshStatus with the
      // track as it was read, so two that land together both see PENDING and,
      // before the atomic claim, both notified.
      const track = await db.track.create({
        data: {
          title: 'Race',
          type: 'MASTER',
          song: { connect: { id: scenario.song.one.id } },
          user: { connect: { id: scenario.user.one.id } },
        },
      })
      await attachUpload(track.id, 'PROCESSED')
      await attachUpload(track.id, 'PROCESSED')

      await Promise.all([refreshStatus(track), refreshStatus(track)])

      expect(await statusOf(track.id)).toEqual('READY')
      expect(
        await db.projectFeedEvent.count({ where: { trackId: track.id } })
      ).toEqual(1)
      expect(enqueue).toHaveBeenCalledTimes(1)
    }
  )
})

describe('paid track offers', () => {
  // The iOS share sheet is about to send tier and price on createTrack. Until
  // now only updateTrack checked commerce, so a create skipped the gate.
  const asArtistMember = (scenario: StandardScenario) =>
    mockCurrentUser({
      ...scenario.user.one,
      roles: 'ARTIST',
      memberOf: [{ id: scenario.artist.one.id }],
    })

  const enableCommerce = (scenario: StandardScenario) =>
    db.artist.update({
      where: { id: scenario.artist.one.id },
      data: { commerceEnabled: true },
    })

  const audioUploadFor = (userId: string) =>
    db.upload.create({
      data: {
        filename: 'take',
        fileExtension: 'wav',
        contentType: 'audio/wav',
        status: 'PENDING',
        user: { connect: { id: userId } },
      },
    })

  const create = async (
    scenario: StandardScenario,
    offer: { tier?: 'FREE' | 'PAID'; price?: string | null }
  ) => {
    const upload = await audioUploadFor(scenario.user.one.id)
    return createTrack({
      songId: scenario.song.one.id,
      input: { title: 'Take', uploadId: upload.id, ...offer },
    } as never)
  }

  const makePaidTrack = (scenario: StandardScenario, price: number) =>
    db.track.create({
      data: {
        title: 'Paid',
        type: 'MASTER',
        tier: 'PAID',
        price,
        song: { connect: { id: scenario.song.one.id } },
      },
    })

  scenario(
    'refuses to create a paid track for an artist without commerce',
    async (scenario: StandardScenario) => {
      asArtistMember(scenario)

      await expect(
        create(scenario, { tier: 'PAID', price: '1.99' })
      ).rejects.toThrow('Commerce is not enabled for this artist')

      expect(await db.track.count()).toEqual(0)
    }
  )

  scenario(
    'creates a paid track at the price set',
    async (scenario: StandardScenario) => {
      await enableCommerce(scenario)
      asArtistMember(scenario)

      const created = await create(scenario, { tier: 'PAID', price: '1.99' })

      const row = await db.track.findUnique({ where: { id: created.id } })
      expect(row?.tier).toEqual('PAID')
      expect(row?.price?.toString()).toEqual('1.99')
    }
  )

  scenario(
    'refuses to create a paid track with no price or one under $0.50',
    async (scenario: StandardScenario) => {
      await enableCommerce(scenario)
      asArtistMember(scenario)

      await expect(create(scenario, { tier: 'PAID' })).rejects.toThrow(
        'Set a price to sell this item.'
      )
      await expect(
        create(scenario, { tier: 'PAID', price: '0.25' })
      ).rejects.toThrow('The price must be at least $0.50.')

      expect(await db.track.count()).toEqual(0)
    }
  )

  scenario(
    'creates a free track with no price, whatever price was sent',
    async (scenario: StandardScenario) => {
      // The shape every client sends today: no tier. A stray price must not
      // land on a free track.
      asArtistMember(scenario)

      const created = await create(scenario, { price: '3.00' })

      const row = await db.track.findUnique({ where: { id: created.id } })
      expect(row?.tier).toEqual('FREE')
      expect(row?.price).toBeNull()
    }
  )

  scenario(
    'refuses an edit that prices a paid track under $0.50',
    async (scenario: StandardScenario) => {
      await enableCommerce(scenario)
      asArtistMember(scenario)
      const track = await makePaidTrack(scenario, 5)

      await expect(
        updateTrack({ id: track.id, input: { price: '0.25' } } as never)
      ).rejects.toThrow('The price must be at least $0.50.')

      const row = await db.track.findUnique({ where: { id: track.id } })
      expect(row?.price?.toString()).toEqual('5')
    }
  )

  scenario(
    'refuses to make a track paid when it has no price',
    async (scenario: StandardScenario) => {
      await enableCommerce(scenario)
      asArtistMember(scenario)
      const track = await db.track.create({
        data: {
          title: 'Free',
          type: 'MASTER',
          song: { connect: { id: scenario.song.one.id } },
        },
      })

      await expect(
        updateTrack({ id: track.id, input: { tier: 'PAID' } } as never)
      ).rejects.toThrow('Set a price to sell this item.')
    }
  )

  scenario(
    'saves a title-only edit of an older track priced under the floor',
    async (scenario: StandardScenario) => {
      // TrackForm autosaves the whole form, so the unchanged tier and price
      // come back with every title edit. That must not lock the artist out.
      await enableCommerce(scenario)
      asArtistMember(scenario)
      const track = await makePaidTrack(scenario, 0.25)

      await updateTrack({
        id: track.id,
        input: { title: 'Renamed', tier: 'PAID', price: '0.25' },
      } as never)

      const row = await db.track.findUnique({ where: { id: track.id } })
      expect(row?.title).toEqual('Renamed')
    }
  )
})
