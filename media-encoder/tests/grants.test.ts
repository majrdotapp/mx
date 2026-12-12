/**
 * Per-identity bucket grants (src/grants.ts) — the per-caller authorization that closes the
 * cross-tenant bring-your-own-bucket gap. Pure-function tests: authorization decisions (same-tenant
 * allow, cross-tenant deny, product narrowing, prefix scoping, path-segment safety, ".." traversal)
 * and the BUCKET_GRANTS parser (fail-closed on malformed input).
 */

import { describe, it, expect } from 'vitest'

import { authorizeBuckets, parseBucketGrants, type BucketGrant } from '../src/grants'

const majr = { account: 'majr', product: 'other' }
const other = { account: 'attacker', product: 'app' }

// majr may read majr-uploads and write majr-renditions; nobody else is granted anything.
const GRANTS: BucketGrant[] = [
  { account: 'majr', source: [{ bucket: 'majr-uploads', prefix: '' }], destination: [{ bucket: 'majr-renditions', prefix: '' }] },
]

const src = (bucket: string, key: string) => ({ bucket, key })
const dst = (bucket: string, prefix: string) => ({ bucket, prefix })

describe('authorizeBuckets — enforcement toggle (null vs [])', () => {
  it('null (BUCKET_GRANTS unset) => OFF: any bucket is ok, the allowlist stays the only bound', () => {
    expect(authorizeBuckets(other, { source: src('anything', 'k'), destination: dst('anything', 'p') }, null)).toEqual({ ok: true })
  })
  it('[] (configured empty) => ON, deny-all: every non-scratch bucket is denied', () => {
    // The load-bearing distinction: an explicit empty policy must NOT read as "off".
    expect(authorizeBuckets(majr, { source: src('majr-uploads', 'k'), destination: null }, [])).toMatchObject({ ok: false, field: 'source' })
    expect(authorizeBuckets(majr, { source: null, destination: dst('majr-renditions', 'p') }, [])).toMatchObject({ ok: false, field: 'destination' })
    // ...but scratch sides (null) are still exempt even under a deny-all policy.
    expect(authorizeBuckets(majr, { source: null, destination: null }, [])).toEqual({ ok: true })
  })
})

describe('authorizeBuckets — same-tenant success', () => {
  it('allows a granted account to read its source and write its destination', () => {
    expect(authorizeBuckets(majr, { source: src('majr-uploads', 'user/photo.heic'), destination: dst('majr-renditions', 'job1') }, GRANTS)).toEqual({ ok: true })
  })
  it('skips scratch sides (null) — those are prefix-scoped elsewhere, not by grants', () => {
    expect(authorizeBuckets(other, { source: null, destination: null }, GRANTS)).toEqual({ ok: true })
  })
})

describe('authorizeBuckets — cross-tenant denial', () => {
  it('denies another caller reading a granted account\'s source bucket (field=source)', () => {
    const v = authorizeBuckets(other, { source: src('majr-uploads', 'user/photo.heic'), destination: null }, GRANTS)
    expect(v).toMatchObject({ ok: false, field: 'source' })
  })
  it('denies another caller writing into a granted account\'s destination bucket (field=destination)', () => {
    const v = authorizeBuckets(other, { source: null, destination: dst('majr-renditions', 'poison') }, GRANTS)
    expect(v).toMatchObject({ ok: false, field: 'destination' })
  })
  it('validates source and destination independently (source ok, destination denied)', () => {
    // majr may read majr-uploads but has NO grant to write some-other-bucket.
    const v = authorizeBuckets(majr, { source: src('majr-uploads', 'k'), destination: dst('some-other-bucket', 'p') }, GRANTS)
    expect(v).toMatchObject({ ok: false, field: 'destination' })
  })
})

describe('authorizeBuckets — product narrowing', () => {
  const perProduct: BucketGrant[] = [
    { account: 'majr', product: 'other', source: [{ bucket: 'b', prefix: '' }], destination: [] },
  ]
  it('applies to the named product', () => {
    expect(authorizeBuckets({ account: 'majr', product: 'other' }, { source: src('b', 'k'), destination: null }, perProduct)).toEqual({ ok: true })
  })
  it('does NOT apply to a different product under the same account', () => {
    expect(authorizeBuckets({ account: 'majr', product: 'third' }, { source: src('b', 'k'), destination: null }, perProduct)).toMatchObject({ ok: false, field: 'source' })
  })
  it('an account-wide grant (no product) applies to every product', () => {
    expect(authorizeBuckets({ account: 'majr', product: 'third' }, { source: src('majr-uploads', 'k'), destination: null }, GRANTS)).toEqual({ ok: true })
  })
})

describe('authorizeBuckets — RAW (opaque) key matching under a grant prefix', () => {
  // Grantee majr may read bucket "shared" under the literal prefix "acme". S3 keys are opaque, so
  // the key is matched literally — never canonicalized (the P1 this fixes).
  const scoped: BucketGrant[] = [
    { account: 'majr', source: [{ bucket: 'shared', prefix: 'acme' }], destination: [] },
  ]
  const check = (key: string) => authorizeBuckets(majr, { source: src('shared', key), destination: null }, scoped)

  it('grant "acme" allows "acme" (exact equality)', () => {
    expect(check('acme')).toEqual({ ok: true })
  })
  it('grant "acme" allows "acme/file.jpg"', () => {
    expect(check('acme/file.jpg')).toEqual({ ok: true })
  })
  it('grant "acme" denies "acme2/file.jpg" (segment boundary, no normalization)', () => {
    expect(check('acme2/file.jpg')).toMatchObject({ ok: false, field: 'source' })
  })
  it('grant "acme" denies "other/../acme/secret.jpg" (opaque key, NOT resolved to acme/…)', () => {
    expect(check('other/../acme/secret.jpg')).toMatchObject({ ok: false, field: 'source' })
  })
  it('grant "acme" denies "/acme/secret.jpg" (leading slash — a distinct object)', () => {
    expect(check('/acme/secret.jpg')).toMatchObject({ ok: false, field: 'source' })
  })
  it('grant "acme" does NOT silently convert "acme//file.jpg" into "acme/file.jpg"', () => {
    // It LITERALLY begins with "acme/", so it is allowed as its own key (a grantee object under the
    // acme/ namespace) — never rewritten. The point is no canonicalization, not denial.
    expect(check('acme//file.jpg')).toEqual({ ok: true })
  })
  it('a "" grant prefix means the whole bucket', () => {
    expect(authorizeBuckets(majr, { source: src('majr-uploads', 'literally/anything.bin'), destination: null }, GRANTS)).toEqual({ ok: true })
  })
})

describe('parseBucketGrants', () => {
  it('unset / blank => null (enforcement off), distinct from an explicit empty array', () => {
    expect(parseBucketGrants('')).toBeNull()
    expect(parseBucketGrants('   ')).toBeNull()
    expect(parseBucketGrants('[]')).toEqual([]) // configured deny-all, NOT null
  })
  it('parses a well-formed grant, defaulting a missing prefix to ""', () => {
    const g = parseBucketGrants('[{"account":"majr","source":[{"bucket":"majr-uploads"}]}]')
    expect(g).toEqual([{ account: 'majr', source: [{ bucket: 'majr-uploads', prefix: '' }], destination: [] }])
  })
  it('keeps an explicit product', () => {
    const g = parseBucketGrants('[{"account":"majr","product":"other","destination":[{"bucket":"r","prefix":"p"}]}]')
    expect(g[0]).toMatchObject({ account: 'majr', product: 'other', destination: [{ bucket: 'r', prefix: 'p' }] })
  })
  it('THROWS on malformed JSON (fail-closed at boot, never a silent disable)', () => {
    expect(() => parseBucketGrants('{not json')).toThrow(/not valid JSON/)
  })
  it('THROWS when the top level is not an array', () => {
    expect(() => parseBucketGrants('{"account":"majr"}')).toThrow(/must be a JSON array/)
  })
  it('THROWS on a missing/blank account', () => {
    expect(() => parseBucketGrants('[{"source":[]}]')).toThrow(/account must be a non-empty string/)
    expect(() => parseBucketGrants('[{"account":"  "}]')).toThrow(/account must be a non-empty string/)
  })
  it('THROWS on a rule without a bucket', () => {
    expect(() => parseBucketGrants('[{"account":"majr","source":[{"prefix":"p"}]}]')).toThrow(/bucket must be a non-empty string/)
  })
  it('THROWS on a non-canonical grant prefix (leading/trailing "/", "//", "." or ".." segment)', () => {
    for (const bad of ['/acme', 'acme/', 'acme//x', 'acme/../x', 'acme/./x', '..', '.', 'a/..']) {
      const cfg = `[{"account":"majr","source":[{"bucket":"b","prefix":${JSON.stringify(bad)}}]}]`
      expect(() => parseBucketGrants(cfg), `prefix ${bad}`).toThrow(/not canonical/)
    }
  })
  it('accepts canonical prefixes and "" (whole bucket)', () => {
    const p = (cfg: string) => parseBucketGrants(cfg)![0].source[0].prefix
    expect(p('[{"account":"majr","source":[{"bucket":"b","prefix":"acme"}]}]')).toBe('acme')
    expect(p('[{"account":"majr","source":[{"bucket":"b","prefix":"acme/uploads"}]}]')).toBe('acme/uploads')
    expect(p('[{"account":"majr","source":[{"bucket":"b","prefix":""}]}]')).toBe('')
  })
})
