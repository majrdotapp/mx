import type { CurrentUser } from '@redwoodjs/auth'

import { db } from 'src/lib/db'

import {
  adminGetUser,
  adminGetUsers,
  adminUpdateUser,
  deleteUser,
  me,
} from './users'
import type { StandardScenario } from './users.scenarios'

// Deleting an account here is a SOFT delete — the row stays and `deletedAt` is
// stamped — so the rule that matters is that every read path excludes it. A
// deleted account that still resolved would keep the person visible to the app
// after they asked to be gone.

const asCurrentUser = (user: { id: string; roles?: string }) =>
  user as unknown as CurrentUser

describe('adminGetUsers', () => {
  scenario(
    'omits soft-deleted accounts',
    async (scenario: StandardScenario) => {
      const result = await adminGetUsers()
      const ids = result.map((u) => u.id)

      expect(ids).toContain(scenario.user.member.id)
      expect(ids).not.toContain(scenario.user.deleted.id)
    }
  )
})

describe('adminGetUser', () => {
  scenario('returns a live account', async (scenario: StandardScenario) => {
    const result = await adminGetUser({ id: scenario.user.member.id })

    expect(result?.id).toEqual(scenario.user.member.id)
  })

  scenario(
    'returns null for a soft-deleted account',
    async (scenario: StandardScenario) => {
      const result = await adminGetUser({ id: scenario.user.deleted.id })

      expect(result).toBeNull()
    }
  )
})

describe('adminUpdateUser', () => {
  scenario(
    'normalizes a US phone number to E.164 before storing it',
    async (scenario: StandardScenario) => {
      // Numbers arrive from the client in whatever shape somebody typed. Storing
      // the normalized form is what lets OTP lookups match a returning member.
      const result = await adminUpdateUser({
        id: scenario.user.member.id,
        input: { phone: '(212) 555-0134' },
      })

      expect(result.phone).toEqual('+12125550134')
    }
  )

  scenario(
    'leaves an update with no phone untouched',
    async (scenario: StandardScenario) => {
      const result = await adminUpdateUser({
        id: scenario.user.member.id,
        input: { roles: 'ADMIN' },
      })

      expect(result.roles).toEqual('ADMIN')
      expect(result.phone).toBeNull()
    }
  )

  scenario('creates the account when the id is not present yet', async () => {
    // The upsert create path: identity provisioning writes a majr row for a user
    // id that originated elsewhere.
    const id = '11111111-2222-3333-4444-555555555555'

    const result = await adminUpdateUser({ id, input: {} })

    expect(result.id).toEqual(id)
    expect(await db.user.findUnique({ where: { id } })).not.toBeNull()
  })
})

describe('deleteUser', () => {
  scenario(
    'lets a member delete their own account, soft-deleting the row',
    async (scenario: StandardScenario) => {
      mockCurrentUser(asCurrentUser({ id: scenario.user.member.id }))

      expect(await deleteUser({ id: scenario.user.member.id })).toBe(true)

      // The row survives — soft delete, so nothing cascades.
      const row = await db.user.findUnique({
        where: { id: scenario.user.member.id },
      })
      expect(row).not.toBeNull()
      expect(row?.deletedAt).not.toBeNull()

      // And it stops resolving through the read paths.
      expect(await adminGetUser({ id: scenario.user.member.id })).toBeNull()
    }
  )

  scenario(
    'lets an ADMIN delete another account',
    async (scenario: StandardScenario) => {
      mockCurrentUser(
        asCurrentUser({ id: scenario.user.admin.id, roles: 'ADMIN' })
      )

      expect(await deleteUser({ id: scenario.user.member.id })).toBe(true)
    }
  )

  scenario(
    'refuses a member deleting someone elses account',
    async (scenario: StandardScenario) => {
      mockCurrentUser(asCurrentUser({ id: scenario.user.member.id }))

      await expect(deleteUser({ id: scenario.user.other.id })).rejects.toThrow(
        "You can't do that"
      )

      const row = await db.user.findUnique({
        where: { id: scenario.user.other.id },
      })
      expect(row?.deletedAt).toBeNull()
    }
  )

  scenario(
    'refuses an anonymous caller',
    async (scenario: StandardScenario) => {
      mockCurrentUser(null)

      await expect(deleteUser({ id: scenario.user.member.id })).rejects.toThrow(
        "You can't do that"
      )
    }
  )

  scenario(
    'refuses to delete an already-deleted account',
    async (scenario: StandardScenario) => {
      mockCurrentUser(
        asCurrentUser({ id: scenario.user.admin.id, roles: 'ADMIN' })
      )

      await expect(
        deleteUser({ id: scenario.user.deleted.id })
      ).rejects.toThrow("You can't do that")
    }
  )

  scenario('refuses an unknown account', async (scenario: StandardScenario) => {
    mockCurrentUser(
      asCurrentUser({ id: scenario.user.admin.id, roles: 'ADMIN' })
    )

    await expect(
      deleteUser({ id: '00000000-0000-0000-0000-000000000000' })
    ).rejects.toThrow("You can't do that")
  })
})

describe('me', () => {
  scenario(
    'returns the authenticated member',
    async (scenario: StandardScenario) => {
      mockCurrentUser(asCurrentUser({ id: scenario.user.member.id }))

      expect(await me()).toMatchObject({ id: scenario.user.member.id })
    }
  )

  scenario('returns nothing for an anonymous caller', async () => {
    mockCurrentUser(null)

    expect(await me()).toBeNull()
  })
})
