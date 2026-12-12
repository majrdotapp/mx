// bootstrapArtist enqueues the contact sync, and deleteArtist enqueues one
// Knock archive per song. Mock the enqueue seam so no Redis is needed.
jest.mock('src/lib/jobs', () => ({
  enqueueThirdPartyJob: jest.fn(async () => true),
}))

import { db } from 'src/lib/db'
import { enqueueThirdPartyJob } from 'src/lib/jobs'

import {
  bootstrapArtist,
  rollbackArtistBootstrap,
  createArtist,
  deleteArtist,
} from './artists'
import type { StandardScenario } from './artists.scenarios'

// Finding #4: a signup that fails after bootstrapArtist created the Contact+Artist
// must roll that state back (or the duplicate-phone guard rejects the retry as "in use"). These
// exercise the two moving parts — bootstrapArtist's created-state report and the compensating
// rollback — plus the safety that pre-existing records are never rolled back.
describe('bootstrapArtist + rollbackArtistBootstrap (signup failure recovery)', () => {
  scenario(
    'bootstrapArtist reports the artist + contact it created for a fresh user (successful signup)',
    async (_scenario: StandardScenario) => {
      const user = await db.user.create({ data: { phone: '+14155550101' } })

      const result = await bootstrapArtist({
        phone: '+14155550101',
        artist: 'Fresh Band',
        firstName: 'A',
        lastName: 'B',
        userId: user.id,
      })

      expect(result).toEqual({
        artistId: expect.any(String),
        contactId: expect.any(String),
      })
      expect(
        await db.artist.findUnique({ where: { id: result.artistId } })
      ).toBeTruthy()
      expect(
        await db.contact.findUnique({ where: { id: result.contactId } })
      ).toBeTruthy()
    }
  )

  scenario(
    'bootstrapArtist returns null (creates nothing) when the user already has an artist',
    async (_scenario: StandardScenario) => {
      const user = await db.user.create({ data: { phone: '+14155550102' } })
      const contact = await db.contact.create({
        data: { phone: '+14155550102', type: 'ARTIST' },
      })
      const existing = await createArtist({
        input: { name: 'Existing', userId: user.id, contactId: contact.id },
      })

      const result = await bootstrapArtist({
        phone: '+14155550102',
        artist: 'Dup',
        userId: user.id,
      })

      expect(result).toBeNull()
      // pre-existing artist + contact untouched (rollback of `null` must be a no-op)
      expect(
        await db.artist.findUnique({ where: { id: existing.id } })
      ).toBeTruthy()
      expect(
        await db.contact.findUnique({ where: { id: contact.id } })
      ).toBeTruthy()
    }
  )

  scenario(
    'rollbackArtistBootstrap deletes the created artist (cascading members) and its contact',
    async (_scenario: StandardScenario) => {
      const user = await db.user.create({ data: { phone: '+14155550103' } })
      const contact = await db.contact.create({
        data: { phone: '+14155550103', type: 'ARTIST' },
      })
      const artist = await createArtist({
        input: { name: 'Rollback Me', userId: user.id, contactId: contact.id },
      })
      expect(
        await db.artistMember.count({ where: { artistId: artist.id } })
      ).toBe(1)

      await rollbackArtistBootstrap({
        artistId: artist.id,
        contactId: contact.id,
      })

      expect(
        await db.artist.findUnique({ where: { id: artist.id } })
      ).toBeNull()
      expect(
        await db.contact.findUnique({ where: { id: contact.id } })
      ).toBeNull()
      // the ArtistMember cascaded away with the artist; the user itself is untouched
      expect(
        await db.artistMember.count({ where: { artistId: artist.id } })
      ).toBe(0)
      expect(await db.user.findUnique({ where: { id: user.id } })).toBeTruthy()
    }
  )

  scenario(
    'rollbackArtistBootstrap is a no-op on null (short-circuited bootstrap → nothing to undo)',
    async (_scenario: StandardScenario) => {
      const contact = await db.contact.create({
        data: { phone: '+14155550104', type: 'ARTIST' },
      })

      await expect(rollbackArtistBootstrap(null)).resolves.toBeUndefined()

      // an unrelated pre-existing contact is safe
      expect(
        await db.contact.findUnique({ where: { id: contact.id } })
      ).toBeTruthy()
    }
  )
})

describe('deleteArtist', () => {
  scenario(
    'running it twice keeps the first deletion date and slug',
    async (scenario: StandardScenario) => {
      // Neither the artist lookup nor the song lookup filtered `deletedAt`, so a
      // second call — the ordinary way to recover from a partial failure —
      // re-stamped deletedAt to today, destroying the record of when the artist
      // was actually deleted, and ran the slug through releaseSlug again:
      // `name-deleted-a1b2c3` became `name-deleted-a1b2c3-deleted-x9y8z7`.
      const artistId = scenario.artist.one.id
      await db.song.create({
        data: {
          updatedAt: new Date(),
          title: 'Blue',
          slug: 'blue-delete-twice',
          artist: { connect: { id: artistId } },
        },
      })

      expect(await deleteArtist({ id: artistId })).toEqual(true)

      const first = await db.artist.findUnique({ where: { id: artistId } })
      const firstSong = await db.song.findFirst({ where: { artistId } })

      // The second call finds nothing live and must be a no-op.
      expect(await deleteArtist({ id: artistId })).toEqual(false)

      const second = await db.artist.findUnique({ where: { id: artistId } })
      const secondSong = await db.song.findFirst({ where: { artistId } })

      expect(second.deletedAt).toEqual(first.deletedAt)
      expect(second.slug).toEqual(first.slug)
      expect(secondSong.deletedAt).toEqual(firstSong.deletedAt)
      expect(secondSong.slug).toEqual(firstSong.slug)
    }
  )

  scenario(
    'archives the Knock messages for every song it deletes',
    async (scenario: StandardScenario) => {
      // deleteSong, deletePost and deleteTrack each archive after stamping.
      // This resolver stamped the whole tree at once and archived nothing, so
      // every "new track" message for the deleted artist stayed live in What's
      // New, deep-linking into a gallery every read path now hides.
      const artistId = scenario.artist.one.id
      const song = await db.song.create({
        data: {
          updatedAt: new Date(),
          title: 'Red',
          slug: 'red-archive-on-delete',
          artist: { connect: { id: artistId } },
        },
      })

      await deleteArtist({ id: artistId })

      // Queued rather than archived inline — the assertion follows the call
      // it replaced, so the coverage of "deleteArtist does not forget its
      // Knock messages" survives the move to the worker.
      expect(enqueueThirdPartyJob).toHaveBeenCalledWith({
        name: 'archiveFeedEvents',
        data: { songId: song.id },
      })
    }
  )
})
