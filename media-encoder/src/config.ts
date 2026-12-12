/**
 * Service config from env (12-factor). No secrets in code.
 *
 * The key-map settings and the callback secret are intentionally allowed to be empty so the
 * process still boots in dev/test — but with no key map the API rejects every /v1 request
 * (fail-closed).
 */

import { parseBucketGrants } from './grants'

function env(name: string, fallback?: string): string {
  const value = process.env[name]
  if (value === undefined || value === '') {
    if (fallback !== undefined) return fallback
    return ''
  }
  return value
}

function intEnv(name: string, fallback: number): number {
  const raw = process.env[name]
  if (!raw) return fallback
  const n = Number.parseInt(raw, 10)
  return Number.isFinite(n) ? n : fallback
}

function boolEnv(name: string, fallback: boolean): boolean {
  const raw = process.env[name]
  if (raw === undefined || raw === '') return fallback
  return raw === 'true' || raw === '1'
}

/** Comma-separated env → trimmed, non-empty entries. Unset/empty => []. */
function listEnv(name: string): string[] {
  const raw = process.env[name]
  if (!raw) return []
  return raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
}

/**
 * Read a TTL-style env with bounds. Unset/empty → fallback (valid). Set but non-numeric or out of
 * [min, max] → fallback (a SAFE value is always used at runtime) AND flagged invalid, so a
 * readiness gate can refuse the managed journey with a deliberate 503 rather than silently run on
 * a nonsensical retention/expiry value. Returns the effective value + whether the raw config was
 * acceptable.
 */
function boundedTtlEnv(
  name: string,
  fallback: number,
  min: number,
  max: number
): { value: number; valid: boolean } {
  const raw = process.env[name]
  if (raw === undefined || raw === '') return { value: fallback, valid: true }
  const n = Number.parseInt(raw, 10)
  if (!Number.isFinite(n) || n < min || n > max) return { value: fallback, valid: false }
  return { value: n, valid: true }
}

// S3's presigned-URL expiry hard limit (7 days); an over-limit expiresIn makes getSignedUrl throw.
const MAX_PRESIGN_TTL_SECONDS = 7 * 24 * 60 * 60
// Managed object/job retention bounds: at least an hour to be useful; at most 30 days to bound the
// BullMQ completed-job metadata this retention keeps (see queue.ts).
const MIN_OBJECT_TTL_SECONDS = 60 * 60
const MAX_OBJECT_TTL_SECONDS = 30 * 24 * 60 * 60

/**
 * S3-compatible storage profiles. The destination (renditions out) and the source (uploads
 * in) can be DIFFERENT backends: majr reads source uploads from a self-hosted MinIO but
 * writes renditions to AWS S3 — two endpoints, two credential sets — so a single client
 * can't serve both. The destination profile is the base; SOURCE_S3_* overrides it per field,
 * and anything left unset falls back to the destination value. A single-backend caller (local
 * dev, or one whose uploads and outputs share a store) therefore needs no SOURCE_S3_* vars.
 */
const s3Destination = {
  endpoint: env('S3_ENDPOINT') || undefined,
  region: env('S3_REGION', 'us-east-1'),
  accessKeyId: env('S3_ACCESS_KEY'),
  secretAccessKey: env('S3_SECRET_KEY'),
  forcePathStyle: boolEnv('S3_FORCE_PATH_STYLE', true),
}

const s3Source = {
  endpoint: env('SOURCE_S3_ENDPOINT') || s3Destination.endpoint,
  region: env('SOURCE_S3_REGION') || s3Destination.region,
  accessKeyId: env('SOURCE_S3_ACCESS_KEY') || s3Destination.accessKeyId,
  secretAccessKey: env('SOURCE_S3_SECRET_KEY') || s3Destination.secretAccessKey,
  forcePathStyle: boolEnv('SOURCE_S3_FORCE_PATH_STYLE', s3Destination.forcePathStyle),
}

export const config = {
  port: intEnv('PORT', 8080),
  logLevel: env('LOG_LEVEL', 'info'),

  /** Public HTTPS base for self-links on the discovery surface (/, /llms.txt, /openapi.json). */
  publicBaseUrl: env('MEDIA_ENCODING_PUBLIC_BASE_URL', 'http://localhost:8080'),

  /**
   * Key map: per-product API keys resolve through a TTL-cached key map
   * fetched from KEY_MAP_URL with the static KEY_MAP_TOKEN. BOTH unset => key auth is
   * inert and the API rejects every /v1 request with a retryable 503 (keys are the only
   * credential, so a deploy can precede its secrets landing — safe-by-absence).
   */
  keyMapUrl: env('KEY_MAP_URL'),
  keyMapToken: env('KEY_MAP_TOKEN'),
  identity: {
    cacheTtlMs: intEnv('IDENTITY_CACHE_TTL_MS', 60_000),
    retryCooldownMs: intEnv('IDENTITY_CACHE_RETRY_COOLDOWN_MS', 10_000),
    // Cold-start containment: this web machine is kept warm
    // (fly.toml min_machines_running=1) but every deploy / restart boots it afresh, and before
    // the FIRST successful load there is no last-known-good to protect — every keyed request
    // answers 503. So pre-load failures retry at this much faster cadence than the steady-state
    // outage cooldown above, and this value is what that 503 advertises as its Retry-After.
    //
    // The boot warm is ONE best-effort fetch (identityCache.warm), so boot's worst hold is a
    // single key-map fetch at KEY_MAP_FETCH_TIMEOUT_MS (2s) — see fly.toml's health-check
    // comment. Keep the key-map service warm, or the first fetch can time out.
    coldRetryCooldownMs: intEnv('IDENTITY_CACHE_COLD_RETRY_COOLDOWN_MS', 1_000),
    // Bounded so an idle (scaled-to-zero) key-map service can't stall auth misses; the cache
    // cooldown absorbs timeouts.
    fetchTimeoutMs: intEnv('KEY_MAP_FETCH_TIMEOUT_MS', 2_000),
  },

  /** Usage-ingest endpoint (authed by the same KEY_MAP_TOKEN as the key map). Unset =>
   *  metering disabled: events go to the log stream only (safe-by-absence). */
  usageIngestUrl: env('USAGE_INGEST_URL'),
  meter: {
    // Fired AFTER callback resolution, so this bounds background time, not caller latency —
    // still kept tight; the meter_write_failed log backstop covers anything dropped.
    postTimeoutMs: intEnv('USAGE_POST_TIMEOUT_MS', 3_000),
  },

  /** HMAC secret for signing completion callbacks. Empty is allowed (polling-only deployments
   *  need no secret): the worker still boots, but a callback-bearing enqueue is rejected with a
   *  deliberate 503 and any callback-bearing job that reaches the worker fails closed rather than
   *  sending an unsigned callback. */
  callbackSecret: env('MEDIA_ENCODING_CALLBACK_SECRET'),

  redisUrl: env('REDIS_URL', 'redis://default:@localhost:6379'),

  // Read/delete go through s3Source, writes through s3Destination — see the profiles above.
  s3Source,
  s3Destination,

  /**
   * Optional bucket allowlists bounding which buckets the service will read/delete (source)
   * or write (destination), independent of the (often broad) IAM scope of its credentials.
   * This is the app-layer complement to least-privilege IAM: even if a leaked service token
   * or a broadly-scoped credential could reach other buckets, requests naming a bucket outside
   * the allowlist are refused. Empty => unrestricted (single-tenant / dev default; no behavior
   * change). Set ALLOWED_SOURCE_BUCKETS / ALLOWED_DESTINATION_BUCKETS (comma-separated) to lock
   * down. Does NOT require any caller change — callers already target these buckets.
   */
  bucketAllowlist: {
    source: listEnv('ALLOWED_SOURCE_BUCKETS'),
    destination: listEnv('ALLOWED_DESTINATION_BUCKETS'),
  },

  /**
   * Per-identity bucket GRANTS (grants.ts) — the per-CALLER complement to the global allowlist
   * above. The allowlist bounds which buckets the SERVICE may touch; it is not per-caller, so on a
   * shared deployment any valid key could name another tenant's allowlisted bucket as a
   * bring-your-own-bucket source/destination. Grants bind an account (optionally one product) to
   * explicit (bucket, prefix) rules for source and destination independently; a non-scratch bucket
   * is allowed only if a grant for that caller covers it. Enforcement keys off PRESENCE, not
   * emptiness: UNSET/blank => `null` => enforcement OFF (the allowlist stays the only bound, no
   * behavior change); SET — including an explicit `[]` — turns on fail-closed per-identity
   * enforcement, where `[]` is a deliberate deny-all. Managed SCRATCH access is
   * UNAFFECTED — it stays tenant-scoped by prefix (scratch.ts). Malformed JSON throws at boot.
   */
  bucketGrants: parseBucketGrants(env('BUCKET_GRANTS')),

  /**
   * Managed temporary scratch storage (managed storage). When `bucket` is
   * set, the service offers a zero-storage path: `POST /v1/uploads` mints a presigned PUT into
   * this bucket, a managed-destination encode writes renditions back into it, and both are
   * handed to the caller as presigned GETs minted at poll time. Unset (default) => `/v1/uploads`
   * returns 503 and managed defaults are inert — exactly today's behavior (feature-by-absence).
   *
   * The scratch bucket lives on the DESTINATION S3 backend (storage.ts routes reads/deletes for
   * it to the destination client) and must ALSO appear in both bucket allowlists. A bucket
   * lifecycle rule — not this service — expires its objects (~3 days); the TTLs below bound only
   * how long a single minted presigned URL is usable, never object lifetime, so re-polling can
   * always mint a fresh URL while the object still exists.
   */
  scratch: (() => {
    // Presigned PUT validity for a fresh upload URL. Short by design: the agent PUTs at once.
    const upload = boundedTtlEnv('UPLOAD_PRESIGN_TTL_SECONDS', 900, 1, MAX_PRESIGN_TTL_SECONDS)
    // Presigned GET validity for managed outputs, minted at poll time. Need not cover the
    // whole object lifetime — a later poll re-mints — so it is deliberately shorter than the ~72h
    // window.
    const output = boundedTtlEnv('OUTPUT_PRESIGN_TTL_SECONDS', 3600, 1, MAX_PRESIGN_TTL_SECONDS)
    // The managed object lifetime, in seconds. NOT enforced here — the S3 bucket lifecycle rule is —
    // but it is the ONE authoritative window the durable snapshot's `managedExpiresAt` derives from
    // (snapshot.ts), which is in turn the value every output's `objectExpiresAt` reports AND the
    // boundary polling refuses to mint URLs past. So the advertised
    // expiry, the poll cutoff, and the record TTL can never disagree. Default 3 days = 72h; must
    // mirror the bucket lifecycle rule.
    const object = boundedTtlEnv(
      'SCRATCH_OBJECT_TTL_SECONDS',
      3 * 24 * 60 * 60,
      MIN_OBJECT_TTL_SECONDS,
      MAX_OBJECT_TTL_SECONDS
    )
    return {
      bucket: env('SCRATCH_BUCKET', ''),
      uploadPresignTtlSeconds: upload.value,
      outputPresignTtlSeconds: output.value,
      objectTtlSeconds: object.value,
      // True only when every SET TTL env parsed to an in-range value. A readiness gate treats
      // `false` as "managed storage misconfigured" → deliberate 503, never a silent bad run.
      ttlConfigValid: upload.valid && output.valid && object.valid,
    }
  })(),

  worker: {
    concurrency: intEnv('WORKER_CONCURRENCY', 1),
    scratchDir: env('SCRATCH_DIR', '/tmp/media-encoding'),
    /**
     * Stop this machine after the queue has been empty this long. 0 disables the sleep, which is
     * the correct setting for any deployment that keeps the worker always-on. The default is off,
     * so nothing changes until the secret and the env are both set.
     */
    idleStopMs: intEnv('WORKER_IDLE_STOP_MS', 0),
    /**
     * How often the idle check runs. Bounded well under idleStopMs so the sleep is not coarse, and
     * FLOORED at 1s: `setInterval` coerces 0 or a negative delay to ~1ms, which would spin the
     * queue-count read against Redis continuously.
     */
    idlePollMs: Math.max(1_000, intEnv('WORKER_IDLE_POLL_MS', 15_000)),
    /** How long to watch machine state before deciding an ambiguous stop never landed. */
    stopSettleMs: Math.max(1_000, intEnv('WORKER_STOP_SETTLE_MS', 10_000)),
    stopSettlePollMs: Math.max(250, intEnv('WORKER_STOP_SETTLE_POLL_MS', 1_000)),
  },

  /**
   * Fly Machines API — lets the API wake the scale-to-zero worker and lets the worker put itself
   * back to sleep (flyMachines.ts). `appName` and `machineId` are injected by Fly at runtime; only
   * the token is ours to set. BOTH the token and an app name must be present or every call is a
   * no-op, so this stays inert in dev/test and on a deploy whose secret has not landed yet.
   *
   * ⚠️ Fly secrets are APP-scoped, not process-scoped, so FLY_API_TOKEN lands in the ffmpeg
   * worker's environment too, so treat it as exposed to the process that decodes untrusted media.
   * Mint the narrowest token that can start/stop machines on THIS app, never an org-wide one.
   */
  fly: {
    apiUrl: env('FLY_API_URL', 'https://api.machines.dev'),
    apiToken: env('FLY_API_TOKEN'),
    appName: env('FLY_APP_NAME'),
    machineId: env('FLY_MACHINE_ID'),
    // Bounds the wake on the caller's enqueue path. Short: a slow wake is absorbed by the pull
    // backstop, whereas a slow enqueue is felt by the caller.
    // Floored at 500ms: a 0/negative value makes the abort fire at ~1ms, so EVERY list/start/stop
    // aborts before Fly can answer and a sleeping worker can never be woken.
    timeoutMs: Math.max(500, intEnv('FLY_API_TIMEOUT_MS', 3_000)),
    // After a successful wake, skip re-asking for this long. A booting machine reports
    // `starting` for several seconds and re-issuing start against it is wasted API load.
    wakeCooldownMs: intEnv('FLY_WAKE_COOLDOWN_MS', 10_000),
    /**
     * How often the web process re-asserts "if work is queued, a worker is running". This is the
     * backstop that makes every wake race self-healing rather than requiring each handshake to be
     * atomic. 0 disables it. Floored at 5s so a misconfiguration cannot turn it
     * into a hot loop against Redis and the Fly API.
     */
    reconcileMs: (() => {
      // 0 must DISABLE the reconciler, as documented — a bare Math.max would silently turn the
      // advertised opt-out into a 5s loop. Floor positives only.
      const raw = intEnv('FLY_WAKE_RECONCILE_MS', 30_000)
      return raw <= 0 ? 0 : Math.max(5_000, raw)
    })(),
  },

  /**
   * Guards on the *untrusted media* the worker processes. The direct caller is a trusted
   * sibling, but the source BYTES are ultimately end-user uploads — so every one of these
   * bounds a way a hostile file can exhaust the worker (disk, memory, CPU, wall-clock) or
   * hang it. Tunable per deployment; the defaults suit majr's mobile media.
   */
  limits: {
    // Reject a source object larger than this before/while streaming it to scratch, so one
    // request can't ENOSPC the worker. 2 GiB covers long phone videos with headroom.
    maxSourceBytes: intEnv('MAX_SOURCE_BYTES', 2 * 1024 * 1024 * 1024),
    // Reject an image whose decoded pixel count exceeds this BEFORE decoding — a tiny HEIC
    // can declare huge dimensions and OOM the worker (w*h*4 bytes RGBA). 100 MP ≈ 400 MB.
    maxImagePixels: intEnv('MAX_IMAGE_PIXELS', 100_000_000),
    // Reject audio/video whose probed duration exceeds this, so a multi-hour or looped file
    // can't spin ffmpeg for hours / flood the destination bucket with segments. 1 hour.
    maxDurationSec: intEnv('MAX_DURATION_SEC', 60 * 60),
    // Wall-clock kill for a hung ffprobe (crafted input that never exits).
    ffprobeTimeoutMs: intEnv('FFPROBE_TIMEOUT_MS', 30_000),
    // Wall-clock kill for a single ffmpeg run (one rendition / one transcode / poster).
    ffmpegTimeoutMs: intEnv('FFMPEG_TIMEOUT_MS', 30 * 60_000),
    // How many renditions to encode concurrently per job (was unbounded: all at once).
    renditionConcurrency: Math.max(1, intEnv('RENDITION_CONCURRENCY', 2)),
  },

  callback: {
    timeoutMs: intEnv('CALLBACK_TIMEOUT_MS', 10_000),
    // At least one attempt: 0 would make sendCallback's loop never run, silently dropping
    // every completion callback (no delivery, no error) — a stuck upload with a green service.
    maxAttempts: Math.max(1, intEnv('CALLBACK_MAX_ATTEMPTS', 5)),
    // Local development only: allow callback URLs that resolve to private or loopback addresses.
    // The local Docker stack needs it, because the MX API runs on the host
    // (host.docker.internal). Never set it on a shared deployment: it turns off the SSRF check on
    // caller-chosen callback URLs (egressGuard.ts).
    allowPrivateNetwork: boolEnv('CALLBACK_ALLOW_PRIVATE_NETWORK', false),
  },

  /**
   * Optional Sentry error reporting (see sentry.ts). Empty DSN => disabled (dev/test default,
   * no behavior change). Reports terminal encode/callback failures IN ADDITION to the logs so
   * a silent failure is an alert, not just an untailed log line. Error monitoring only — no
   * tracing option is set (even 0 would trip v8 into loading perf instrumentation), so zero
   * perf overhead on the worker.
   */
  sentry: {
    dsn: env('SENTRY_DSN'),
    environment: env('SENTRY_ENVIRONMENT') || env('NODE_ENV', 'development'),
    release: env('SENTRY_RELEASE') || undefined,
  },

  /**
   * Optional PostHog usage analytics (see posthog.ts). Empty key => disabled (dev/test default,
   * and the safe state for any deploy without the secret). Events go to the
   * service's own project; counts and identifiers only.
   */
  posthog: {
    apiKey: env('POSTHOG_API_KEY'),
    host: env('POSTHOG_HOST') || 'https://us.i.posthog.com',
  },

  ffmpegPath: env('FFMPEG_PATH') || undefined,
  ffprobePath: env('FFPROBE_PATH') || undefined,
} as const

// Fail closed in production rather than silently connecting to localhost Redis (which would
// make every enqueue hang until the caller times out, with /healthz still green).
if (process.env.NODE_ENV === 'production' && !process.env.REDIS_URL) {
  throw new Error('REDIS_URL is required in production')
}

// Nonsensical retry timing fails the boot rather than arming a tight loop: a
// zero/negative cold cooldown makes every pre-load failure retryable immediately (Node coerces
// non-positive timer delays to ~0), so a fast-failing key-map service would be hammered by request traffic
// with no gap at all. Non-numeric strings never reach here: intEnv already falls back to the
// (valid) default for those.
if (config.identity.coldRetryCooldownMs <= 0) {
  throw new Error(
    `IDENTITY_CACHE_COLD_RETRY_COOLDOWN_MS must be a positive number of milliseconds, got ${config.identity.coldRetryCooldownMs}`
  )
}

export const QUEUE_NAME = 'encode'
