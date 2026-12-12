# Hardening: least-privilege S3 access

Interim mitigation for the shared-token blast radius: the single
service bearer authorizes any `source`/`destination` bucket, so a leaked token — or an
over-broad S3 credential — could read, write, or (with `retainSource:false`) delete objects in
buckets far beyond what the service actually needs.

> Written for the old shared token (callers now present per-product keys). **Both layers below remain live and unchanged** — any bearer still names arbitrary
> bring-your-own buckets per request, so the bounding is as relevant as ever.

This is bounded in **two independent layers**. Use both.

> **No caller change is required for either layer.** Callers keep sending the same requests;
> the only requirement is that the buckets they already use are the ones you allow.

---

## Layer 1 — least-privilege IAM (infra)

The service uses **two separate credential sets** (already supported in config):

| Credentials | Env vars | What it does | Needs |
|---|---|---|---|
| **Source** | `SOURCE_S3_ACCESS_KEY` / `SOURCE_S3_SECRET_KEY` (fall back to `S3_*`) | read the upload, and delete it when `retainSource:false` | `GetObject` (+ `DeleteObject`) on the **uploads** bucket only |
| **Destination** | `S3_ACCESS_KEY` / `S3_SECRET_KEY` | multipart-write renditions | `PutObject` + `AbortMultipartUpload` on the **renditions** bucket only |

Attach [`iam-source-read.json`](./iam-source-read.json) to the source principal and
[`iam-destination-write.json`](./iam-destination-write.json) to the destination principal
(replace the `REPLACE_*` bucket names). Scoping them separately is the key win: the
destination credential can't read or delete uploads, and the source credential can't write
renditions — so a leak of either is contained to one bucket and a minimal action set.

If **no caller uses `retainSource:false`**, drop the `MediaEncodingSourceDelete` statement from
the source policy entirely (no delete permission at all).

### AWS

```sh
aws iam put-user-policy --user-name media-encoding-source \
  --policy-name media-encoding-source-read \
  --policy-document file://iam-source-read.json

aws iam put-user-policy --user-name media-encoding-destination \
  --policy-name media-encoding-destination-write \
  --policy-document file://iam-destination-write.json
```

### MinIO (the MX server's source backend)

MinIO accepts the same policy JSON:

```sh
mc admin policy create   myminio media-encoding-source-read  iam-source-read.json
mc admin policy attach   myminio media-encoding-source-read  --user media-encoding-source
```

### Credential rotation

1. Create a new access key for each principal (keys already scoped by the policies above).
2. Update the Fly secrets and redeploy:
   ```sh
   fly secrets set -a media-encoding \
     SOURCE_S3_ACCESS_KEY=... SOURCE_S3_SECRET_KEY=... \
     S3_ACCESS_KEY=... S3_SECRET_KEY=...
   ```
3. Delete the old keys once the new deploy is healthy.

---

## Layer 2 — app-layer bucket allowlist (config)

Defense in depth that does **not** depend on IAM being scoped correctly: the service refuses
any request naming a bucket outside an allowlist, before any S3 call (a fast `403` at enqueue,
and again at the storage layer for out-of-band jobs). See `src/buckets.ts`.

```sh
fly secrets set -a media-encoding \
  ALLOWED_SOURCE_BUCKETS=majr-uploads \
  ALLOWED_DESTINATION_BUCKETS=majr-renditions
```

- Comma-separated; **empty = unrestricted** (the single-tenant / dev default — enabling it is
  opt-in and changes no behavior for in-allowlist buckets).
- List every bucket legitimate callers target, or their requests get a `403 bucket not allowed`.

---

## What this does **not** do

Neither layer scopes buckets **per caller** — caller A could still target caller B's
allowlisted bucket. True per-caller authorization is the per-product key and bucket-grant work
(see `../bucket-grants.md`). These two layers
are the interim risk reducer until that lands.
