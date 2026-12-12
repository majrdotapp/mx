import type { FanProfile } from '@prisma/client'

import type { CurrentUser } from '@redwoodjs/auth'

import { db } from 'src/lib/db'
import * as Contacts from 'src/services/contacts/contacts'

import {
  requireAuthorization,
  fanProfile,
  adminGetFanProfile,
  adminUpdateFanProfile,
  followArtist,
  unfollowArtist,
  followSong,
  unfollowSong,
} from './fanProfiles'
import type { StandardScenario } from './fanProfiles.scenarios'

// Two rules carry this service. A member may only read or edit their OWN profile —
// the `fanProfile` query is authorized by the id in the arguments, not by the row
// it finds. And following is reversible: unfollowing soft-deletes the join row so
// following again revives it rather than stacking duplicates.

// Contact persistence is its own service's concern. Mocking only that module keeps
// the real db in place, so these stay scenario-backed.
jest.mock('src/services/contacts/contacts', () => ({
  createContact: jest.fn(),
  updateContactRecord: jest.fn(),
}))

const createContact = Contacts.createContact as jest.Mock
const updateContactRecord = Contacts.updateContactRecord as jest.Mock
const asCurrentUser = (user: { id: string }) => user as unknown as CurrentUser
// adminUpdateFanProfile is typed as a GraphQL resolver, so its declared return is
// the SDL wrapper rather than the Prisma row it actually resolves to.
const asRow = (result: unknown) => result as FanProfile
const asRowWithArtists = (result: unknown) =>
  result as FanProfile & { artistsFollowing: { deletedAt: Date | null }[] }

beforeEach(() => {
  jest.clearAllMocks()
  createContact.mockResolvedValue(null)
  updateContactRecord.mockResolvedValue(null)
})

describe('requireAuthorization', () => {
  scenario(
    'permits a member acting on themselves',
    async (scenario: StandardScenario) => {
      mockCurrentUser(asCurrentUser({ id: scenario.user.fan.id }))

      expect(() => requireAuthorization(scenario.user.fan.id)).not.toThrow()
    }
  )

  scenario(
    'refuses a member acting on someone else',
    async (scenario: StandardScenario) => {
      mockCurrentUser(asCurrentUser({ id: scenario.user.fan.id }))

      expect(() => requireAuthorization(scenario.user.profileless.id)).toThrow(
        "You can't do that"
      )
    }
  )
})

describe('fanProfile query', () => {
  scenario(
    'returns the callers own profile',
    async (scenario: StandardScenario) => {
      mockCurrentUser(asCurrentUser({ id: scenario.user.fan.id }))

      const result = await fanProfile({ userId: scenario.user.fan.id })

      expect(result?.email).toEqual('fan@example.com')
    }
  )

  scenario(
    'refuses to read another members profile',
    async (scenario: StandardScenario) => {
      mockCurrentUser(asCurrentUser({ id: scenario.user.profileless.id }))

      expect(() => fanProfile({ userId: scenario.user.fan.id })).toThrow(
        "You can't do that"
      )
    }
  )
})

describe('adminGetFanProfile', () => {
  scenario(
    'reads any members profile without an authorization check',
    async (scenario: StandardScenario) => {
      mockCurrentUser(null)

      const result = await adminGetFanProfile({ userId: scenario.user.fan.id })

      expect(result?.email).toEqual('fan@example.com')
    }
  )

  scenario(
    'omits a soft-deleted profile',
    async (scenario: StandardScenario) => {
      const result = await adminGetFanProfile({
        userId: scenario.user.removed.id,
      })

      expect(result).toBeNull()
    }
  )
})

describe('adminUpdateFanProfile', () => {
  scenario(
    'creates a contact and links it when the profile has none',
    async (scenario: StandardScenario) => {
      // Regression: `update` used to be an empty object, so a freshly-created
      // Contact was never linked — the edit was lost and every save leaked
      // another orphan Contact.
      const contact = await db.contact.create({
        data: { email: 'linked@example.com', type: 'FAN' },
      })
      createContact.mockResolvedValue(contact)

      const result = asRow(
        await adminUpdateFanProfile({
          userId: scenario.user.fan.id,
          input: { email: 'linked@example.com', location: 'Austin, TX' },
        })
      )

      expect(createContact).toHaveBeenCalledTimes(1)
      expect(result.contactId).toEqual(contact.id)
    }
  )

  scenario(
    'passes the members stored phone through to the contact',
    async (scenario: StandardScenario) => {
      await adminUpdateFanProfile({
        userId: scenario.user.fan.id,
        input: { email: 'fan@example.com' },
      })

      expect(createContact).toHaveBeenCalledWith(
        expect.objectContaining({ phone: '+12125550100', type: 'FAN' })
      )
    }
  )

  scenario(
    'updates the existing contact instead of creating another',
    async (scenario: StandardScenario) => {
      const contact = await db.contact.create({
        data: { email: 'existing@example.com', type: 'FAN' },
      })
      await db.fanProfile.update({
        where: { userId: scenario.user.fan.id },
        data: { contact: { connect: { id: contact.id } } },
      })
      updateContactRecord.mockResolvedValue(contact)

      await adminUpdateFanProfile({
        userId: scenario.user.fan.id,
        input: { email: 'changed@example.com' },
      })

      expect(updateContactRecord).toHaveBeenCalledTimes(1)
      expect(createContact).not.toHaveBeenCalled()
    }
  )

  scenario(
    'creates the profile for a member who has none',
    async (scenario: StandardScenario) => {
      await adminUpdateFanProfile({
        userId: scenario.user.profileless.id,
        input: { email: 'new@example.com' },
      })

      expect(
        await db.fanProfile.findUnique({
          where: { userId: scenario.user.profileless.id },
        })
      ).not.toBeNull()
    }
  )
})

describe('following an artist', () => {
  scenario('records the follow', async (scenario: StandardScenario) => {
    mockCurrentUser(asCurrentUser({ id: scenario.user.fan.id }))

    await followArtist({ artistId: scenario.artist.followed.id })

    const follow = await db.artistFollow.findFirst({
      where: { artistId: scenario.artist.followed.id },
    })
    expect(follow?.deletedAt).toBeNull()
  })

  scenario(
    'unfollowing soft-deletes the follow rather than removing it',
    async (scenario: StandardScenario) => {
      mockCurrentUser(asCurrentUser({ id: scenario.user.fan.id }))

      await followArtist({ artistId: scenario.artist.followed.id })
      await unfollowArtist({ artistId: scenario.artist.followed.id })

      const follow = await db.artistFollow.findFirst({
        where: { artistId: scenario.artist.followed.id },
      })
      expect(follow).not.toBeNull()
      expect(follow?.deletedAt).not.toBeNull()
    }
  )

  scenario(
    'following again revives the row instead of stacking a duplicate',
    async (scenario: StandardScenario) => {
      mockCurrentUser(asCurrentUser({ id: scenario.user.fan.id }))

      await followArtist({ artistId: scenario.artist.followed.id })
      await unfollowArtist({ artistId: scenario.artist.followed.id })
      await followArtist({ artistId: scenario.artist.followed.id })

      const rows = await db.artistFollow.findMany({
        where: { artistId: scenario.artist.followed.id },
      })
      expect(rows).toHaveLength(1)
      expect(rows[0].deletedAt).toBeNull()
    }
  )

  scenario(
    'refuses a member with no fan profile',
    async (scenario: StandardScenario) => {
      mockCurrentUser(asCurrentUser({ id: scenario.user.profileless.id }))

      await expect(
        followArtist({ artistId: scenario.artist.followed.id })
      ).rejects.toThrow('Fan profile not found')
    }
  )

  scenario(
    'both mutations return the profile with its ARTIST follows loaded',
    async (scenario: StandardScenario) => {
      // unfollowArtist eagerly loaded songsFollowing, copy-pasted from
      // the song variant, so its own relation came back absent.
      // both mutations had an unreachable `return true` after the
      // return, implying a boolean contract they never had.
      mockCurrentUser(asCurrentUser({ id: scenario.user.fan.id }))

      const followed = asRowWithArtists(
        await followArtist({ artistId: scenario.artist.followed.id })
      )
      expect(followed.artistsFollowing).toHaveLength(1)

      const unfollowed = asRowWithArtists(
        await unfollowArtist({ artistId: scenario.artist.followed.id })
      )
      expect(unfollowed.artistsFollowing).toHaveLength(1)
      expect(unfollowed.artistsFollowing[0].deletedAt).not.toBeNull()
    }
  )
})

describe('following a song', () => {
  scenario('records the follow', async (scenario: StandardScenario) => {
    mockCurrentUser(asCurrentUser({ id: scenario.user.fan.id }))

    await followSong({ songId: scenario.song.followed.id })

    const follow = await db.songFollow.findFirst({
      where: { songId: scenario.song.followed.id },
    })
    expect(follow?.deletedAt).toBeNull()
  })

  scenario(
    'unfollowing soft-deletes and re-following revives',
    async (scenario: StandardScenario) => {
      mockCurrentUser(asCurrentUser({ id: scenario.user.fan.id }))

      await followSong({ songId: scenario.song.followed.id })
      await unfollowSong({ songId: scenario.song.followed.id })

      let rows = await db.songFollow.findMany({
        where: { songId: scenario.song.followed.id },
      })
      expect(rows[0].deletedAt).not.toBeNull()

      await followSong({ songId: scenario.song.followed.id })

      rows = await db.songFollow.findMany({
        where: { songId: scenario.song.followed.id },
      })
      expect(rows).toHaveLength(1)
      expect(rows[0].deletedAt).toBeNull()
    }
  )

  scenario(
    'refuses a member with no fan profile',
    async (scenario: StandardScenario) => {
      mockCurrentUser(asCurrentUser({ id: scenario.user.profileless.id }))

      await expect(
        followSong({ songId: scenario.song.followed.id })
      ).rejects.toThrow('Fan profile not found')
    }
  )
})
