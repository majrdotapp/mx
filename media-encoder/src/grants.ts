/**
 * Per-identity bucket grants — the per-CALLER complement to the global bucket allowlist (buckets.ts).
 *
 * The global allowlist bounds which buckets the SERVICE may touch at all; it is not per-caller, so
 * on a shared multi-tenant deployment any holder of a valid key could name another tenant's
 * allowlisted bucket as a bring-your-own-bucket `source` (read another tenant's object, re-encoded
 * into their own namespace) or `destination` (write/poison into another tenant's bucket). Managed
 * SCRATCH access was already tenant-scoped by prefix (scratch.ts validateManagedOwnership); this
 * closes the same gap for NON-SCRATCH source/destination.
 *
 * A grant binds an identity — an account, optionally narrowed to one product — to explicit
 * (bucket, prefix) rules for `source` and `destination` INDEPENDENTLY. A non-scratch bucket a
 * caller names is allowed only if some grant for that caller names the bucket AND the object
 * key / destination prefix falls under a granted prefix.
 *
 * Opt-in via configuration PRESENCE, not emptiness — the distinction is load-bearing:
 *   - `BUCKET_GRANTS` UNSET/blank  => grants is `null` => enforcement OFF, the global allowlist
 *     stays the only bound (the pre-change behavior — no caller breaks).
 *   - `BUCKET_GRANTS` SET (even to `[]`) => enforcement ON. An explicit `[]` is a deliberate
 *     DENY-ALL policy (no non-scratch bucket is granted to anyone) — used while rolling grants out
 *     or after removing a tenant's last grant. Treating `[]` as "off" would silently restore the
 *     cross-tenant access this control exists to prevent.
 * A malformed BUCKET_GRANTS throws at boot (fail-closed) rather than silently disabling the control.
 */

export type BucketRule = {
  /** Exact bucket name (opaque identifier — never normalized). */
  bucket: string
  /** Key/prefix the grant is scoped to; "" grants the whole bucket. Compared segment-wise. */
  prefix: string
}

export type BucketGrant = {
  /** Account (tenant of record) this grant applies to — required. */
  account: string
  /** Optional product narrowing: absent => every product under the account; present => only this one. */
  product?: string
  source: BucketRule[]
  destination: BucketRule[]
}

export type GrantVerdict = { ok: true } | { ok: false; field: 'source' | 'destination'; detail: string }

/**
 * Whether a RAW, opaque S3 key (or destination prefix) falls at or under a granted prefix.
 *
 * S3 object keys are opaque byte strings, NOT filesystem paths — `other/../acme/secret.jpg` is a
 * distinct object from `acme/secret.jpg`, and `/acme/x` is distinct from `acme/x`. So the key is
 * NEVER transformed here: no `.`/`..` resolution, no `//` collapsing, no leading-slash stripping
 * (an earlier version did, which could authorize `other/../acme/...` under an `acme` grant — the
 * P1 this replaces). A grant prefix (validated canonical at parse time — see validateGrantPrefix)
 * covers exactly its own segment and everything strictly beneath it: the key must EQUAL the prefix,
 * or begin with `prefix + "/"`. That is path-SEGMENT-boundary safe by literal comparison —
 * `acme` covers `acme` and `acme/...` but never `acme2/...` — without any normalization. An empty
 * prefix is the whole bucket. `acme/../x` and `acme//x` are matched literally (they DO begin with
 * `acme/`), which is correct: their real S3 keys live under the `acme/` namespace, so they are the
 * grantee's own objects — never silently rewritten to `x` or `acme/x`.
 */
function keyUnderGrant(rawKey: string, grantPrefix: string): boolean {
  if (grantPrefix === '') return true // whole-bucket grant
  return rawKey === grantPrefix || rawKey.startsWith(grantPrefix + '/')
}

function grantsForIdentity(
  identity: { account: string; product: string },
  grants: readonly BucketGrant[]
): BucketGrant[] {
  return grants.filter(
    (g) => g.account === identity.account && (g.product === undefined || g.product === identity.product)
  )
}

function sideAllows(
  identity: { account: string; product: string },
  grants: readonly BucketGrant[],
  side: 'source' | 'destination',
  bucket: string,
  pathOrPrefix: string
): boolean {
  for (const grant of grantsForIdentity(identity, grants)) {
    const rules = side === 'source' ? grant.source : grant.destination
    for (const rule of rules) {
      if (rule.bucket === bucket && keyUnderGrant(pathOrPrefix, rule.prefix)) return true
    }
  }
  return false
}

/**
 * Authorize the NON-SCRATCH buckets a request names against the caller's grants. Pass a side as
 * `null` when it is scratch (handled by validateManagedOwnership) or absent — source and
 * destination are validated INDEPENDENTLY. `grants === null` (BUCKET_GRANTS unset) => ok
 * (enforcement off; the global allowlist remains the only bound). A configured array — INCLUDING an
 * empty `[]` — enforces: an empty policy grants nothing, so every non-scratch bucket is denied. The
 * detail names the field but not the caller's bucket (no reflection); the field says which side to
 * fix.
 */
export function authorizeBuckets(
  identity: { account: string; product: string },
  req: {
    source: { bucket: string; key: string } | null
    destination: { bucket: string; prefix: string } | null
  },
  grants: readonly BucketGrant[] | null
): GrantVerdict {
  if (grants === null) return { ok: true }
  if (req.source && !sideAllows(identity, grants, 'source', req.source.bucket, req.source.key)) {
    return {
      ok: false,
      field: 'source',
      detail: 'no grant authorizes this account/product to read from the requested source bucket/prefix',
    }
  }
  if (
    req.destination &&
    !sideAllows(identity, grants, 'destination', req.destination.bucket, req.destination.prefix)
  ) {
    return {
      ok: false,
      field: 'destination',
      detail: 'no grant authorizes this account/product to write to the requested destination bucket/prefix',
    }
  }
  return { ok: true }
}

// --- config parsing (called by config.ts) -------------------------------------------------------

/**
 * A grant prefix must be CANONICAL: either "" (the whole bucket) or non-empty segments joined by
 * single slashes — no leading/trailing "/", no "//" (empty segment), and no "." or ".." segment.
 * Because keys are matched LITERALLY (keyUnderGrant), a non-canonical prefix has ambiguous meaning
 * (e.g. would "acme/" ever match, given we test `key.startsWith(prefix + "/")`?), so it is REJECTED
 * at parse time (boot) rather than silently canonicalized — the smallest secure policy.
 */
function validateGrantPrefix(prefix: string, ctx: string): string {
  if (prefix === '') return ''
  for (const segment of prefix.split('/')) {
    if (segment === '' || segment === '.' || segment === '..') {
      throw new Error(
        `${ctx}.prefix ${JSON.stringify(prefix)} is not canonical: no leading/trailing "/", no ` +
          `"//", and no "." or ".." segments (S3 keys are matched literally, so a non-canonical ` +
          `prefix is ambiguous). Use e.g. "acme" or "acme/uploads", or "" for the whole bucket.`
      )
    }
  }
  return prefix
}

function asRules(value: unknown, ctx: string): BucketRule[] {
  if (value === undefined) return []
  if (!Array.isArray(value)) throw new Error(`${ctx} must be an array of {bucket, prefix?} rules`)
  return value.map((raw, i) => {
    if (typeof raw !== 'object' || raw === null) {
      throw new Error(`${ctx}[${i}] must be an object with a "bucket"`)
    }
    const rule = raw as Record<string, unknown>
    if (typeof rule.bucket !== 'string' || rule.bucket.trim() === '') {
      throw new Error(`${ctx}[${i}].bucket must be a non-empty string`)
    }
    if (rule.prefix !== undefined && typeof rule.prefix !== 'string') {
      throw new Error(`${ctx}[${i}].prefix must be a string when set`)
    }
    const prefix = validateGrantPrefix(typeof rule.prefix === 'string' ? rule.prefix : '', `${ctx}[${i}]`)
    return { bucket: rule.bucket, prefix }
  })
}

/**
 * Parse BUCKET_GRANTS (a JSON array of grant objects) into validated grants. UNSET/blank => `null`
 * (enforcement OFF) — distinct from an explicit `[]` (enforcement ON, deny-all). THROWS on malformed
 * input — a broken security config must fail the boot loudly, never silently disable enforcement.
 */
export function parseBucketGrants(raw: string): BucketGrant[] | null {
  if (!raw || raw.trim() === '') return null
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch (err) {
    throw new Error(`BUCKET_GRANTS is not valid JSON: ${err instanceof Error ? err.message : String(err)}`)
  }
  if (!Array.isArray(parsed)) {
    throw new Error('BUCKET_GRANTS must be a JSON array of grant objects')
  }
  return parsed.map((raw, i) => {
    if (typeof raw !== 'object' || raw === null) {
      throw new Error(`BUCKET_GRANTS[${i}] must be an object`)
    }
    const g = raw as Record<string, unknown>
    if (typeof g.account !== 'string' || g.account.trim() === '') {
      throw new Error(`BUCKET_GRANTS[${i}].account must be a non-empty string`)
    }
    if (g.product !== undefined && (typeof g.product !== 'string' || g.product.trim() === '')) {
      throw new Error(`BUCKET_GRANTS[${i}].product must be a non-empty string when set`)
    }
    return {
      account: g.account,
      ...(g.product !== undefined ? { product: g.product as string } : {}),
      source: asRules(g.source, `BUCKET_GRANTS[${i}].source`),
      destination: asRules(g.destination, `BUCKET_GRANTS[${i}].destination`),
    }
  })
}
