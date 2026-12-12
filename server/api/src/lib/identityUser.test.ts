import { getCurrentUser } from './auth'
import { db } from './db'
import { ensureIdentityUser } from './identityUser'
import type { StandardScenario } from './identityUser.scenarios'

const NEW_SUB = '99999999-9999-4999-8999-999999999999'

const claims = (over: Record<string, unknown> = {}) => ({
  sub: NEW_SUB,
  phone: '14155550199',
  phone_verified: true,
  is_anonymous: false,
  ...over,
})

describe('ensureIdentityUser', () => {
  scenario(
    'resolves an existing user by sub without touching roles',
    async (s: StandardScenario) => {
      const out = await ensureIdentityUser(
        claims({ sub: s.user.admin.id, phone: '14155550151' })
      )

      expect(out?.id).toBe(s.user.admin.id)
      const after = await db.user.findUnique({ where: { id: s.user.admin.id } })
      expect(after?.roles).toBe('ADMIN')
    }
  )

  scenario(
    'rejects anonymous identities outright',
    async (s: StandardScenario) => {
      expect(
        await ensureIdentityUser(claims({ is_anonymous: true }))
      ).toBeNull()
      // …even when the sub matches an existing account
      expect(
        await ensureIdentityUser(
          claims({ sub: s.user.fan.id, is_anonymous: true })
        )
      ).toBeNull()
    }
  )

  scenario('provisions a FAN on first sight with the claim phone', async () => {
    const out = await ensureIdentityUser(claims())

    expect(out).toMatchObject({
      id: NEW_SUB,
      phone: '+14155550199',
      roles: 'FAN',
    })
    // Fan features require a FanProfile — first sight provisions it too.
    const profile = await db.fanProfile.findFirst({
      where: { userId: NEW_SUB },
    })
    expect(profile?.phone).toBe('+14155550199')
  })

  scenario(
    'refuses provisioning unless phone_verified is strictly true',
    async () => {
      for (const phone_verified of [false, undefined, null, 'true']) {
        expect(await ensureIdentityUser(claims({ phone_verified }))).toBeNull()
      }
      expect(await db.user.findUnique({ where: { id: NEW_SUB } })).toBeNull()
    }
  )

  scenario('refuses provisioning without a phone claim', async () => {
    expect(await ensureIdentityUser(claims({ phone: undefined }))).toBeNull()
    expect(await ensureIdentityUser(claims({ phone: '' }))).toBeNull()
  })

  scenario(
    'refuses provisioning when another live user owns the phone',
    async () => {
      const out = await ensureIdentityUser(claims({ phone: '14155550160' }))

      expect(out).toBeNull()
      expect(await db.user.findUnique({ where: { id: NEW_SUB } })).toBeNull()
    }
  )
})

describe('getCurrentUser with identity tokens', () => {
  scenario(
    'soft-deleted accounts do not authenticate',
    async (s: StandardScenario) => {
      const out = await getCurrentUser(
        claims({ sub: s.user.softDeleted.id, phone: '14155550152' }),
        { token: '', type: 'identity' },
        { event: undefined, context: undefined }
      )

      expect(out).toBeNull()
    }
  )

  scenario('first identity sight yields a full session user', async () => {
    const user = await getCurrentUser(
      claims(),
      { token: '', type: 'identity' },
      { event: undefined, context: undefined }
    )

    expect(user).toMatchObject({ id: NEW_SUB, roles: 'FAN' })
    expect(user.entitlements.songs).toBeInstanceOf(Set)
  })

  scenario('an unverified-phone token cannot create an account', async () => {
    const out = await getCurrentUser(
      claims({ phone_verified: false }),
      { token: '', type: 'identity' },
      { event: undefined, context: undefined }
    )

    expect(out).toBeNull()
    expect(await db.user.findUnique({ where: { id: NEW_SUB } })).toBeNull()
  })
})
