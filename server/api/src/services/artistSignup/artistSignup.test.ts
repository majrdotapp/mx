import { db } from 'src/lib/db'
import {
  bootstrapArtist,
  getArtistByMemberPhone,
  rollbackArtistBootstrap,
} from 'src/services/artists/artists'
import { adminUpdateUser } from 'src/services/users/users'

import { completeArtistSignup } from './artistSignup'
import type { StandardScenario } from './artistSignup.scenarios'

// The artist services touch the DB and enqueue the contact sync — mock them and
// test THIS service's orchestration: guards, ordering (role after artist),
// ADMIN preservation, rollback on failure.
jest.mock('src/services/artists/artists', () => ({
  bootstrapArtist: jest.fn(),
  getArtistByMemberPhone: jest.fn(),
  rollbackArtistBootstrap: jest.fn(),
}))
jest.mock('src/services/users/users', () => ({
  adminUpdateUser: jest.fn(),
}))

const BOOTSTRAPPED = { artistId: 'artist-1', contactId: 'contact-1' }

// Scenario rows carry DB fields the generated CurrentUser type doesn't; the
// runtime shape is what the service reads (id, phone, roles).
const asCurrentUser = (u: unknown) => u as Parameters<typeof mockCurrentUser>[0]

beforeEach(() => {
  jest.mocked(getArtistByMemberPhone).mockResolvedValue(null)
  jest.mocked(bootstrapArtist).mockResolvedValue(BOOTSTRAPPED)
  jest.mocked(rollbackArtistBootstrap).mockResolvedValue(undefined)
  jest.mocked(adminUpdateUser).mockResolvedValue(undefined as never)
})

afterEach(() => {
  jest.clearAllMocks()
})

describe('completeArtistSignup', () => {
  scenario(
    'provisions the artist, then grants ARTIST',
    async (s: StandardScenario) => {
      mockCurrentUser(asCurrentUser(s.user.fan))

      const out = await completeArtistSignup({
        input: { artist: 'The Band', email: 'band@example.com' },
      })

      expect(jest.mocked(bootstrapArtist)).toHaveBeenCalledWith({
        artist: 'The Band',
        email: 'band@example.com',
        phone: s.user.fan.phone,
        userId: s.user.fan.id,
      })
      expect(jest.mocked(adminUpdateUser)).toHaveBeenCalledWith({
        id: s.user.fan.id,
        input: { roles: 'ARTIST' },
      })
      expect(out?.id).toBe(s.user.fan.id)
    }
  )

  scenario('never downgrades an ADMIN', async (s: StandardScenario) => {
    mockCurrentUser(asCurrentUser(s.user.admin))

    await completeArtistSignup({ input: { artist: 'Admin Band' } })

    expect(jest.mocked(bootstrapArtist)).toHaveBeenCalled()
    expect(jest.mocked(adminUpdateUser)).not.toHaveBeenCalled()
  })

  scenario(
    'requires a verified phone on the account',
    async (s: StandardScenario) => {
      mockCurrentUser(asCurrentUser(s.user.phoneless))

      await expect(
        completeArtistSignup({ input: { artist: 'No Phone' } })
      ).rejects.toThrow('No verified phone on this account')
      expect(jest.mocked(bootstrapArtist)).not.toHaveBeenCalled()
    }
  )

  scenario(
    'rejects a second artist for the same member',
    async (s: StandardScenario) => {
      mockCurrentUser(asCurrentUser(s.user.fan))
      jest
        .mocked(getArtistByMemberPhone)
        .mockResolvedValue({ id: 'artist-existing' } as never)

      await expect(
        completeArtistSignup({ input: { artist: 'Second Band' } })
      ).rejects.toThrow('You already have an artist')
      expect(jest.mocked(bootstrapArtist)).not.toHaveBeenCalled()
    }
  )

  scenario(
    'preserves the Contact.phone duplicate semantics',
    async (s: StandardScenario) => {
      mockCurrentUser(asCurrentUser(s.user.fan))
      await db.contact.create({
        data: { phone: s.user.fan.phone, type: 'ARTIST' },
      })

      await expect(
        completeArtistSignup({ input: { artist: 'Dup Phone' } })
      ).rejects.toThrow('Phone number already in use')
      expect(jest.mocked(bootstrapArtist)).not.toHaveBeenCalled()
    }
  )

  scenario(
    'a failed bootstrap rolls back and never grants a role',
    async (s: StandardScenario) => {
      mockCurrentUser(asCurrentUser(s.user.fan))
      jest
        .mocked(bootstrapArtist)
        .mockRejectedValue(new Error('bootstrap boom'))

      await expect(
        completeArtistSignup({ input: { artist: 'Boom' } })
      ).rejects.toThrow('bootstrap boom')
      expect(jest.mocked(rollbackArtistBootstrap)).toHaveBeenCalledWith(null)
      expect(jest.mocked(adminUpdateUser)).not.toHaveBeenCalled()
    }
  )

  scenario(
    'failure cleanup never deletes a concurrent FAN contact',
    async (s: StandardScenario) => {
      mockCurrentUser(asCurrentUser(s.user.fan))
      jest.mocked(bootstrapArtist).mockImplementation(async () => {
        // Simulate the race: a FAN contact lands after our preflight check
        // (Contact.phone is unique, so this is what makes the bootstrap
        // fail), then the bootstrap throws before returning a result.
        await db.contact.create({
          data: { phone: s.user.fan.phone, type: 'FAN' },
        })
        throw new Error('bootstrap boom')
      })

      await expect(
        completeArtistSignup({ input: { artist: 'Race' } })
      ).rejects.toThrow('bootstrap boom')
      expect(
        await db.contact.findFirst({
          where: { phone: s.user.fan.phone, type: 'FAN' },
        })
      ).not.toBeNull()
    }
  )

  scenario(
    'failure cleanup does remove this attempt’s orphaned ARTIST contact',
    async (s: StandardScenario) => {
      mockCurrentUser(asCurrentUser(s.user.fan))
      jest.mocked(bootstrapArtist).mockImplementation(async () => {
        // The bootstrap created its ARTIST contact, then failed before the
        // artist row existed — bootstrapResult is null, only the type-scoped
        // cleanup can catch this orphan.
        await db.contact.create({
          data: { phone: s.user.fan.phone, type: 'ARTIST' },
        })
        throw new Error('bootstrap boom')
      })

      await expect(
        completeArtistSignup({ input: { artist: 'Orphan' } })
      ).rejects.toThrow('bootstrap boom')
      expect(
        await db.contact.findFirst({ where: { phone: s.user.fan.phone } })
      ).toBeNull()
    }
  )

  scenario(
    'a failed role grant rolls back exactly what this attempt created',
    async (s: StandardScenario) => {
      mockCurrentUser(asCurrentUser(s.user.fan))
      jest.mocked(adminUpdateUser).mockRejectedValue(new Error('role boom'))

      await expect(
        completeArtistSignup({ input: { artist: 'Role Boom' } })
      ).rejects.toThrow('role boom')
      expect(jest.mocked(rollbackArtistBootstrap)).toHaveBeenCalledWith(
        BOOTSTRAPPED
      )
    }
  )
})
