import { db } from 'src/lib/db'
import { lyrics } from 'src/services/lyrics/lyrics'
import { posts } from 'src/services/posts/posts'
import { tracks } from 'src/services/tracks/tracks'

import { adminGetArtist, deleteArtist } from '../artists/artists'

import { Song, adminGetSong, createSong, deleteSong, song } from './songs'
import type { StandardScenario } from './songs.scenarios'

// `Song.content` used to fetch a song and return a teaser/full payload. That
// behaviour now lives in the per-type resolvers: `posts()`/`tracks()` filter by
// tier + entitlement, while `lyrics()` is ungated. These tests exercise that
// visibility for a paid song (1 free + 2 paid posts, 3 paid tracks, 3 lyrics).
describe('song content visibility', () => {
  scenario(
    'returns only free content to unauthorized callers',
    async (scenario: StandardScenario) => {
      mockCurrentUser(null)

      const songId = scenario.song.one.id

      expect(await posts({ songId })).toHaveLength(1) // the one free post
      expect(await tracks({ songId })).toHaveLength(0) // every track is paid
      expect(await lyrics({ songId })).toHaveLength(3) // lyrics are not gated
    }
  )

  scenario(
    'returns all content to an entitled user',
    async (scenario: StandardScenario) => {
      mockCurrentUser({
        id: scenario.user.one.id,
        entitlements: {
          songs: new Set([scenario.song.one.id]),
          posts: new Set([scenario.post.paidA.id, scenario.post.paidB.id]),
          tracks: new Set([
            scenario.track.one.id,
            scenario.track.two.id,
            scenario.track.three.id,
          ]),
        },
      })

      const songId = scenario.song.one.id

      expect(await posts({ songId })).toHaveLength(3)
      expect(await tracks({ songId })).toHaveLength(3)
      expect(await lyrics({ songId })).toHaveLength(3)
    }
  )
})

// deleteSong used to be a hard delete, and Transaction/Entitlement cascaded
// with it. An artist-role member deleting a song therefore erased its revenue
// history and every buyer's access, silently.
describe('deleteSong', () => {
  const asAdmin = (id: string) =>
    ({ id, roles: 'ADMIN', memberOf: [] } as Parameters<
      typeof mockCurrentUser
    >[0])

  scenario(
    'archives the song without touching the sale that paid for it',
    async (scenario: StandardScenario) => {
      mockCurrentUser(asAdmin(scenario.user.one.id))

      const songId = scenario.song.one.id
      const transaction = await db.transaction.create({
        data: {
          userId: scenario.user.one.id,
          songId,
          amount: 6.99,
          status: 'SUCCESS',
        },
      })

      await deleteSong({ id: songId })

      // The record of money changing hands survives, so revenueReport still
      // pays the artist for it and a refund still has something to reconcile.
      expect(
        await db.transaction.findUnique({ where: { id: transaction.id } })
      ).not.toBeNull()

      // So does the buyer's entitlement — the thing a refund revokes.
      const entitlement = await db.entitlement.findUnique({
        where: { id: scenario.entitlement.one.id },
      })
      expect(entitlement).not.toBeNull()
      expect(entitlement?.deletedAt).toBeNull()

      // And the song is gone from the read paths exactly as it was before.
      expect(await song({ id: songId })).toBeNull()
      expect(
        await db.track.findMany({ where: { songId, deletedAt: null } })
      ).toHaveLength(0)
      expect(
        await db.post.findMany({ where: { songId, deletedAt: null } })
      ).toHaveLength(0)

      // The title is free to use again, which deleting always allowed.
      const row = await db.song.findUnique({ where: { id: songId } })
      expect(row?.deletedAt).not.toBeNull()
      expect(row?.slug).not.toEqual('song-1')
    }
  )

  // Slugs are globally unique on Song and Artist. The hard delete freed them;
  // a soft delete has to hand them back explicitly or the artist can never
  // reuse a title they deleted — including through deleteArtist, which archives
  // every child song at once.
  scenario(
    'releases the slugs of every song it archives with the artist',
    async (scenario: StandardScenario) => {
      mockCurrentUser(asAdmin(scenario.user.one.id))
      const artistId = scenario.artist.one.id

      await deleteArtist({ id: artistId })

      const archived = await db.song.findMany({ where: { artistId } })
      expect(archived.length).toBeGreaterThan(0)
      for (const song of archived) {
        expect(song.deletedAt).not.toBeNull()
        expect(song.slug).toContain('-deleted-')
      }

      const artist = await db.artist.findUnique({ where: { id: artistId } })
      expect(artist?.slug).toContain('-deleted-')
    }
  )

  // The hard delete cascaded through ArtistMember. A live membership on an
  // archived artist leaves the member with a `memberOf` entry for an artist no
  // read path returns — every ownership check built on memberOf then disagrees
  // with what they can actually see, and the web Projects page renders neither
  // the artist nor its empty-state recovery.
  scenario(
    'archives the memberships of the artist it deletes',
    async (scenario: StandardScenario) => {
      mockCurrentUser(asAdmin(scenario.user.one.id))
      const artistId = scenario.artist.one.id
      await db.artistMember.create({
        data: { artistId, userId: scenario.user.one.id },
      })

      await deleteArtist({ id: artistId })

      expect(
        await db.artistMember.findMany({ where: { artistId, deletedAt: null } })
      ).toHaveLength(0)
    }
  )

  // The floor under the resolver: even a direct hard delete cannot take the
  // sales with it. If this fails, an FK went back to ON DELETE CASCADE.
  scenario(
    'the database refuses a hard delete of content that has been sold',
    async (scenario: StandardScenario) => {
      const songId = scenario.song.one.id
      await db.transaction.create({
        data: {
          userId: scenario.user.one.id,
          songId,
          amount: 6.99,
          status: 'SUCCESS',
        },
      })

      await expect(db.song.delete({ where: { id: songId } })).rejects.toThrow()
    }
  )
})

// Selling is the default for an artist who can sell: a new project starts paid
// at the one StoreKit song price. An artist without the Sell on MX plan keeps
// the free default, since they could not switch it to paid anyway.
describe('createSong', () => {
  const asAdmin = (id: string) =>
    ({ id, roles: 'ADMIN', memberOf: [] } as Parameters<
      typeof mockCurrentUser
    >[0])

  scenario(
    'starts a new project paid when the artist can sell',
    async (scenario: StandardScenario) => {
      mockCurrentUser(asAdmin(scenario.user.one.id))
      const artistId = scenario.artist.one.id
      await db.artist.update({
        where: { id: artistId },
        data: { commerceEnabled: true },
      })

      const created = await createSong({
        artistId,
        input: { title: 'Paid by default' },
      })

      expect(created.tier).toEqual('PAID')
      expect(created.price?.toString()).toEqual('6.99')
    }
  )

  scenario(
    'starts a new project free when the artist cannot sell',
    async (scenario: StandardScenario) => {
      mockCurrentUser(asAdmin(scenario.user.one.id))

      const created = await createSong({
        artistId: scenario.artist.one.id,
        input: { title: 'Free by default' },
      })

      expect(created.tier).toEqual('FREE')
      expect(created.price).toBeNull()
    }
  )
})

// The project setup checklist reads Song.uploads to count media still encoding.
// If the relation ever lost its songId filter, one artist's upload in flight
// would tick another artist's checklist.
describe('Song.uploads', () => {
  scenario(
    "returns only the song's own uploads",
    async (scenario: StandardScenario) => {
      mockCurrentUser({
        id: scenario.user.one.id,
        roles: 'ADMIN',
        memberOf: [],
      } as Parameters<typeof mockCurrentUser>[0])
      const upload = (songId: string) =>
        db.upload.create({
          data: {
            filename: 'take.mp3',
            fileExtension: 'mp3',
            contentType: 'audio/mpeg',
            status: 'PROCESSING',
            songId,
          },
        })
      const mine = await upload(scenario.song.one.id)
      await upload(scenario.song.two.id)

      const root = await db.song.findUnique({
        where: { id: scenario.song.one.id },
      })
      const result = await Song.uploads(null, { root } as never)

      expect(result.map((u) => u.id)).toEqual([mine.id])
    }
  )
})

// adminGetSong returns DRAFT songs and adminGetArtist returns any artist. Both
// must refuse a signed-in artist who is not a member of that artist.
describe('admin getters check membership', () => {
  const asMemberOf = (scenario: StandardScenario, artistId: string) =>
    mockCurrentUser({
      id: scenario.user.one.id,
      roles: 'ARTIST',
      memberOf: [{ id: artistId }],
    } as Parameters<typeof mockCurrentUser>[0])

  scenario(
    'adminGetSong refuses a member of another artist',
    async (scenario: StandardScenario) => {
      asMemberOf(scenario, scenario.artist.two.id)
      await expect(
        adminGetSong({ id: scenario.song.one.id, slug: undefined })
      ).rejects.toThrow("You can't do that")
    }
  )

  scenario(
    'adminGetSong returns the song to a member of its artist',
    async (scenario: StandardScenario) => {
      asMemberOf(scenario, scenario.artist.one.id)
      const result = await adminGetSong({
        id: scenario.song.one.id,
        slug: undefined,
      })
      expect(result.id).toEqual(scenario.song.one.id)
    }
  )

  scenario(
    'adminGetArtist refuses a member of another artist',
    async (scenario: StandardScenario) => {
      asMemberOf(scenario, scenario.artist.two.id)
      await expect(
        adminGetArtist({ id: scenario.artist.one.id, slug: undefined })
      ).rejects.toThrow("You can't do that")
    }
  )

  scenario(
    'adminGetArtist returns the artist to its member',
    async (scenario: StandardScenario) => {
      asMemberOf(scenario, scenario.artist.one.id)
      const result = await adminGetArtist({
        id: scenario.artist.one.id,
        slug: undefined,
      })
      expect(result.artist?.id).toEqual(scenario.artist.one.id)
    }
  )
})
