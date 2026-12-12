/**
 * Canonical Resend contact state for MX. Writes `hasMX="true"` on artist signup.
 *
 * In-process, straight to api.resend.com: one property write does not need a separate service.
 *
 * BOUNDARIES. A Resend account holds ONE contact pool, which other senders on the same account
 * can share, so:
 *
 *  - NEVER read or write the contact's global `unsubscribed` field. It is account-wide consent,
 *    not MX state. Setting it would silence every other sender's mail to that person; clearing
 *    it would resubscribe them to everything. The field simply does not appear below, which is a
 *    stronger guarantee than passing a flag that says not to touch it.
 *  - PATCH exactly `properties.hasMX`. Resend merges properties per key, so other senders'
 *    properties survive untouched.
 *  - A property must be DEFINED in the Resend account before values persist. Writes to an
 *    undefined key are dropped silently while the call still reports success, so `hasMX` was
 *    created in the account first, and any new key needs the same treatment plus a read-back.
 *  - Sticky: nothing ever writes "false". MX has no event that clearly means
 *    "stopped being an MX artist", so the property is present or absent. That segments fine.
 *  - Account-level /contacts routes only, never the retired audience-scoped ones.
 */

import { axios } from 'src/lib/axios'
import { logger } from 'src/lib/logger'
import { captureException } from 'src/lib/sentry'

const RESEND_API = 'https://api.resend.com'

/** MX's product-status property. Exact, case-sensitive, and defined in the Resend account. */
const MX_PROPERTY = 'hasMX'

export type SyncOutcome = 'created' | 'updated' | 'skipped'

export const normalizeEmail = (raw: string): string => raw.trim().toLowerCase()

/** Fields that only make sense when the contact row is first written. */
export type CreateExtras = {
  first_name?: string | null
  last_name?: string | null
}

/**
 * Drop null/empty names rather than sending them. A contact that already exists elsewhere in the
 * pool may carry a real name; an empty string in a create body is noise, and on the PATCH path we
 * do not send names at all so we cannot blank someone else's.
 */
const presentExtras = (extras?: CreateExtras): Record<string, string> => {
  const out: Record<string, string> = {}
  if (extras?.first_name) out.first_name = extras.first_name
  if (extras?.last_name) out.last_name = extras.last_name
  return out
}

/**
 * Should this HTTP status be retried?
 *
 * 429 is a live risk rather than a theoretical one: the Resend rate limit is per ACCOUNT, so
 * every other sender on the account spends the same budget this call draws on.
 */
const isRetryableStatus = (status: number): boolean =>
  status >= 500 || status === 408 || status === 429

/**
 * Run one Resend request, and never let an axios failure escape carrying the key.
 *
 * A thrown AxiosError hangs the whole request config off itself, `Authorization` header included,
 * and pino's standard `err` serializer copies every enumerable own property. So an unwrapped
 * throw from here reaches the worker's `logger.error({ err })` and writes a FULL-ACCESS Resend
 * key — one that can read and write the whole contact pool — to stdout
 * and to PostHog Logs, where it is queryable and retained.
 *
 * src/lib/logger.ts redacts these paths at the sink, which is the fix that covers every client.
 * This wrapper is the second lock: it means the credential is not on the error in the first
 * place, so a future logger change, a different sink, or a `console.error` in a hurry cannot
 * undo it. Two cheap layers is the right price for an account-wide key.
 *
 * The message and code survive, which is all the queue needs to decide anything.
 */
const request = async (
  send: () => Promise<{ status: number; data: unknown }>,
  operation: 'create' | 'update'
): Promise<{ status: number; data: unknown }> => {
  try {
    return await send()
  } catch (err) {
    const code = (err as { code?: string })?.code
    const message = (err as Error)?.message ?? 'unknown transport error'
    throw new Error(
      `resend contact ${operation} transport error${code ? ` (${code})` : ''}: ${message}`
    )
  }
}

/**
 * One exit for both failure branches.
 *
 * The provider's response body can echo the email and other payload fields, so it goes to the
 * platform log only; the line Sentry captures carries the operation and status and no PII.
 */
const failed = (
  operation: 'create' | 'update',
  status: number,
  body: unknown
): SyncOutcome => {
  logger.warn(
    { module: 'resendContact', operation, body },
    'resend contact response'
  )

  if (isRetryableStatus(status)) {
    // Throw so BullMQ retries the job. No Sentry event: a 429 or a brief 5xx that the retry
    // clears is weather, and the queue reports the failure itself once its attempts run out.
    throw new Error(`resend contact ${operation} failed (${status})`)
  }

  const error = new Error(`resend contact ${operation} failed (${status})`)
  captureException(error)
  logger.error(
    { module: 'resendContact', operation, status },
    'resend rejected the contact write; not retrying'
  )
  return 'skipped'
}

/**
 * Ensure the contact exists and carries `hasMX="true"`.
 *
 * Create-if-absent: POST first, and on a create conflict PATCH exactly the one property. One
 * request in the common new-artist case, two when the person already exists because they bought
 * from another sender on the account first. Idempotent under retries — a re-run lands on the exists→PATCH
 * path and rewrites the same value.
 *
 * RETRY OWNERSHIP. This runs on the BullMQ ThirdParty queue from the `syncArtistContact` job,
 * which already owns retries, so a retryable failure THROWS and the queue re-runs the job. Adding a second backoff here would
 * nest one retry budget inside another for no gain — nothing is waiting on this.
 *
 * A permanent rejection returns 'skipped' instead of throwing, so a bad key or a malformed
 * payload cannot spin the job's whole retry budget on every signup. Unconfigured likewise.
 */
export const syncArtistContactToResend = async (
  rawEmail: string,
  extras: CreateExtras = {}
): Promise<SyncOutcome> => {
  const apiKey = process.env.RESEND_API_KEY

  if (!apiKey) {
    // Warn, not info. A deploy that silently stopped syncing contacts looked exactly like a
    // working one, and that is precisely how the old ActiveCampaign sync rotted unnoticed for
    // months. The key's absence IS the activation gate — there is no second enable flag, because
    // one background write of one property does not need two things set to turn it on.
    logger.warn(
      { module: 'resendContact' },
      'RESEND_API_KEY unset; hasMX not written'
    )
    return 'skipped'
  }

  const email = normalizeEmail(rawEmail)
  if (!email.includes('@')) {
    // Callers pass an address already persisted on a Contact row. Anything else reaching here is
    // a caller bug, not a contact to create.
    logger.error({ module: 'resendContact' }, 'refusing to sync a malformed email')
    return 'skipped'
  }

  const headers = {
    authorization: `Bearer ${apiKey}`,
    'content-type': 'application/json',
  }
  // Handle every HTTP status explicitly rather than letting axios throw on non-2xx: a create
  // conflict is an expected, successful path here, not an error. Network faults and timeouts
  // still throw — that is what hands them to BullMQ — but only through `request`, which strips
  // the credential off the error first.
  const config = { headers, validateStatus: () => true }

  const createRes = await request(
    () =>
      axios.post(
        `${RESEND_API}/contacts`,
        { email, ...presentExtras(extras), properties: { [MX_PROPERTY]: 'true' } },
        config
      ),
    'create'
  )

  if (createRes.status >= 200 && createRes.status < 300) {
    logger.info({ module: 'resendContact' }, 'created contact with hasMX')
    return 'created'
  }

  // 409 or 422 means the contact already exists, so update it. Note 422 is Resend's GENERIC
  // validation status — a genuinely malformed body answers 422 too — so this does not treat the
  // status as proof of anything. It routes to the PATCH and lets the PATCH's own result decide,
  // which is what stops a real validation failure masquerading as success.
  if (createRes.status === 409 || createRes.status === 422) {
    const patchRes = await request(
      () =>
        axios.patch(
          `${RESEND_API}/contacts/${encodeURIComponent(email)}`,
          { properties: { [MX_PROPERTY]: 'true' } },
          config
        ),
      'update'
    )

    if (patchRes.status >= 200 && patchRes.status < 300) {
      logger.info({ module: 'resendContact' }, 'updated contact with hasMX')
      return 'updated'
    }

    return failed('update', patchRes.status, patchRes.data)
  }

  return failed('create', createRes.status, createRes.data)
}
