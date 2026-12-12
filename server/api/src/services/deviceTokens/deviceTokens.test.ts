import type { DeviceToken } from '@prisma/client'

import type { CurrentUser } from '@redwoodjs/auth'

import { db } from 'src/lib/db'
import knock from 'src/lib/knock'

import { updateDeviceToken } from './deviceTokens'
import type { StandardScenario } from './deviceTokens.scenarios'

// A device token is how a member's phone gets push notifications, so two things
// matter: the row is keyed on (userId, token) so re-registering the same device
// updates rather than duplicates, and Knock is handed EVERY token the member has,
// not just the one that just arrived — otherwise registering a second device
// silently unsubscribes the first.

// Knock is a network call. Mocking only this module leaves the real db in place,
// so these stay scenario-backed.
jest.mock('src/lib/knock', () => ({
  __esModule: true,
  default: { objects: { addSubscriptions: jest.fn() } },
}))

const addSubscriptions = knock.objects.addSubscriptions as jest.Mock
const asCurrentUser = (user: { id: string }) => user as unknown as CurrentUser
const asRow = (result: unknown) => result as DeviceToken

// The recipient payload Knock receives, dug out of the last call.
const lastRecipient = () =>
  addSubscriptions.mock.calls.at(-1)?.[2].recipients[0]

beforeEach(() => {
  jest.clearAllMocks()
  process.env.KNOCK_API_KEY = 'sk_test_unit'
})

describe('updateDeviceToken', () => {
  scenario(
    'records the token against the authenticated member',
    async (scenario: StandardScenario) => {
      mockCurrentUser(asCurrentUser({ id: scenario.user.member.id }))

      const result = asRow(await updateDeviceToken({ token: 'device-a' }))

      expect(result.userId).toEqual(scenario.user.member.id)
      expect(result.token).toEqual('device-a')
    }
  )

  scenario(
    're-registering the same device updates in place instead of duplicating',
    async (scenario: StandardScenario) => {
      // The upsert is keyed on the (userId, token) pair. A phone that re-registers
      // on every launch would otherwise accumulate a row per launch.
      mockCurrentUser(asCurrentUser({ id: scenario.user.member.id }))

      const first = asRow(await updateDeviceToken({ token: 'device-a' }))
      const second = asRow(await updateDeviceToken({ token: 'device-a' }))

      expect(second.id).toEqual(first.id)
      expect(
        await db.deviceToken.findMany({
          where: { userId: scenario.user.member.id },
        })
      ).toHaveLength(1)
    }
  )

  scenario(
    'keeps a separate row per device',
    async (scenario: StandardScenario) => {
      mockCurrentUser(asCurrentUser({ id: scenario.user.member.id }))

      await updateDeviceToken({ token: 'phone' })
      await updateDeviceToken({ token: 'tablet' })

      const rows = await db.deviceToken.findMany({
        where: { userId: scenario.user.member.id },
      })
      expect(rows.map((r) => r.token).sort()).toEqual(['phone', 'tablet'])
    }
  )

  scenario(
    'subscribes the member to Knock with EVERY token they hold',
    async (scenario: StandardScenario) => {
      // Regression shape: sending only the newly-arrived token would drop the
      // member's other devices off the subscription.
      mockCurrentUser(asCurrentUser({ id: scenario.user.member.id }))

      await updateDeviceToken({ token: 'phone' })
      await updateDeviceToken({ token: 'tablet' })

      const recipient = lastRecipient()
      expect(recipient.id).toEqual(scenario.user.member.id)

      const channel = Object.values(
        recipient.channel_data as Record<string, { tokens: string[] }>
      )[0]
      expect(channel.tokens.sort()).toEqual(['phone', 'tablet'])
    }
  )

  scenario(
    'copies the fan profile contact details onto the Knock recipient',
    async (scenario: StandardScenario) => {
      mockCurrentUser(asCurrentUser({ id: scenario.user.member.id }))

      await updateDeviceToken({ token: 'phone' })

      expect(lastRecipient()).toMatchObject({
        email: 'member@example.com',
        phone: '+15555550100',
        location: 'Nashville, TN',
      })
    }
  )

  scenario(
    'still subscribes a member who has no fan profile',
    async (scenario: StandardScenario) => {
      mockCurrentUser(asCurrentUser({ id: scenario.user.plain.id }))

      await updateDeviceToken({ token: 'phone' })

      expect(addSubscriptions).toHaveBeenCalledTimes(1)
      expect(lastRecipient()).toMatchObject({
        id: scenario.user.plain.id,
        email: undefined,
      })
    }
  )

  scenario('refuses an anonymous caller', async () => {
    // the guard read `context.currentUser.id` before checking it, so a
    // null currentUser threw a TypeError here and the ForbiddenError below it was
    // unreachable. The SDL @requireAuth hid this from GraphQL callers.
    mockCurrentUser(null)

    await expect(updateDeviceToken({ token: 'phone' })).rejects.toThrow(
      "You can't do that"
    )

    expect(await db.deviceToken.findMany()).toHaveLength(0)
    expect(addSubscriptions).not.toHaveBeenCalled()
  })

  scenario(
    'skips the Knock call when notifications are disabled',
    async (scenario: StandardScenario) => {
      process.env.KNOCK_API_KEY = ''
      mockCurrentUser(asCurrentUser({ id: scenario.user.member.id }))

      const result = asRow(await updateDeviceToken({ token: 'phone' }))

      // The token is still recorded — only the outbound call is suppressed.
      expect(result.token).toEqual('phone')
      expect(addSubscriptions).not.toHaveBeenCalled()
    }
  )
})
