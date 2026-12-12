import { currentEnvironment } from 'src/lib/env'
import { logger } from 'src/lib/logger'
import { captureException } from 'src/lib/sentry'

/**
 * The productId -> price map that binds a verified StoreKit purchase to the
 * transaction it completes.
 *
 * Apple's JWS proves which product the buyer paid for, but not what we charge
 * for it, so completeTransaction compares the two through this map. It lives in
 * env (APPSTORE_PRODUCT_AMOUNTS, JSON) because tiers change without a deploy,
 * and it is keyed by productId rather than price because that is
 * currency-agnostic: a buyer in a non-US storefront pays a localized amount for
 * the same product.
 *
 * Getting it wrong stops all song revenue. A typo, a missing variable or a
 * productId added in App Store Connect and never mapped here all end the same
 * way — every StoreKit purchase fails the tier check and the buyer is told
 * "Invalid Transaction" — and the failure used to announce itself with a single
 * `logger.warn`. Failing closed is right; failing quietly is not. Everything
 * here exists to make the quiet part loud.
 */

/** A validated map: productId -> price, as a finite positive number. */
export type AppStoreProductAmounts = Record<string, number>

type PricingResult =
  | { status: 'ok'; amounts: AppStoreProductAmounts }
  | { status: 'unusable'; problem: string }

/**
 * What is wrong with a price, said without repeating it. `typeof` is safe to
 * report — it describes the shape the value has, not the characters in it.
 */
const describeBadAmount = (value: unknown): string => {
  if (typeof value === 'number') return 'a number that is not a positive price'
  if (typeof value === 'string') {
    return 'a string that is not a positive price'
  }
  return `a ${value === null ? 'null' : typeof value}, which cannot be a price`
}

const readProductAmounts = (): PricingResult => {
  const raw = process.env.APPSTORE_PRODUCT_AMOUNTS?.trim()

  if (!raw) {
    return { status: 'unusable', problem: 'the variable is not set' }
  }

  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    // The parser's own message is not safe to forward either. Node quotes a
    // prefix of the input back:
    //
    //   SyntaxError: Unexpected token 's', "sk_live_ab"... is not valid JSON
    //
    // so interpolating the error sends the first ten characters of whatever was
    // pasted into this variable to Sentry and the log sink — the exact accident
    // that not logging `raw` was meant to prevent. Which variable it is and
    // that it will not parse is the whole of the actionable part; the person
    // fixing it can read the value where it is set.
    return { status: 'unusable', problem: 'it is not valid JSON' }
  }

  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    return {
      status: 'unusable',
      problem: 'it is not a JSON object of productId -> amount',
    }
  }

  const entries = Object.entries(parsed as Record<string, unknown>)
  if (entries.length === 0) {
    return { status: 'unusable', problem: 'it maps no products' }
  }

  const amounts: AppStoreProductAmounts = {}
  for (const [productId, value] of entries) {
    // Amounts are conventionally quoted ({"app.majr.song":"6.99"}) so the
    // decimal survives the round trip, but a bare number is just as valid.
    const amount =
      typeof value === 'string' || typeof value === 'number'
        ? Number(value)
        : NaN

    if (!Number.isFinite(amount) || amount <= 0) {
      // Name the product and the shape of what is wrong, never the value.
      // Refusing to log the raw variable and refusing to forward the parser's
      // message both miss this one: `{"app.majr.song":"sk_live_..."}` is
      // perfectly good JSON, so it parses, reaches here, and used to arrive at
      // Sentry in full. Product ids are not secrets; the thing mapped to one
      // might be.
      return {
        status: 'unusable',
        problem: `${productId} maps to ${describeBadAmount(value)}`,
      }
    }

    amounts[productId] = amount
  }

  return { status: 'ok', amounts }
}

// The same throttle the verifier in appStore.ts uses, for the same reason and
// with the same shape: every buyer retry lands here, and an event apiece spends
// the telemetry budget restating one fact and buries the alert that would get
// StoreKit selling again. Keyed on the raw value so a corrected -- or newly
// broken -- variable reports immediately, with a minute's expiry so a
// long-running outage still says so periodically. Note this throttles the
// REPORTING only; the map itself is still re-read every call.
const REPORT_INTERVAL_MS = 60_000

// Keyed rather than global, so two different problems do not silence each
// other. Bounded in practice: the keys are the raw variable (changes on deploy)
// and product ids from Apple-verified JWSes, so a real catalogue's worth.
const lastReportedAt = new Map<string, number>()

const reportThrottled = (key: string, message: string) => {
  const previous = lastReportedAt.get(key)

  if (previous === undefined || Date.now() - previous > REPORT_INTERVAL_MS) {
    lastReportedAt.set(key, Date.now())
    captureException(new Error(message))
    logger.error(message)
    return
  }

  // Still counted, just not into Sentry: a misconfigured deploy should leave a
  // record of how many purchases it cost.
  logger.warn(message)
}

/**
 * Apple sold a product the map has no price for — a tier added in App Store
 * Connect and never mapped here. Every purchase of it fails until someone
 * notices, so it has to be an event and not a silence.
 *
 * Throttled per product, because the first version of this was not and the
 * reasoning behind that was wrong. It argued that reaching this line needs a
 * genuine Apple-signed JWS, so a real purchase, so not a spam vector. But the
 * transaction stays PENDING when this rejects, and the iOS client leaves an
 * unfinished StoreKit transaction unfinished — it retries on every launch, as
 * the StoreKit branch of completeTransaction says a few lines up. One purchase
 * of one unmapped tier was therefore enough to emit events forever.
 */
export const reportUnmappedProduct = (productId: string | undefined) => {
  const message = `completeTransaction: Apple reported productId ${productId} but APPSTORE_PRODUCT_AMOUNTS does not map it`
  reportThrottled(`unmapped:${productId}`, message)
}

/**
 * The validated price map, or null when the configuration is unusable — in
 * which case callers must fail closed.
 *
 * The map itself is deliberately NOT cached: it is re-read and re-parsed on
 * every call, so a corrected variable takes effect at once. Only the reporting
 * is throttled, and the two must not be confused. Caching the parse would make
 * the answer depend on which purchase happened to come first — the kind of
 * ordering bug this file exists to remove — while not throttling the reporting
 * buries the alert under its own repetitions.
 */
export const getAppStoreProductAmounts = (): AppStoreProductAmounts | null => {
  const result = readProductAmounts()

  if (result.status === 'unusable') {
    const message = `APPSTORE_PRODUCT_AMOUNTS is unusable, so no StoreKit purchase can complete: ${result.problem}`
    reportThrottled(`unusable:${process.env.APPSTORE_PRODUCT_AMOUNTS}`, message)
    return null
  }

  return result.amounts
}

/**
 * Say at startup whether the price map is usable, so a bad value is found by
 * whoever set it rather than by the first person who tries to buy something.
 *
 * Only PROD treats an absent map as an error. Everywhere else it is the normal
 * state — local and dev machines have no StoreKit rail — and crying about it
 * there would train everyone to ignore the message that matters.
 */
export const checkAppStoreProductAmounts = (): void => {
  const result = readProductAmounts()

  if (result.status === 'ok') {
    logger.info(
      { products: Object.keys(result.amounts).length },
      'appStore: product price map loaded'
    )
    return
  }

  const message = `APPSTORE_PRODUCT_AMOUNTS is unusable, so no StoreKit purchase can complete: ${result.problem}`

  if (currentEnvironment === 'PROD') {
    captureException(new Error(message))
    logger.error(message)
    return
  }

  logger.warn(message)
}
