import type { AccountDeletionRequest } from '@prisma/client'

import type { CurrentUser } from '@redwoodjs/auth'
import { ForbiddenError } from '@redwoodjs/graphql-server'

import { db } from 'src/lib/db'

import {
  createAccountDeletionRequest,
  requireAuthorization,
} from './accountDeletionRequests'
import type { StandardScenario } from './accountDeletionRequests.scenarios'

// This is the request to erase an account, so the only thing that matters is that
// it is recorded against the member who actually asked. The resolver takes no
// input at all — the subject comes from the authenticated context, which is what
// stops one member from filing a deletion request against another.

const asCurrentUser = (user: { id: string }) => user as unknown as CurrentUser
const asRow = (result: unknown) => result as AccountDeletionRequest

describe('createAccountDeletionRequest', () => {
  scenario(
    'records the request against the authenticated member',
    async (scenario: StandardScenario) => {
      mockCurrentUser(asCurrentUser({ id: scenario.user.member.id }))

      const result = asRow(await createAccountDeletionRequest())

      expect(result.userId).toEqual(scenario.user.member.id)

      const rows = await db.accountDeletionRequest.findMany()
      expect(rows).toHaveLength(1)
      expect(rows[0].userId).toEqual(scenario.user.member.id)
    }
  )

  scenario('refuses an anonymous caller', async () => {
    mockCurrentUser(null)

    // The guard runs before the resolver returns its promise, so this throws
    // synchronously rather than rejecting.
    expect(() => createAccountDeletionRequest()).toThrow(ForbiddenError)

    expect(await db.accountDeletionRequest.findMany()).toHaveLength(0)
  })

  scenario(
    'lets a member file a second request',
    async (scenario: StandardScenario) => {
      // Nothing dedupes these — a member who asks twice leaves two rows. Pinned so
      // that if a uniqueness constraint is ever added, this fails loudly rather
      // than silently changing what a repeat request does.
      mockCurrentUser(asCurrentUser({ id: scenario.user.member.id }))

      await createAccountDeletionRequest()
      await createAccountDeletionRequest()

      expect(await db.accountDeletionRequest.findMany()).toHaveLength(2)
    }
  )
})

describe('requireAuthorization', () => {
  scenario(
    'permits a member acting on their own account',
    async (scenario: StandardScenario) => {
      mockCurrentUser(asCurrentUser({ id: scenario.user.member.id }))

      expect(() => requireAuthorization(scenario.user.member.id)).not.toThrow()
    }
  )

  scenario(
    'refuses a member acting on someone elses account',
    async (scenario: StandardScenario) => {
      mockCurrentUser(asCurrentUser({ id: scenario.user.member.id }))

      expect(() => requireAuthorization(scenario.user.other.id)).toThrow(
        "You can't do that"
      )
    }
  )

  scenario(
    'refuses an anonymous caller',
    async (scenario: StandardScenario) => {
      mockCurrentUser(null)

      expect(() => requireAuthorization(scenario.user.member.id)).toThrow(
        "You can't do that"
      )
    }
  )
})
