import type { Entitlement } from '@prisma/client'

import { db } from 'src/lib/db'

import {
  entitlements,
  entitlement,
  createEntitlement,
  deleteEntitlement,
  check,
  grantEntitlement,
  revokeEntitlement,
} from './entitlements'
import type { StandardScenario } from './entitlements.scenarios'

// An entitlement is the record that a member paid for something, so the rule that
// matters throughout is that revoking is a SOFT delete: the row stays, `deletedAt`
// is stamped, and every read path has to exclude it. A refund that left the row
// readable would keep paid content unlocked.

// Several resolvers are declared with GraphQL resolver types, so their declared
// return is the SDL wrapper rather than the Prisma record.
const asRow = (result: unknown) => result as Entitlement
const asRows = (result: unknown) => result as Entitlement[]

describe('entitlements query', () => {
  scenario('refuses a query with no filter at all', async () => {
    // The resolver destructures its args, so an unfiltered call must be rejected
    // explicitly — without the guard it would return every entitlement in the
    // table to whoever asked.
    // The guard runs before the resolver returns its promise, so this throws
    // synchronously rather than rejecting.
    expect(() =>
      entitlements({} as Parameters<typeof entitlements>[0])
    ).toThrow('Either userId, songId, trackId, or postId must be provided')
  })

  scenario(
    'returns a members live entitlements and omits revoked ones',
    async (scenario: StandardScenario) => {
      const result = asRows(
        await entitlements({ userId: scenario.user.buyer.id })
      )

      expect(result.map((e) => e.id)).toEqual([scenario.entitlement.live.id])
    }
  )

  scenario(
    'returns nothing for a member who owns nothing',
    async (scenario: StandardScenario) => {
      const result = await entitlements({ userId: scenario.user.stranger.id })

      expect(result).toEqual([])
    }
  )

  scenario('filters by song', async (scenario: StandardScenario) => {
    const result = asRows(
      await entitlements({ songId: scenario.song.owned.id })
    )

    expect(result.map((e) => e.id)).toEqual([scenario.entitlement.live.id])
  })

  scenario(
    'returns nothing for a song whose only entitlement was revoked',
    async (scenario: StandardScenario) => {
      const result = await entitlements({ songId: scenario.song.refunded.id })

      expect(result).toEqual([])
    }
  )
})

describe('entitlement query', () => {
  scenario(
    'returns a live entitlement by id',
    async (scenario: StandardScenario) => {
      const result = await entitlement({ id: scenario.entitlement.live.id })

      expect(asRow(result).id).toEqual(scenario.entitlement.live.id)
    }
  )

  scenario(
    'hides a revoked entitlement even when its id is known',
    async (scenario: StandardScenario) => {
      const result = await entitlement({ id: scenario.entitlement.revoked.id })

      expect(result).toBeNull()
    }
  )

  scenario('returns null for an unknown id', async () => {
    const result = await entitlement({
      id: '00000000-0000-0000-0000-000000000000',
    })

    expect(result).toBeNull()
  })
})

describe('check', () => {
  scenario(
    'is true when the member holds a live entitlement to the song',
    async (scenario: StandardScenario) => {
      const result = await check({
        userId: scenario.user.buyer.id,
        songId: scenario.song.owned.id,
      })

      expect(result).toBe(true)
    }
  )

  scenario(
    'is false once the entitlement is revoked',
    async (scenario: StandardScenario) => {
      const result = await check({
        userId: scenario.user.buyer.id,
        songId: scenario.song.refunded.id,
      })

      expect(result).toBe(false)
    }
  )

  scenario(
    'is false for a member who never bought the song',
    async (scenario: StandardScenario) => {
      const result = await check({
        userId: scenario.user.stranger.id,
        songId: scenario.song.owned.id,
      })

      expect(result).toBe(false)
    }
  )

  scenario(
    'is false for an anonymous caller',
    async (scenario: StandardScenario) => {
      const result = await check({
        userId: undefined as unknown as string,
        songId: scenario.song.owned.id,
      })

      expect(result).toBe(false)
    }
  )

  scenario(
    'is false when no song is named, even for a paying member',
    async (scenario: StandardScenario) => {
      // check() short-circuits unless BOTH userId and songId are present, so a
      // track- or post-only lookup is never satisfied here. Callers that gate on
      // a track or post must not route through check().
      const result = await check({
        userId: scenario.user.buyer.id,
        trackId: '00000000-0000-0000-0000-000000000000',
      })

      expect(result).toBe(false)
    }
  )
})

describe('grantEntitlement', () => {
  scenario(
    'creates an entitlement the member did not have',
    async (scenario: StandardScenario) => {
      const result = asRow(
        await grantEntitlement({
          input: {
            userId: scenario.user.stranger.id,
            songId: scenario.song.owned.id,
          },
        })
      )

      expect(result.userId).toEqual(scenario.user.stranger.id)
      expect(result.songId).toEqual(scenario.song.owned.id)
      expect(result.deletedAt).toBeNull()
    }
  )

  scenario(
    'revives a revoked entitlement in place rather than creating a duplicate',
    async (scenario: StandardScenario) => {
      // Re-purchase after a refund. Reusing the existing row is what keeps the
      // member from accumulating one entitlement per purchase for the same song.
      const result = asRow(
        await grantEntitlement({
          input: {
            userId: scenario.user.buyer.id,
            songId: scenario.song.refunded.id,
          },
        })
      )

      expect(result.id).toEqual(scenario.entitlement.revoked.id)
      expect(result.deletedAt).toBeNull()

      const rows = await db.entitlement.findMany({
        where: {
          userId: scenario.user.buyer.id,
          songId: scenario.song.refunded.id,
        },
      })
      expect(rows).toHaveLength(1)
    }
  )

  scenario(
    'refuses a grant that names no content',
    async (scenario: StandardScenario) => {
      // GrantEntitlementInput makes songId/trackId/postId all optional,
      // and Prisma drops an `undefined` from the where — so a target-less grant
      // would otherwise match ANY entitlement the member holds and revive it,
      // restoring access to content the request never named.
      await expect(
        grantEntitlement({ input: { userId: scenario.user.buyer.id } })
      ).rejects.toThrow('Either songId, trackId, or postId must be provided')

      // The unrelated revoked entitlement stays revoked.
      const row = await db.entitlement.findUnique({
        where: { id: scenario.entitlement.revoked.id },
      })
      expect(row?.deletedAt).not.toBeNull()
    }
  )

  scenario(
    'refuses a grant naming more than one target',
    async (scenario: StandardScenario) => {
      // An entitlement grants exactly one thing. Accepting a multi-target request
      // is how the malformed rows below got written in the first place.
      await expect(
        grantEntitlement({
          input: {
            userId: scenario.user.buyer.id,
            songId: scenario.song.owned.id,
            trackId: scenario.track.multi.id,
          },
        })
      ).rejects.toThrow(
        'Only one of songId, trackId, or postId may be provided'
      )
    }
  )

  scenario(
    'does not revive a multi-content revoked row for a song-only grant',
    async (scenario: StandardScenario) => {
      // Omitted discriminators used to be `undefined`, which
      // Prisma drops from the where — so this song-only grant would have matched
      // the revoked song+track row and revived it, handing back the track too.
      const result = asRow(
        await grantEntitlement({
          input: {
            userId: scenario.user.multi.id,
            songId: scenario.song.multi.id,
          },
        })
      )

      // A fresh, precisely-scoped row — not the malformed one.
      expect(result.id).not.toEqual(scenario.entitlement.multiRevoked.id)
      expect(result.songId).toEqual(scenario.song.multi.id)
      expect(result.trackId).toBeNull()

      // The malformed row stays revoked, so the track stays locked.
      const malformed = await db.entitlement.findUnique({
        where: { id: scenario.entitlement.multiRevoked.id },
      })
      expect(malformed?.deletedAt).not.toBeNull()
    }
  )

  scenario(
    'prefers the live row when a legacy duplicate pair exists',
    async (scenario: StandardScenario) => {
      // The old resolver created duplicates, so a member can hold a
      // live AND a revoked entitlement for the same song. Reviving the revoked
      // one here would leave two active entitlements for one purchase.
      const result = asRow(
        await grantEntitlement({
          input: {
            userId: scenario.user.duplicated.id,
            songId: scenario.song.doubled.id,
          },
        })
      )

      expect(result.id).toEqual(scenario.entitlement.dupLive.id)

      const rows = await db.entitlement.findMany({
        where: {
          userId: scenario.user.duplicated.id,
          songId: scenario.song.doubled.id,
          deletedAt: null,
        },
      })
      expect(rows).toHaveLength(1)
    }
  )

  scenario(
    'is idempotent when the entitlement is already live',
    async (scenario: StandardScenario) => {
      const result = asRow(
        await grantEntitlement({
          input: {
            userId: scenario.user.buyer.id,
            songId: scenario.song.owned.id,
          },
        })
      )

      expect(result.id).toEqual(scenario.entitlement.live.id)

      const rows = await db.entitlement.findMany({
        where: {
          userId: scenario.user.buyer.id,
          songId: scenario.song.owned.id,
        },
      })
      expect(rows).toHaveLength(1)
    }
  )
})

describe('revokeEntitlement', () => {
  scenario(
    'soft-deletes the entitlement and keeps the row',
    async (scenario: StandardScenario) => {
      const result = asRow(
        await revokeEntitlement({ id: scenario.entitlement.live.id })
      )

      expect(result.deletedAt).not.toBeNull()

      // The row must survive — it is the record that the purchase happened.
      const row = await db.entitlement.findUnique({
        where: { id: scenario.entitlement.live.id },
      })
      expect(row).not.toBeNull()

      // And it must stop satisfying access checks.
      expect(
        await check({
          userId: scenario.user.buyer.id,
          songId: scenario.song.owned.id,
        })
      ).toBe(false)
    }
  )

  scenario(
    'refuses to revoke an entitlement that is already revoked',
    async (scenario: StandardScenario) => {
      await expect(
        revokeEntitlement({ id: scenario.entitlement.revoked.id })
      ).rejects.toThrow('Entitlement not found')
    }
  )

  scenario('refuses an unknown id', async () => {
    await expect(
      revokeEntitlement({ id: '00000000-0000-0000-0000-000000000000' })
    ).rejects.toThrow('Entitlement not found')
  })
})

describe('createEntitlement and deleteEntitlement', () => {
  scenario(
    'creates an entitlement from explicit input',
    async (scenario: StandardScenario) => {
      const result = asRow(
        await createEntitlement({
          input: {
            userId: scenario.user.stranger.id,
            songId: scenario.song.owned.id,
          },
        })
      )

      expect(result.userId).toEqual(scenario.user.stranger.id)
      expect(result.deletedAt).toBeNull()
    }
  )

  scenario(
    'deleteEntitlement is a soft delete, not a row removal',
    async (scenario: StandardScenario) => {
      await deleteEntitlement({ id: scenario.entitlement.live.id })

      const row = await db.entitlement.findUnique({
        where: { id: scenario.entitlement.live.id },
      })

      expect(row).not.toBeNull()
      expect(row?.deletedAt).not.toBeNull()
      expect(await entitlement({ id: scenario.entitlement.live.id })).toBeNull()
    }
  )
})
