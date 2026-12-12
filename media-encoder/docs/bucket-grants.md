# Per-identity bucket grants — configuration & migration

Closes the cross-tenant bring-your-own-bucket gap: the global bucket **allowlist**
(`ALLOWED_SOURCE_BUCKETS` / `ALLOWED_DESTINATION_BUCKETS`) bounds which buckets the *service* may
touch, but it is not per-caller. On a shared deployment, any holder of a valid key could name
another tenant's allowlisted bucket as a `source` (read + re-encode another tenant's object) or
`destination` (write/poison into another tenant's bucket). **Grants** bind each authenticated
identity to the buckets/prefixes it may actually use.

Managed **scratch** storage is unaffected — it was already tenant-scoped by prefix
(`uploads/{account}/{product}/…`, `outputs/{account}/{product}/…`) and stays that way. Grants
apply only to **non-scratch** (bring-your-own) source/destination buckets.

## Opt-in, fail-closed once on

- **`BUCKET_GRANTS` unset/empty ⇒ enforcement OFF.** The global allowlist stays the only bound —
  exactly the pre-change behavior, so deploying this is a no-op until you configure it.
- **`BUCKET_GRANTS` set ⇒ fail-closed per identity.** A non-scratch bucket is allowed only if a
  grant for that caller names it *and* the object key / destination prefix falls under a granted
  prefix. A caller with no matching grant is denied (`403 bucket_grant_denied`). Source and
  destination are checked independently.
- **Malformed `BUCKET_GRANTS` throws at boot** — a broken security config fails the deploy loudly
  rather than silently disabling the control.

## Format

`BUCKET_GRANTS` is a JSON array of grant objects:

```json
[
  {
    "account": "majr",
    "product": "mx",
    "source":      [{ "bucket": "mx-uploads",     "prefix": "" }],
    "destination": [{ "bucket": "mx-renditions",  "prefix": "" }]
  }
]
```

- `account` (required): the tenant this grant applies to.
- `product` (optional): narrows the grant to one product; omit to cover every product under the
  account.
- `source` / `destination` (optional arrays): `{ bucket, prefix }` rules. `prefix` defaults to `""`
  = the whole bucket.

**Raw-key matching policy.** S3 object keys are opaque byte strings, so a request's key is matched
**literally** — never canonicalized. A grant `prefix` authorizes a key that **equals** it or begins
with `prefix + "/"`. This is segment-boundary safe by literal comparison: `prefix: "acme"` covers
`acme` and `acme/a.jpg` but never `acme2/a.jpg`. Because keys are never rewritten,
`other/../acme/secret.jpg` and `/acme/secret.jpg` do **not** begin with `acme/` and are **denied**
under an `acme` grant (an earlier version normalized them and could have authorized them — the bug
this policy fixes). Keys that genuinely begin with `acme/` — including odd ones like `acme//x` or
`acme/../x` — are the grantee's own objects and are allowed as their literal selves.

**Grant-prefix validation.** A configured `prefix` must be **canonical** — `""`, or non-empty
segments joined by single slashes, with no leading/trailing `/`, no `//`, and no `.`/`..` segment.
A non-canonical prefix is **rejected at boot** (it would be ambiguous against literal keys) rather
than silently canonicalized.

## Turn on grants for a deployment

1. **Testers on managed storage need nothing** — the managed upload/scratch path is grant-exempt.
2. **Bring-your-own-bucket callers (for example, the MX server) need a grant** before you enable
   enforcement, or their encodes will be denied. Set `BUCKET_GRANTS` on the encoder to name each
   account's real source/destination buckets, for example:

   ```bash
   BUCKET_GRANTS='[{"account":"majr","source":[{"bucket":"<uploads-bucket>"}],"destination":[{"bucket":"<renditions-bucket>"}]}]'
   ```

3. Verify: a granted account's normal encode still returns 202; another account naming the same
   bucket now gets `403 bucket_grant_denied`.

Until step 2 is done, leave `BUCKET_GRANTS` unset — enforcement stays off and nothing changes.
