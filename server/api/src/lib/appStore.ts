import fs from 'node:fs'
import path from 'node:path'

import {
  Environment,
  SignedDataVerifier,
} from '@apple/app-store-server-library'

import { logger } from 'src/lib/logger'
import { captureException } from 'src/lib/sentry'

export interface VerifiedAppStoreNotification {
  /** App Store Server Notification V2 type, e.g. "REFUND", "REVOKE". */
  notificationType?: string
  subtype?: string
  /** Apple's id for this notification — worth logging, never acted on. */
  notificationUUID?: string
  /** Ties the affected StoreKit purchase to our Transaction row. */
  appAccountToken?: string
  transactionId?: string
  /** Set once Apple has revoked the purchase (refund, family-sharing removal). */
  revocationDate?: number
  environment?: string
}

/**
 * The outcome of verifying a notification. Keeping the two failures apart is
 * the whole point: one is the sender's problem and one is ours, and answering
 * both the same way is how a misconfigured deploy stays invisible.
 *
 * Discriminated on a string rather than a boolean because this package compiles
 * without strictNullChecks, where boolean literal types do not narrow.
 */
export type AppStoreNotificationResult =
  /** Apple signed it and we decoded it. */
  | { status: 'verified'; notification: VerifiedAppStoreNotification }
  /** This deploy lacks the env the verifier needs. Ours, and a retry can win. */
  | { status: 'unconfigured' }
  /** Not something Apple signed. The sender's, and no retry will fix it. */
  | { status: 'unverifiable' }

export interface VerifiedAppStoreTransaction {
  /** Ties the StoreKit purchase to our Transaction row (== Transaction.id). */
  appAccountToken?: string
  /** Apple-trusted product id — currency-agnostic identity of the tier bought. */
  productId?: string
  bundleId?: string
  transactionId?: string
  /** "Production" | "Sandbox" (StoreKit Environment). */
  environment?: string
}

// `||` not `??`: a copied .env.example leaves APPLE_BUNDLE_ID="" (empty string,
// not undefined), and an empty bundle id would make the verifier reject every
// real transaction.
const bundleId = process.env.APPLE_BUNDLE_ID || 'app.majr.mx'

const resolveEnvironment = (): Environment | null => {
  switch ((process.env.APPSTORE_ENVIRONMENT ?? '').toLowerCase()) {
    case 'production':
      return Environment.PRODUCTION
    case 'sandbox':
      return Environment.SANDBOX
    default:
      return null
  }
}

// Apple's root CA certificates, needed to verify the JWS signature chain.
// Provisioned out of band via APPLE_ROOT_CERTS_DIR (download from
// https://www.apple.com/certificateauthority/). Absent => verification is
// disabled and callers fail closed.
const loadAppleRootCertificates = (): Buffer[] => {
  const dir = process.env.APPLE_ROOT_CERTS_DIR
  if (!dir) return []

  try {
    return fs
      .readdirSync(dir)
      .filter((file) => /\.(cer|der|pem|crt)$/i.test(file))
      .map((file) => fs.readFileSync(path.join(dir, file)))
  } catch (err) {
    logger.warn(
      `appStore: could not read APPLE_ROOT_CERTS_DIR (${dir}): ${err}`
    )
    return []
  }
}

/**
 * The verifier, or the reason there isn't one — resolved together, from one
 * read of the certificate directory.
 */
// Discriminated on a string for the same reason AppStoreNotificationResult is:
// without strictNullChecks, null is assignable to SignedDataVerifier, so the
// presence of `verifier` cannot tell the two apart.
type VerifierState =
  | { status: 'ready'; verifier: SignedDataVerifier }
  | { status: 'unconfigured'; verifier: null; gap: string }

// Both ways of handling a failed build are wrong on their own. Caching it
// forever let one early call poison the process until someone restarted it.
// Not caching it at all — what this file did a commit ago — meant every
// purchase attempt on a misconfigured deploy re-read the certificate directory
// from the event loop and raised another Sentry event, so the deploy that could
// not sell anything also drowned the signal saying why.
//
// So the cache is keyed on the configuration it was built from, and a failure
// additionally expires. Change a variable and the next call rebuilds
// immediately, no restart and no waiting. Leave it alone and a misconfigured
// deploy re-reads the directory once a minute rather than once a purchase,
// which is what lets a certificate that mounts late still be picked up.
const FAILURE_CACHE_MS = 60_000

const configKey = () =>
  [
    process.env.APPSTORE_ENVIRONMENT,
    process.env.APPLE_ROOT_CERTS_DIR,
    process.env.APPLE_APP_APPLE_ID,
    process.env.APPLE_BUNDLE_ID,
  ].join('\u0000')

let cached: {
  key: string
  state: VerifierState
  expiresAt: number
  reported: boolean
} | null = null

/**
 * Apple's numeric app id, or null when the variable does not hold one.
 *
 * Both the verifier and the diagnostic below go through this, deliberately.
 * They used to each decide for themselves: the verifier ran Number() and
 * treated the NaN from "abc" (or the 0 from "0" and " ") as absent, while the
 * diagnostic only asked whether the variable was set. So a typo'd app id
 * blocked every purchase and every refund notification, and the Sentry event
 * raised to explain it said "no missing variable found".
 */
const resolveAppAppleId = (): number | null => {
  const raw = process.env.APPLE_APP_APPLE_ID?.trim()
  if (!raw) return null

  const value = Number(raw)
  return Number.isInteger(value) && value > 0 ? value : null
}

/**
 * Every variable is set, so the only thing left that can fail is the
 * certificates themselves. This must not throw: it runs on the path that
 * reports why a purchase could not complete, and an exception there would
 * replace the diagnosis with a stack trace from Apple's library.
 */
const buildVerifier = (
  rootCertificates: Buffer[],
  environment: Environment,
  appAppleId: number | null,
  certsDir: string | undefined
): VerifierState => {
  try {
    return {
      status: 'ready',
      verifier: new SignedDataVerifier(
        rootCertificates,
        true, // enableOnlineChecks — verify revocation with Apple
        environment,
        bundleId,
        appAppleId ?? undefined
      ),
    }
  } catch {
    // The library's message is not forwarded, for the reason appStorePricing
    // documents: a directory that turned out to hold the wrong thing is where
    // the wrong thing might be key material, and parse errors quote their
    // input. The path and the count say enough to go and look.
    return {
      status: 'unconfigured',
      verifier: null,
      gap: `APPLE_ROOT_CERTS_DIR (${certsDir} holds ${rootCertificates.length} file(s) Apple's library will not read as certificates)`,
    }
  }
}

/**
 * Resolve the verifier and, when there isn't one, what is missing — in a single
 * pass, so the diagnostic describes the same directory read the decision was
 * made from and does not go back to the filesystem to say so.
 */
const resolveVerifierState = (): VerifierState => {
  const key = configKey()
  if (
    cached?.key === key &&
    (cached.state.status === 'ready' || Date.now() < cached.expiresAt)
  ) {
    return cached.state
  }

  const environment = resolveEnvironment()
  const certsDir = process.env.APPLE_ROOT_CERTS_DIR
  const rootCertificates = loadAppleRootCertificates()
  const appAppleId = resolveAppAppleId()

  const missing: string[] = []
  if (!environment) {
    missing.push('APPSTORE_ENVIRONMENT (expected "production" or "sandbox")')
  }
  if (!certsDir) {
    missing.push('APPLE_ROOT_CERTS_DIR')
  } else if (rootCertificates.length === 0) {
    missing.push(`APPLE_ROOT_CERTS_DIR (${certsDir} holds no certificates)`)
  }
  // Apple requires the numeric app id to verify Production transactions.
  if (environment === Environment.PRODUCTION && appAppleId === null) {
    // Say which of the two it is, but never quote the value back: this one is
    // public (it is in every App Store URL), and a variable that turned out to
    // hold the wrong thing is exactly where the wrong thing might be a secret.
    missing.push(
      process.env.APPLE_APP_APPLE_ID?.trim()
        ? 'APPLE_APP_APPLE_ID (set, but not a positive integer)'
        : 'APPLE_APP_APPLE_ID'
    )
  }

  const state: VerifierState =
    missing.length > 0
      ? { status: 'unconfigured', verifier: null, gap: missing.join(', ') }
      : buildVerifier(rootCertificates, environment, appAppleId, certsDir)

  cached = {
    key,
    state,
    expiresAt: Date.now() + FAILURE_CACHE_MS,
    reported: false,
  }
  return state
}

const getVerifier = (): SignedDataVerifier | null =>
  resolveVerifierState().verifier

/**
 * Say, once, that verification is not configured — and return the message so
 * the caller can decide what else to do with it.
 *
 * The throttle is the point. Every failed purchase and every redelivered
 * notification arrives here, and raising a Sentry event for each one spends the
 * telemetry budget on repetitions of a single fact and buries the alert that
 * would get StoreKit selling again. One error and one event per cached failure
 * — so at most one a minute per configuration — with the repetitions left as
 * warnings, which still count the losses without drowning the signal.
 */
export const reportAppStoreConfigGap = (context: string): string => {
  const state = resolveVerifierState()
  if (state.status === 'ready') return ''

  const message = `${context}: App Store verification is not configured — missing ${state.gap}`

  if (cached && !cached.reported) {
    cached.reported = true
    captureException(new Error(message))
    logger.error(message)
  } else {
    logger.warn(message)
  }

  return message
}

/**
 * Which parts of the verifier's configuration are missing, named so a log line
 * or a Sentry event says what to go and set. Reads the state the verifier was
 * built from rather than the filesystem, so it cannot describe a directory
 * other than the one the decision was made on.
 */
export const describeAppStoreConfigGap = (): string => {
  const state = resolveVerifierState()
  return state.status === 'ready'
    ? 'nothing — the verifier is configured'
    : state.gap
}

/**
 * Verify a StoreKit 2 signed transaction (JWS) with Apple and return the
 * decoded, trusted payload — or `null` if it can't be verified.
 *
 * SECURITY (docs/paywall-and-entitlements.md §5): the JWS signature chains to
 * Apple's root CAs and cannot be forged, unlike the legacy client-supplied
 * `appStoreTransaction` blob whose `appAccountToken` merely echoed a
 * transaction id the caller already had. Callers MUST treat `null` as
 * "do not grant".
 *
 * NOT yet enabled end to end. Two things outside this function are still
 * required, and until both land it returns null (fail closed):
 *   1. the iOS client (`ios/`) must send
 *      `Transaction.jwsRepresentation` as `input.jws`; and
 *   2. the deploy must set APPSTORE_ENVIRONMENT, APPLE_ROOT_CERTS_DIR, and (for
 *      production) APPLE_APP_APPLE_ID.
 * Enable + test against Sandbox before Production.
 */
export const verifyAppStoreTransaction = async (
  jws?: string | null
): Promise<VerifiedAppStoreTransaction | null> => {
  if (!jws) return null

  const verifier = getVerifier()
  if (!verifier) {
    // Fail closed — an unverified purchase never grants. But say it loudly:
    // with this env missing, EVERY StoreKit purchase dies here after Apple has
    // already charged the buyer, who sees only "Invalid Transaction". A warn in
    // the log does not reach anyone who can fix that.
    reportAppStoreConfigGap(
      'completeTransaction: no StoreKit purchase can complete'
    )
    return null
  }

  try {
    const payload = await verifier.verifyAndDecodeTransaction(jws)

    if (payload.bundleId && payload.bundleId !== bundleId) {
      logger.warn(`appStore: bundleId mismatch (${payload.bundleId})`)
      return null
    }

    // A refunded / revoked transaction must not grant.
    if (payload.revocationDate) {
      logger.warn(`appStore: transaction ${payload.transactionId} is revoked`)
      return null
    }

    return {
      appAccountToken: payload.appAccountToken,
      productId: payload.productId,
      bundleId: payload.bundleId,
      transactionId: payload.transactionId,
      environment: payload.environment,
    }
  } catch (err) {
    logger.warn(`appStore: JWS verification failed: ${err}`)
    return null
  }
}

/**
 * Verify an App Store Server Notification V2 and return its decoded, trusted
 * contents — or which kind of failure stopped us.
 *
 * The two failures are not interchangeable. `unverifiable` is the sender's
 * problem and is final. `unconfigured` is ours and is temporary, so the caller
 * must ask Apple to come back rather than turning it away.
 *
 * The signature IS the authentication here: Apple signs the payload with a
 * certificate chaining to its root CAs, so an unverifiable body is an
 * unauthenticated one and the caller must ignore it. There is no shared secret
 * to configure and none to leak.
 *
 * Needs the same env as verifyAppStoreTransaction (APPSTORE_ENVIRONMENT,
 * APPLE_ROOT_CERTS_DIR, APPLE_APP_APPLE_ID) plus the endpoint URL registered in
 * App Store Connect. Fails closed until they are set.
 */
export const verifyAppStoreNotification = async (
  signedPayload?: string | null
): Promise<AppStoreNotificationResult> => {
  // An empty body is not something Apple signed, and re-sending it will not
  // make it one.
  if (!signedPayload) return { status: 'unverifiable' }

  const verifier = getVerifier()
  if (!verifier) return { status: 'unconfigured' }

  try {
    const payload = await verifier.verifyAndDecodeNotification(signedPayload)

    // The transaction rides along as its own signed JWS; verify that too rather
    // than trusting the outer envelope's copy of it.
    const signedTransactionInfo = payload.data?.signedTransactionInfo
    const transaction = signedTransactionInfo
      ? await verifier.verifyAndDecodeTransaction(signedTransactionInfo)
      : undefined

    if (transaction?.bundleId && transaction.bundleId !== bundleId) {
      logger.warn(
        `appStoreNotifications: bundleId mismatch (${transaction.bundleId})`
      )
      return { status: 'unverifiable' }
    }

    return {
      status: 'verified',
      notification: {
        notificationType: payload.notificationType,
        subtype: payload.subtype,
        notificationUUID: payload.notificationUUID,
        appAccountToken: transaction?.appAccountToken,
        transactionId: transaction?.transactionId,
        revocationDate: transaction?.revocationDate,
        environment: transaction?.environment,
      },
    }
  } catch (err) {
    logger.warn(
      `appStoreNotifications: notification verification failed: ${err}`
    )
    return { status: 'unverifiable' }
  }
}
