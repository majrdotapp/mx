import { UserInputError } from '@redwoodjs/graphql-server'

import { db } from 'src/lib/db'
import { logger } from 'src/lib/logger'
import { captureException } from 'src/lib/sentry'
import {
  bootstrapArtist,
  getArtistByMemberPhone,
  rollbackArtistBootstrap,
} from 'src/services/artists/artists'
import { adminUpdateUser } from 'src/services/users/users'

// Identity-flow artist elevation. The phone comes ONLY from the
// authenticated user row — stamped from the verified identity claim at
// first-sight provisioning — never from client input. Ordering invariant:
// the artist is created first and the ARTIST role granted last, so a failed
// attempt leaves the role unset and rolls back exactly what this call
// created.
export const completeArtistSignup = async ({
  input,
}: {
  input: { artist: string; email?: string }
}) => {
  const currentUser = context.currentUser as {
    id: string
    phone: string | null
    roles: string | null
  }

  const phone = currentUser.phone
  if (!phone) {
    throw new UserInputError('No verified phone on this account')
  }

  if (await getArtistByMemberPhone(phone)) {
    throw new UserInputError('You already have an artist')
  }

  // A Contact already holding this phone belongs to existing artist
  // records, so a second artist signup with it must be refused.
  const existingContact = await db.contact.findFirst({ where: { phone } })
  if (existingContact) {
    throw new UserInputError('Phone number already in use')
  }

  let bootstrapResult: { artistId: string; contactId: string } | null = null
  try {
    bootstrapResult = await bootstrapArtist({
      artist: input.artist,
      email: input.email,
      phone,
      userId: currentUser.id,
    })

    // ARTIST is granted only after the artist exists. ADMIN is never
    // downgraded (role preservation) — the admin simply gains an
    // artist.
    if (currentUser.roles !== 'ADMIN') {
      await adminUpdateUser({ id: currentUser.id, input: { roles: 'ARTIST' } })
    }
  } catch (error) {
    captureException(error)
    // Roll back the Artist + Contact this attempt created (no-op when the
    // bootstrap short-circuited), then drop any orphan Contact for this phone
    // so a retry isn't rejected as "phone already in use".
    try {
      await rollbackArtistBootstrap(bootstrapResult)
    } catch (cleanupError) {
      captureException(cleanupError)
    }
    try {
      // Only ARTIST-type orphans: this bootstrap creates ARTIST contacts,
      // while a concurrent updateFanProfile may have attached a FAN contact
      // for the same phone after our preflight (Contact.phone is unique, so
      // that race is exactly what makes the bootstrap fail) — that contact is
      // not ours to delete.
      await db.contact.deleteMany({
        where: { phone, artist: { is: null }, type: 'ARTIST' },
      })
    } catch (cleanupError) {
      captureException(cleanupError)
    }
    throw error
  }

  logger.info({ userId: currentUser.id }, 'artist signup completed')
  return db.user.findUnique({ where: { id: currentUser.id } })
}
