/**
 * Caller auth for the HTTP entrypoint: per-product API keys (an
 * accounts -> products -> keys model, resolved from the key map via IdentityCache).
 * Keys-only — there is no shared bearer token.
 *
 * The resolution ladder:
 *   nothing configured        -> unconfigured (503)
 *   no/malformed bearer       -> unauthorized (401)
 *   known key, out of scope   -> forbidden (403 + insufficient_scope: valid key, wrong service —
 *     never "rotate", never "retry"; per-service key scopes, the one membership check)
 *   known key, in scope       -> identified (fail-open through key-map outages via the cache)
 *   known key, over quota     -> quota (429 + Retry-After: the platform's free-tier meter refuses
 *     it until the window resets — a verdict on the key's budget, never "rotate" or "retry")
 *   unknown + cache never loaded -> retry (503 + Retry-After): a cold boot with the key-map service down
 *     cannot yet tell a valid key from an invalid one, so it must not claim to
 *   unknown + cache loaded    -> unauthorized (definitive 401)
 */

import type { CallerIdentity, IdentityCache, QuotaBlock } from './identityCache'
import { sha256hex } from './identityCache'
import { SERVICE_ID } from './metering'

/** The attribution stamped on jobs enqueued BEFORE per-request attribution existed (all of which
 *  were majr's own pre-keys jobs). Metering and job visibility fall back to it for any job whose
 *  data carries no attribution; a keyed majr caller owns those jobs, no other product does. Not an
 *  auth path — no credential resolves to it; it is purely the default owner of unstamped job data. */
export const UNSTAMPED_ATTRIBUTION: CallerIdentity = { account: 'majr', product: 'majr' }

export type AuthResult =
  | { kind: 'identified'; identity: CallerIdentity }
  | { kind: 'forbidden'; identity: CallerIdentity } // 403: valid key, not scoped for this service
  | { kind: 'quota'; block: QuotaBlock } // 429 + Retry-After: a real key over its free-tier quota
  | { kind: 'unauthorized' } // 401
  | { kind: 'retry' } // 503 + Retry-After: presented key is unjudgeable (cache never loaded)
  | { kind: 'unconfigured' } // 503: key auth is not configured

/** THE membership check (per-service key scopes) — the only authorization logic this consumer
 *  holds. null/absent = global (every service); otherwise the key must list this service's own id
 *  (SERVICE_ID — the same id we meter under, one vocabulary by design). Deny-all [] and
 *  unknown/garbage tokens fall out naturally: membership just fails. Policy lives in the
 *  key map; this line only tests it. */
export function outOfScope(identity: CallerIdentity): boolean {
  return identity.scopes != null && !identity.scopes.includes(SERVICE_ID)
}

/** (body, headers) of the out-of-scope 403 — THE wire shape, shared verbatim by both surfaces
 *  (server.ts and the /mcp transport) and byte-compatible across services:
 *  problem+json with stable machine fields — `code` to dispatch on, `required_scope` (who is
 *  refusing) + `granted_scopes` (where the key does work) for deterministic self-remediation —
 *  plus the RFC 6750 insufficient_scope header. Echoing a key's own scopes to its holder is
 *  deliberate (they hold the key; the catalog is public). Never "rotate", never "retry". */
export function insufficientScopeParts(identity: CallerIdentity): {
  body: Record<string, unknown>
  headers: Record<string, string>
} {
  const granted = [...(identity.scopes ?? [])]
  return {
    body: {
      type: 'https://majr.app/problems/insufficient-service-scope',
      title: 'API key not scoped for this service',
      status: 403,
      detail:
        `This key is valid but not scoped for '${SERVICE_ID}'. ` +
        `Its scoped services: ${granted.join(', ') || 'none'}.`,
      code: 'insufficient_service_scope',
      required_scope: SERVICE_ID,
      granted_scopes: granted,
    },
    headers: {
      'www-authenticate': `Bearer error="insufficient_scope", scope="${SERVICE_ID}"`,
    },
  }
}

/** Whole-second UTC instant, spelled the way the platform (Python isoformat) spells it —
 *  `2026-10-01T00:00:00+00:00` — so `resets_at` reads identically from every service. */
function isoUtc(epochMs: number): string {
  return new Date(epochMs).toISOString().replace(/\.\d{3}Z$/, '+00:00')
}

/** (body, headers) of the free-tier 429 — THE wire shape, shared verbatim by both surfaces and
 *  byte-compatible with dispatch and seo: problem+json with `code` to dispatch on, `reason`, and
 *  `resets_at`. Retry-After counts down to resetsAt from NOW, so a stale poll never shortens or
 *  lengthens the wait. */
export function quotaParts(
  block: QuotaBlock,
  now: number = Date.now()
): { body: Record<string, unknown>; headers: Record<string, string> } {
  const at = isoUtc(block.resetsAt)
  const detail =
    block.reason === 'global_quota'
      ? `The free tier is paused until ${at} (service-wide daily ceiling).`
      : `This key's free-tier calls for the month are used; it works again at ${at}.`
  return {
    body: {
      type: 'https://majr.app/problems/free-tier-quota',
      title: 'Free-tier quota reached',
      status: 429,
      detail,
      code: 'free_tier_quota',
      reason: block.reason,
      resets_at: at,
    },
    headers: { 'retry-after': String(Math.max(1, Math.ceil((block.resetsAt - now) / 1000))) },
  }
}

export async function resolveCaller(
  authorizationHeader: string | undefined,
  deps: {
    cache: IdentityCache | null // null => key auth not configured
  }
): Promise<AuthResult> {
  if (deps.cache === null) return { kind: 'unconfigured' }
  if (!authorizationHeader || !authorizationHeader.startsWith('Bearer ')) {
    return { kind: 'unauthorized' }
  }
  const presented = authorizationHeader.slice('Bearer '.length).trim()
  if (!presented) return { kind: 'unauthorized' }
  const tokenHash = sha256hex(presented)
  const identity = await deps.cache.resolve(tokenHash)
  if (identity) {
    // The 403 rung sits strictly AFTER successful resolution: the 401/503 cold-cache ladder
    // above and below is untouched, and a scope refusal is a verdict on the KEY's policy,
    // never on the store's availability.
    if (outOfScope(identity)) return { kind: 'forbidden', identity }
    return { kind: 'identified', identity }
  }
  // The 429 rung: a real key the platform's free-tier meter refuses right now (key map `blocked`,
  // the same poll as the identities above, so the two can never disagree). A verdict on the key's
  // budget, never on the store: never "rotate", never "retry shortly".
  const block = deps.cache.block(tokenHash)
  if (block) return { kind: 'quota', block }
  if (!deps.cache.loaded) return { kind: 'retry' }
  return { kind: 'unauthorized' }
}

/** True when a key-authed request's `caller` field contradicts its credential — attribution
 *  must come from the key, not a body field anyone can type. */
export function callerMismatch(bodyCaller: string, identity: CallerIdentity): boolean {
  return bodyCaller !== identity.product
}

/** The internal BullMQ job id: the caller-supplied jobId namespaced by RESOLVED identity, so
 *  the id space — and idempotency — is per product, never global. Two products may use the
 *  same jobId without colliding, while a duplicate POST within a product still dedups.
 *  Both identity segments come from the identity store (or UNSTAMPED_ATTRIBUTION for retained
 *  pre-stamping jobs), never the request body. '/' as separator: it cannot appear in a
 *  schema-valid jobId, and BullMQ reserves ':'
 *  for its own key layout (v4 tolerates it, v5 rejects custom ids containing it — a silent
 *  upgrade landmine). BullMQ never parses ids back apart (keys are always CONSTRUCTED from
 *  the id), so '/' is inert. The identity segments are percent-encoded because the identity
 *  store deliberately accepts ANY non-empty name — including ones containing '/' — and raw
 *  composition would not be injective (account `a` + product `b/c` == account `a/b` + product
 *  `c`, silently deduping one product's job onto another's). Encoded segments can never
 *  contain a literal '/', so the (account, product, jobId) triple maps to exactly one id;
 *  plain names such as `majr` encode to themselves. Caller-facing
 *  surfaces (responses, callbacks, logs of `jobId`) keep the caller's own id. */
export function internalJobId(identity: CallerIdentity, jobId: string): string {
  return `${encodeURIComponent(identity.account)}/${encodeURIComponent(identity.product)}/${jobId}`
}

/** Job visibility: a product sees only its own jobs. Jobs enqueued before attribution stamping
 *  existed (no attribution on the payload) are owned by UNSTAMPED_ATTRIBUTION — every pre-stamping
 *  job was enqueued by majr, and metering makes the same call (attribution ?? UNSTAMPED_ATTRIBUTION).
 *  Treating them as visible-to-any-authenticated instead would let any OTHER product's key probe
 *  retained bare jobIds, breaking the cross-product 404 guarantee. */
export function canSeeJob(
  attribution: CallerIdentity | undefined,
  identity: CallerIdentity
): boolean {
  const owner = attribution ?? UNSTAMPED_ATTRIBUTION
  return owner.product === identity.product && owner.account === identity.account
}
