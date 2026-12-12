# media-encoding

Encode user-provided uploads into **streaming media** — video → HLS (multi-rendition
+ poster), audio → AAC/M4A, image → WebP. Product-agnostic capability. Bytes in → renditions out + a signed completion
callback. The service knows nothing about any product's database.

- **Archetype:** async / heavy — an HTTP **enqueue** API + a separate ffmpeg **worker**
  (BullMQ on Redis). Completion is **polled** (`GET /v1/jobs/:jobId`) or pushed via an optional
  signed **callback** — polling-only callers need no webhook and no callback secret.
- **Status:** extracted from the MX API. The encoders are lifted from majr's
  `api/src/lib/{video,audio,image}.ts` verbatim, so encoded output — and thus playback
  fidelity for artists and fans — does not drift on cutover.
- **Purity:** the encoders do `download → ffmpeg/sharp → upload` and return a manifest;
  no product DB, no schema. Source and destination buckets are named per request.

## What stays product-specific

This capability is the *encoder*. The **asset records** (majr's `Upload` / `Video` /
`Audio` / `Image` rows, post/track status, notifications) and **delivery** (CDN, signed
URLs) stay in each product. A product uploads to its own bucket, calls `/v1/encode`,
and on the callback writes its own rows from the manifest and serves the output itself.

## Contract — `/v1`

`Authorization: Bearer <product API key>`. The service resolves each key through a key map
served at `KEY_MAP_URL` (see Config). In the MX local stack, a small stub serves the key map.
JSON in/out.

| op | endpoint | request → response |
|---|---|---|
| managed upload (optional) | `POST /v1/uploads` | `{ contentType? }` (body optional) → `201 { uploadId, source, upload: { url, method: "PUT", headers, urlExpiresAt } }` |
| enqueue | `POST /v1/encode` | `EncodeRequest` → `202 { jobId, status: "QUEUED" }` (re-enqueue of a terminal jobId → `200` with its current state) |
| status | `GET /v1/jobs/:jobId` | → `{ jobId, status, manifest?, error? }` (+ presigned `outputs` on managed jobs — below) |

`GET /healthz` → `{"status":"ok"}` (unauthenticated; the Fly health check).

`GET /` (service card) · `GET /llms.txt` (agent quickstart) · `GET /openapi.json` · MCP at
`/mcp` — the self-description + agent surface.

**`EncodeRequest`:**

```jsonc
{
  "jobId": "<idempotency key>",          // also the BullMQ job id; majr passes uploadId
  "caller": "majr",                      // provenance + future per-caller metering key
  "contentType": "video/mp4",
  "source":      { "bucket": "uploads", "key": "<id>.mp4" },
  "destination": { "bucket": "public",  "prefix": "<id>" },
  "outputs": {                            // optional; defaults below match majr today
    "video": { "format": "hls", "renditions": ["240p","360p","480p","720p","1080p"], "poster": true },
    "audio": { "format": "m4a", "bitrate": "192k" },
    "image": { "format": "webp", "maxWidth": 1080 }
  },
  "callback": { "url": "https://api.example.com/encodingCallback" },
  "privacy":  { "retainSource": true }    // false ⇒ delete the source object after encode
}
```

**Completion callback** — signed `POST` to `callback.url`, retried with backoff,
idempotent on `jobId`. Header `X-Majr-Signature: sha256=<HMAC over the raw body>`
(secret = `MEDIA_ENCODING_CALLBACK_SECRET`). One `SUCCEEDED` on success; one `FAILED`
only after retries are exhausted.

```jsonc
{
  "jobId": "...", "caller": "majr",
  "status": "SUCCEEDED",                 // or "FAILED"
  "error": null,
  "manifest": {                          // null on FAILED
    "type": "video",
    "primary":    { "path": "<prefix>/playlist.m3u8", "aspectRatio": 1.777, "durationSec": 212 },
    "poster":     { "path": "<prefix>/poster.webp", "aspectRatio": 1.777 },
    "renditions": [ { "height": 1920, "width": 1080, "bandwidth": 5000000, "path": "<prefix>/1080p.m3u8" } ]
  }
}
```

`type: "audio"` → `primary { path, durationSec }`, `metadata`. `type: "image"` →
`primary { path, aspectRatio }`. All `path`s are keys under `destination.prefix` in the
destination bucket; the caller builds its own CDN URL from them.

## Managed temporary storage (contract v1.2.0)

Bring-your-own-bucket (above) stays the default and is byte-identical to v1. With
`SCRATCH_BUCKET` configured, a caller with **no storage infrastructure** can run the whole
journey:

- `POST /v1/uploads` mints a presigned **PUT** into the caller's tenant namespace in the managed
  scratch bucket and returns the `source` to pass to `/v1/encode`. The service never moves media
  bytes — the caller PUTs them itself.
- `POST /v1/encode` with that `source` and **`destination` omitted** ⇒ renditions land in managed
  scratch too.
- `GET /v1/jobs/:jobId` on a succeeded managed job returns `storage: "managed-temporary"` plus
  presigned outputs minted **at poll time**: `manifest`, `primaryPlayback`, `poster?`, and a
  complete `outputs[]` (`{ path, bytes, url, urlExpiresAt, objectExpiresAt }`). HLS presigns are
  per-object (not a streamable package) — the documented flow is download-the-prefix + rehost.
- **Two expiries, never one:** `urlExpiresAt` (presign validity — re-poll to refresh; upload 900s,
  outputs 3600s) vs `objectExpiresAt` (~72h object life, enforced by the bucket lifecycle rule).
  Managed job records live exactly as long as the objects; a poll past expiry → `410 Gone`. A
  managed `jobId` stays reserved for its result's life — reuse → `409 managed_job_id_in_use`.
- **Readiness is proven before minting:** bucket config + allowlists + an active credential
  capability probe gate both `/v1/uploads` and managed-default enqueue — any gap is one deliberate
  `503 managed_storage_unavailable` (no orphan URL, never an accidental 500). `SCRATCH_BUCKET`
  unset ⇒ the whole surface is inert and v1 behavior is unchanged.

## MCP — the agent surface (contract v1.3.0)

`POST /mcp` — standard MCP over **stateless Streamable HTTP**; any MCP client works. Same
per-product bearer keys as `/v1`. A thin adapter over the same transport-neutral operations
layer (`src/operations.ts`) — it holds no logic of its own. Exactly three tools:

| tool | wraps |
|---|---|
| `create_upload` | `POST /v1/uploads` — returns the presigned upload *contract*; the agent PUTs the bytes itself (media bytes never travel through MCP) |
| `encode_media` | `POST /v1/encode` |
| `get_encoding_job` | `GET /v1/jobs/:jobId` — poll to terminal |

Usage events from MCP-enqueued jobs carry `via: "mcp"` (HTTP ones `via: "http"`).

## Auth, identity, and metering

- **Keys, not a shared secret:** the service resolves a presented key via the
  **key map** (`KEY_MAP_URL`) into `{account, product}`.
  The map is cached (TTL 60s) with **last-known-good** semantics + a retry cooldown, so a key-map
  outage never fails known-key traffic.
- **503 is never a key verdict:** while the map has never loaded (cold boot with the key map down),
  an unknown key answers `503` + `Retry-After` — do **not** rotate keys on 503; retry. A
  definitive `401` is only given once the map is loaded.
- **403 = valid key, wrong service (per-service key scopes):** a key scoped away from
  `media-encoding` answers `403` problem+json with `code=insufficient_service_scope` +
  `required_scope`/`granted_scopes` and `WWW-Authenticate: Bearer error="insufficient_scope",
  scope="media-encoding"` — use a key scoped for this service; do **not** rotate. Identical on
  HTTP and the `/mcp` transport.
- **Attribution comes from the credential:** a key-authed request's `caller` must equal the key's
  product name (else 400); the resolved identity — never a body field — is stamped onto the job.
- **Per-product jobId space:** the queue id namespaces the caller's `jobId` by resolved identity,
  so idempotency is per product — two products may reuse a jobId without collision, and
  cross-product job reads 404 (no existence leak).
- **Metering:** one usage event per **terminal** outcome — SUCCEEDED *and* FAILED (COGS is
  incurred either way; chargeability is a billing decision) — POSTed best-effort to the shared
  ledger (`USAGE_INGEST_URL`). It never blocks, delays, or fails an encode or callback.
  Quantities: `jobs`, `input_bytes`, `output_bytes`, `encode_ms`, `duration_seconds`,
  `renditions` (measures accumulate across retry attempts); labels: `media_type`, `status`;
  plus `via: "http" | "mcp"` — the surface that enqueued the job.
  **Counts and enums only** — never buckets, keys, URLs, jobIds, or filenames. A failed write
  logs `meter_write_failed` with the same counts (the reconciliation backstop); unconfigured ⇒
  log-only (`meter_disabled_event`).

## Config (env)

| var | purpose |
|---|---|
| `KEY_MAP_URL` + `KEY_MAP_TOKEN` | per-product key auth: the key-map endpoint (any server that answers `GET /v1/keys/map`) + the static `KEY_MAP_TOKEN` shared secret (**not** a product key). Either unset ⇒ key auth inert ⇒ every `/v1` request `503`s (per-product keys are the only credential). |
| `USAGE_INGEST_URL` | a usage-ingest endpoint (authed by the same `KEY_MAP_TOKEN`). Unset ⇒ metering log-only. |
| `MEDIA_ENCODING_SERVICE_TOKEN` | **retired** — the legacy shared bearer (no longer used). The dual-accept code path has now been **removed** (keys-only): the variable is ignored and authenticates no one. |
| `IDENTITY_CACHE_TTL_MS` / `IDENTITY_CACHE_RETRY_COOLDOWN_MS` / `KEY_MAP_FETCH_TIMEOUT_MS` | key-map cache freshness (60000) / refresh-retry backoff once a map has loaded (10000; outages serve last-known-good) / fetch timeout (2000, one flat bound for boot and request-path fetches alike; the cooldowns absorb a timeout, an unbounded hang would stall every auth miss behind it). |
| `IDENTITY_CACHE_COLD_RETRY_COOLDOWN_MS` | cold-start containment: retry backoff **before the first** key-map load, when there is no last-known-good and every keyed request 503s (1000; also the `Retry-After` value on that 503). Validated at boot — must be > 0 — so a nonsense value refuses to start rather than arming a tight refetch loop. The boot warm is a **single** best-effort fetch, so keep the key-map service warm. |
| `USAGE_POST_TIMEOUT_MS` | usage-event POST timeout (3000). |
| `MEDIA_ENCODING_PUBLIC_BASE_URL` | base URL advertised in the service card / llms.txt / OpenAPI. Code default `http://localhost:8080`. |
| `MEDIA_ENCODING_CALLBACK_SECRET` | HMAC secret for signing callbacks. Empty ⇒ **polling-only mode**: the worker still boots, a callback-bearing enqueue is refused up front (`503 callback_delivery_unavailable`), and a callback job that still reaches a secretless worker fails closed (never an unsigned send). |
| `SCRATCH_BUCKET` / `UPLOAD_PRESIGN_TTL_SECONDS` / `OUTPUT_PRESIGN_TTL_SECONDS` / `SCRATCH_OBJECT_TTL_SECONDS` | managed temporary storage (section above): the scratch bucket (unset ⇒ surface inert) + presign TTLs (900 / 3600) + object life (259200 ≈ 72h; must mirror the bucket lifecycle rule). The scratch bucket lives on the destination S3 backend and must appear in both bucket allowlists. |
| `REDIS_URL` | BullMQ backend (this service's own Redis). |
| `S3_ENDPOINT` / `S3_REGION` / `S3_ACCESS_KEY` / `S3_SECRET_KEY` / `S3_FORCE_PATH_STYLE` | **destination** storage profile (renditions out). Buckets named per request. |
| `SOURCE_S3_ENDPOINT` / `SOURCE_S3_REGION` / `SOURCE_S3_ACCESS_KEY` / `SOURCE_S3_SECRET_KEY` / `SOURCE_S3_FORCE_PATH_STYLE` | **source** storage profile (uploads in), when the source is a *different* backend than the destination. Each unset field falls back to the matching `S3_*`, so a single-backend deployment can omit all of these. (majr: source = self-hosted MinIO, destination = AWS S3.) |
| `WORKER_CONCURRENCY` | jobs per worker (default 1). |
| `SCRATCH_DIR` | per-job scratch root (default `/tmp/media-encoding`). |
| `WORKER_IDLE_STOP_MS` / `WORKER_IDLE_POLL_MS` | scale-to-zero worker: stop this machine after the queue has been continuously empty this long (default **0 = disabled**, i.e. always-on as before), checked every `WORKER_IDLE_POLL_MS` (15000). The check reads real BullMQ depth — `waiting + active + delayed + paused` — so a long encode can never be mistaken for idleness. |
| `FLY_WAKE_RECONCILE_MS` | how often the web process re-asserts "if work is queued, a worker is running" (default 30000; **0 disables**, positives floored at 5000). This is the backstop that makes wake races self-healing — see the section below. |
| `WORKER_STOP_SETTLE_MS` / `WORKER_STOP_SETTLE_POLL_MS` | how long the worker watches its own machine state before concluding that an ambiguous stop never landed (default 10000 / 1000). It stays **paused** for this window: one immediate read can say `started` simply because Fly has not moved the machine yet. The worker closes **only** on positive proof it is departing — an unreadable API resumes, because closing a machine that stayed `started` is unrecoverable. |
| `FLY_API_TOKEN` / `FLY_API_URL` / `FLY_API_TIMEOUT_MS` / `FLY_WAKE_COOLDOWN_MS` | scale-to-zero worker: lets the API start a sleeping worker on enqueue. Unset token ⇒ the whole mechanism is inert. `FLY_APP_NAME` / `FLY_MACHINE_ID` are injected by Fly. ⚠️ Fly secrets are app-scoped, so this token also reaches the ffmpeg worker's env — scope it to **this app only**, never org-wide. |
| `BUCKET_GRANTS` | optional per-identity bucket grants (JSON). Unset ⇒ enforcement off. See [`docs/bucket-grants.md`](docs/bucket-grants.md). |
| `CALLBACK_ALLOW_PRIVATE_NETWORK` | **local development only.** `true` lets callbacks go to private or loopback addresses (the e2e scripts and the MX local stack need it). Never set it on a shared deployment: it turns off the SSRF check on callback URLs. |
| `CALLBACK_TIMEOUT_MS` / `CALLBACK_MAX_ATTEMPTS` | callback delivery (default 10000 / 5). |
| `FFMPEG_PATH` / `FFPROBE_PATH` | optional; otherwise resolved from `PATH`. |
| `PORT` | API bind port (Fly/Cloud Run inject it; default 8080). |
| `SENTRY_DSN` / `SENTRY_ENVIRONMENT` / `SENTRY_RELEASE` | optional error reporting (see `src/sentry.ts`). Empty DSN ⇒ disabled. Reports terminal encode/callback failures alongside the logs; tracing off. |
| `POSTHOG_API_KEY` / `POSTHOG_HOST` | optional usage analytics (see `src/posthog.ts`). Empty key ⇒ disabled. Counts/identifiers only (enqueues, outcomes, durations); the usage ledger stays the billing truth. |

## Run locally

Use Node.js 22.22 or later (`engines` in `package.json`). The Docker image uses Node.js 24.
The encoder tests and the e2e scripts also need `ffmpeg` and `ffprobe` on `PATH`. Without
them, the ffmpeg tests skip.

```sh
npm install
docker compose up -d            # Redis (6380) + MinIO (9100) with uploads/public buckets
npm run build

# API + worker (two terminals), wired to the local stack. Keys-only auth: /v1 resolves every
# caller against the key map, so an authed local request needs KEY_MAP_URL +
# KEY_MAP_TOKEN pointed at something serving GET /v1/keys/map (sha256(<key>) ->
# {account, product}) — a real key-map service, or a local stub. (Omit both to boot for healthz only.)
REDIS_URL=redis://127.0.0.1:6380 S3_ENDPOINT=http://localhost:9100 S3_REGION=us-east-1 \
S3_ACCESS_KEY=minioadmin S3_SECRET_KEY=minioadmin S3_FORCE_PATH_STYLE=true \
KEY_MAP_URL=http://localhost:8790/v1/keys/map KEY_MAP_TOKEN=dev \
MEDIA_ENCODING_CALLBACK_SECRET=dev-callback-secret \
npm run dev:server
# ...and `npm run dev:worker` with the same env.

curl -s localhost:8080/healthz          # health needs no auth
# an authed op — <key> is any value whose sha256 the key map resolves to an account/product
curl -s localhost:8080/v1/jobs/none -H 'Authorization: Bearer <key>'
```

Tests (pure unit + an ffmpeg-gated encoder integration test):

```sh
npm test
```

Full async smoke (seed → enqueue → encode → signed callback) and the failure path:

```sh
npm run compose:up
REDIS_URL=redis://127.0.0.1:6380 S3_ENDPOINT=http://localhost:9100 S3_REGION=us-east-1 \
S3_ACCESS_KEY=minioadmin S3_SECRET_KEY=minioadmin S3_FORCE_PATH_STYLE=true \
MEDIA_ENCODING_CALLBACK_SECRET=dev-callback-secret CALLBACK_ALLOW_PRIVATE_NETWORK=true \
npm run e2e
```

`CALLBACK_ALLOW_PRIVATE_NETWORK=true` lets the worker call the script's listener on
`localhost`. Without it, the SSRF guard blocks the callback and the run times out.

### Verifying a runtime bump (Node / ffmpeg base image)

`npm test` and `npm run e2e` above run against the **host's** ffmpeg/Node — not the shipped
image. To validate a base-image change against the exact image that you deploy, drive the built
runtime image instead of the in-process worker (the `image-test` compose profile):

```sh
docker compose --profile image-test up -d --build     # builds Dockerfile `runtime`, drains the queue
REDIS_URL=redis://127.0.0.1:6380 S3_ENDPOINT=http://localhost:9100 S3_REGION=us-east-1 \
S3_ACCESS_KEY=minioadmin S3_SECRET_KEY=minioadmin S3_FORCE_PATH_STYLE=true \
MEDIA_ENCODING_CALLBACK_SECRET=dev-callback-secret CALLBACK_ALLOW_PRIVATE_NETWORK=true \
E2E_EXTERNAL_WORKER=1 E2E_CALLBACK_HOST=host.docker.internal npm run e2e
# same flags on scripts/e2e-fail.ts → exactly one FAILED callback
```

This proves the exact shipped image boots and encodes end to end on the new base. Encoded-output
fidelity comparison across two images (a proper ffprobe/size diff over a real-media corpus) is a
separate concern; it lands as a dedicated comparator before the ffmpeg bump, not here.

### ffmpeg in the Docker image

The `Dockerfile` copies static `ffmpeg` and `ffprobe` binaries from the `mwader/static-ffmpeg`
image (pinned by digest). That build uses `--enable-gpl --enable-version3`, so these binaries
are under the GNU GPL version 3, not Apache-2.0. The source code in this folder does not
include them. If you publish an image built from this `Dockerfile`, follow the GPL terms for
those binaries.

## Scale-to-zero worker

This section describes the closed service's Fly.io deployment. This repository does not include
its `fly.toml`. The mechanism is off unless you set `FLY_API_TOKEN` (wake) and
`WORKER_IDLE_STOP_MS` (sleep). On a different host, run the worker all the time, or use that
host's own way to start and stop it.

The worker holds no HTTP surface, so the Fly proxy can neither start nor stop it — proxy
autostart fires on proxied traffic and nothing routes to the worker. That is why it used to run
24/7, which cost too much for the low volume of encodes. Wake and
sleep are therefore driven explicitly (`src/flyMachines.ts`):

- **Wake** — a job accepted by `POST /v1/encode` starts every stopped machine in the `worker`
  group. Not awaited: the job is already durably in Redis, so the `202` is truthful either way,
  and the caller never waits on the Fly API.
- **Pull backstop** — `GET /v1/jobs/:id` re-wakes while a job reads `QUEUED`, so a caller that is
  polling repairs a dropped wake with no operator action. Same push/pull pairing this service
  already uses for callbacks.
- **Sleep** — the worker stops itself once the queue has been continuously empty for
  `WORKER_IDLE_STOP_MS`. Work-aware by construction: `auto_stop_machines` would be wrong here
  even with a service attached, because the proxy stops on idle *connections* and an encode holds
  none — it would stop the machine mid-ffmpeg.

### The reconciler

The wake path is a set of point-in-time handshakes, and no handshake spanning Redis and the Fly API
can be made atomic. Rather than trying to close each window individually, the web process — which is
always on — re-asserts one invariant on a timer:

> **If work is queued, a worker is running.**

Any violation is repaired within one `FLY_WAKE_RECONCILE_MS` interval, whatever caused it: a wake
suppressed by the cooldown, a sleep that crossed an enqueue, a worker that died during startup, an
operator scaling something by hand. No caller has to poll. It costs one Redis count per interval,
and a Fly call only when work is actually outstanding.

The `worker` group is declared, but both halves of the wake/sleep pair are off unless their
settings are set: `FLY_API_TOKEN` for the wake, and `FLY_API_TOKEN` plus `WORKER_IDLE_STOP_MS`
for the sleep (see Config above). A wake with no sleep never
saves anything; a sleep with no wake strands queued jobs. Declaring the group WITHOUT both
secrets is the expensive state: the machine exists and nothing ever stops it.

A stopped machine bills only its rootfs, which is the intended steady state — a worker that
EXISTS and is stopped. A worker group scaled to **zero** is different and worse: there is no
machine to start, so nothing can wake it, and the API logs `worker_wake_no_machines` and reports
to Sentry because no amount of retrying fixes that state.

## Consume it (any product)

Keep a thin client that builds an `EncodeRequest`, POSTs it with your product's API key,
and a webhook that verifies `X-Majr-Signature` and writes the caller's rows from the manifest.

- **MX server (Node):** `server/api/src/lib/mediaEncoding.ts` enqueues from `filedrop`;
  `server/api/src/functions/encodingCallback` receives the callback and
  drives the existing `createVideo` / `createImage` / audio create + `Upload.setStatus`.

