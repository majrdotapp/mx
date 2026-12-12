import type { JWTPayload } from 'jose'

import { db } from 'src/lib/db'
import { logger } from 'src/lib/logger'
import { captureException } from 'src/lib/sentry'

// First-sight provisioning for shared-identity callers. Product
// decision: any non-anonymous identity user with a VERIFIED phone
// may create a majr product account as a FAN. Roles are assigned exactly once
// at creation and never updated here; artist elevation happens
// only through completeArtistSignup. Authorization stays entirely in the majr
// database — an identity credential alone grants nothing beyond FAN.
export const ensureIdentityUser = async (decoded: JWTPayload) => {
  const sub = decoded.sub as string

  // An anonymous identity can never be (or become) a majr account, even if
  // its sub happened to match an existing row.
  if (decoded.is_anonymous === true) {
    logger.warn(
      { reason: 'anonymous_identity' },
      'identity provisioning refused'
    )
    return null
  }

  const existing = await db.user.findUnique({ where: { id: sub } })
  if (existing) {
    // Roles and phone are never touched on resolution; soft-delete is
    // enforced by the caller (getCurrentUser nulls deleted accounts).
    return existing
  }

  // STRICT: only the service-controlled claim proves the phone. undefined =
  // a token minted before identity migration 0004 — the next refresh (≤1h)
  // carries the claim; until then, no provisioning.
  if (decoded.phone_verified !== true) {
    logger.warn({ reason: 'phone_unverified' }, 'identity provisioning refused')
    return null
  }

  const claimPhone = typeof decoded.phone === 'string' ? decoded.phone : ''
  if (!claimPhone) {
    logger.warn({ reason: 'phone_missing' }, 'identity provisioning refused')
    return null
  }
  // GoTrue stores E.164 without the leading "+"; majr stores it with one.
  const phone = `+${claimPhone}`

  // A LIVE majr user already owning this phone under a different uuid means
  // two identities claim one number. Never merge, never provision — a human
  // resolves it through the manual recovery process. The check and
  // the create run in ONE transaction behind a phone-keyed advisory lock:
  // User.phone has no DB uniqueness (soft-deleted rows may legitimately share
  // a number with a live one), so two concurrent first sights claiming the
  // same phone must serialize here instead of both passing the check.
  try {
    const { conflict, created } = await db.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${phone}))`
      const existingOwner = await tx.user.findFirst({
        where: { phone, deletedAt: null, NOT: { id: sub } },
        select: { id: true },
      })
      if (existingOwner) {
        return { conflict: existingOwner, created: null }
      }
      // Fan features require a FanProfile, so first sight provisions it
      // with the account.
      const row = await tx.user.create({
        data: {
          id: sub,
          phone,
          roles: 'FAN',
          lastSeenAt: new Date(),
          fanProfile: { create: { phone } },
        },
      })
      return { conflict: null, created: row }
    })

    if (conflict) {
      logger.error(
        { reason: 'phone_conflict', sub, conflictUserId: conflict.id },
        'identity provisioning refused'
      )
      captureException(
        new Error(
          `identity provisioning phone conflict: sub ${sub} vs existing user ${conflict.id}`
        )
      )
      return null
    }

    logger.info({ sub }, 'identity first-sight FAN provisioned')
    return created
  } catch (error) {
    // Two concurrent first requests for the SAME sub race the unique id —
    // the row exists now.
    const raced = await db.user.findUnique({ where: { id: sub } })
    if (raced) {
      return raced
    }
    captureException(error)
    logger.error(
      { reason: 'provisioning_failed', sub },
      'identity provisioning failed'
    )
    return null
  }
}
