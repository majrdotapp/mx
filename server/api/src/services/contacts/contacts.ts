import type { Prisma } from '@prisma/client'

import { context, ForbiddenError } from '@redwoodjs/graphql-server'

import { hasRole } from 'src/lib/auth'
import { db } from 'src/lib/db'
import { syncArtistContactToResend } from 'src/lib/resendContact'

// Writes the contact row. Nothing else: no CRM call on the request path.
//
// It is deliberately NOT repointed at Resend. The one CRM sync that exists runs
// off the request path, from the `syncArtistContact` job below, and covers
// artist signup. Calling a marketing API inline from here would put back exactly
// the latency this was removed to stop. If another path ever needs to reach the
// CRM, it enqueues.
export const createContact = async (input: Prisma.ContactCreateInput) =>
  db.contact.create({ data: input })

// Worker-side handler for the 'syncArtistContact' job (ThirdParty queue).
// Pushes a signup's contact to Resend OFF the signup path, so a marketing-CRM
// HTTP round trip never blocks an artist signup.
//
// Naming the job for what it does rather than who receives it is what made
// swapping the vendor a change to this body alone: a job name is part of the
// queue's payload contract, and jobs enqueued before a deploy are still in
// Redis after it. The same held when the destination moved again, from a
// separate sync service to the in-process Resend write it uses now.
//
// Reads the contact fresh from the DB, which stays the source of truth.
//
// Everything about WHAT gets written — one sticky property, never the
// account-global unsubscribed flag, why there is no "false" — lives in
// src/lib/resendContact.ts, next to the requests that enforce it.
//
// The payload type still declares artistName and deepLink because the enqueue
// site and the queue's job type are unchanged; they are simply no longer read.
//
// Idempotent: create-if-absent, and a re-run rewrites the same property. A
// permanent rejection or a missing key returns 'skipped' rather than throwing,
// so bad config cannot spin BullMQ's retry budget; retryable failures throw and
// BullMQ retries them. The queue buys latency isolation, not new durability,
// which matches how critical a CRM sync is (not very).
export const syncArtistContact = async ({
  contactId,
}: {
  contactId: string
  artistName?: string
  deepLink?: string
}) => {
  const contact = await db.contact.findUnique({ where: { id: contactId } })

  // Rolled back (failed signup) or never had an email — nothing to sync.
  if (!contact?.email) return

  await syncArtistContactToResend(contact.email, {
    first_name: contact.firstName,
    last_name: contact.lastName,
  })
}

// Internal helper: updates a contact row. This performs NO authorization check
// — only call it from trusted server-side flows (signup bootstrap, Stripe
// webhook sync, admin tooling), never directly from a GraphQL resolver with a
// caller-supplied id.
//
// Like createContact, this makes no CRM call: a CRM write belongs on the
// queue, not in a mutation.
export const updateContactRecord = async ({
  id,
  input,
}: {
  id: string
  input: Prisma.ContactUpdateInput
}) => db.contact.update({ where: { id }, data: input })

// GraphQL `updateContact` mutation resolver. A Contact belongs to exactly one
// Artist or FanProfile, so we require the caller to own it (or be an admin)
// before mutating. Without this, any authenticated user could overwrite another
// user's PII by passing an arbitrary contact id (IDOR).
export const updateContact = async ({
  id,
  input,
}: {
  id: string
  input: Prisma.ContactUpdateInput
}) => {
  const contact = await db.contact.findUnique({
    where: { id },
    select: {
      fan: { select: { userId: true } },
      artist: { select: { id: true } },
    },
  })

  if (!contact) {
    throw new ForbiddenError("You can't do that")
  }

  const currentUserId = context.currentUser?.id
  const ownsViaFan = !!currentUserId && contact.fan?.userId === currentUserId
  const ownsViaArtist =
    !!contact.artist &&
    !!context.currentUser?.memberOf?.some(
      ({ id: artistId }) =>
        artistId?.toLowerCase() === contact.artist?.id?.toLowerCase()
    )

  if (!hasRole('ADMIN') && !ownsViaFan && !ownsViaArtist) {
    throw new ForbiddenError("You can't do that")
  }

  return updateContactRecord({ id, input })
}
