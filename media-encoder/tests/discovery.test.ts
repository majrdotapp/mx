/**
 * Discovery surface tests on a bare Fastify instance (importing server.ts would open the
 * BullMQ/Redis connection at module load). registerDiscoveryRoutes is exactly what server.ts
 * mounts, so route behavior here is route behavior in production; the auth-bypass property is
 * structural (these routes never consult the bearer check) and asserted by calling with no
 * Authorization header throughout.
 */

import Fastify from 'fastify'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  buildServiceCard,
  registerDiscoveryRoutes,
  renderLlmsTxt,
  SERVICE_VERSION,
} from '../src/discovery'
import { audio, image, video } from '../src/encoders'

function buildApp() {
  const app = Fastify({ logger: false })
  registerDiscoveryRoutes(app)
  return app
}

describe('discovery routes', () => {
  let app: ReturnType<typeof buildApp>

  beforeEach(() => {
    app = buildApp()
  })
  afterEach(async () => {
    await app.close()
  })

  it('serves the service card at / with followable links (no auth required)', async () => {
    const res = await app.inject({ method: 'GET', url: '/' })
    expect(res.statusCode).toBe(200)
    const card = res.json()
    expect(card.service).toBe('media-encoding')
    expect(card.version).toBe(SERVICE_VERSION)
    // Keys, not the retired shared token: the card must never re-advertise 'service token'
    // (agents/generated clients would ask operators for a credential that no longer exists).
    expect(card.auth).toContain('api key')
    expect(card.auth).not.toContain('service token')
    expect(card.links.openapi).toMatch(/\/openapi\.json$/)
    expect(card.links.llms_txt).toMatch(/\/llms\.txt$/)
    expect(card.links.encode).toMatch(/\/v1\/encode$/)
    expect(card.links.jobs).toContain('/v1/jobs/')
    // Managed storage: the managed-upload endpoint is advertised, and the version is bumped.
    expect(card.links.uploads).toMatch(/\/v1\/uploads$/)
    expect(SERVICE_VERSION).toBe('1.3.2')
    // MCP: the MCP surface is advertised on the card — endpoint link + the three tool names.
    expect(card.links.mcp).toMatch(/\/mcp$/)
    expect(card.mcp.tools).toEqual(['create_upload', 'encode_media', 'get_encoding_job'])
    expect(card.links.catalog).toBeUndefined()
  })

  it('serves llms.txt as plaintext documenting the full async loop', async () => {
    const res = await app.inject({ method: 'GET', url: '/llms.txt' })
    expect(res.statusCode).toBe(200)
    expect(res.headers['content-type']).toContain('text/plain')
    const text = res.body
    // The agent-critical facts: signed callback, at-least-once semantics, poll backstop,
    // and a runnable quickstart.
    expect(text).toContain('X-Majr-Signature')
    expect(text).toContain('at-least-once')
    expect(text).toContain('/v1/jobs/{jobId}')
    expect(text).toContain('curl -X POST')
    // Honesty guards: the queue DOES retain job metadata for a window, dup
    // enqueues of in-flight jobs still 202, and delivery can exceed 5 POSTs across attempts.
    expect(text).toContain('~24 hours')
    expect(text).toContain('QUEUED or PROCESSING')
    expect(text).toContain('15 POSTs')
    // Keys, not the retired shared token: the served quickstart + auth
    // paragraph must describe per-product api keys, never the retired shared credential.
    expect(text).toContain('api key')
    expect(text).not.toContain('service token')
    // Base URL + retention were substituted, not left as template holes.
    expect(text).not.toContain('__BASE__')
    expect(text).not.toContain('__RETENTION__')
    // Managed storage: the managed journey, dual expiry, structured playback, and no key-request link.
    expect(text).toContain('/v1/uploads')
    expect(text).toContain('urlExpiresAt')
    expect(text).toContain('objectExpiresAt')
    expect(text).toContain('primaryPlayback')
    expect(text).not.toContain('majr.app/keys')
    // Caller rules: the four contract rules that keep agents from misusing
    // the reservation / idempotency / temporary-storage behavior hardened during review.
    expect(text).toContain('fresh UUID for every new encode')
    expect(text).toContain('temporary, not archival')
    // MCP: llms.txt advertises the MCP endpoint, the three tools, and the verified connect
    // command (the OpenAPI paths list — asserted below — stays clean of /mcp).
    expect(text).toContain('/mcp')
    expect(text).toContain('create_upload')
    expect(text).toContain('encode_media')
    expect(text).toContain('get_encoding_job')
    expect(text).toContain('claude mcp add --transport http')
  })

  it('tells agents in llms.txt that a 403 is a scope verdict, not a key verdict', async () => {
    // The served quickstart is where a cold agent learns the ladder (the repo README is not a
    // production surface): a 403 must read as "valid key, wrong service — do not rotate", with
    // the machine fields named so remediation is deterministic, matching
    // auth.insufficientScopeParts exactly. Mirrors seo's
    // test_llms_txt_tells_agents_a_403_is_scope_not_key.
    const text = (await app.inject({ method: 'GET', url: '/llms.txt' })).body
    expect(text).toContain('403')
    expect(text).toContain('insufficient_service_scope')
    expect(text).toContain('granted_scopes')
    expect(text).toContain('required_scope')
    expect(text).toContain('error="insufficient_scope", scope="media-encoding"')
  })

  it('tells agents in llms.txt that a 429 is a quota verdict, not a key verdict', async () => {
    // The free-tier meter's 429 reads the same way the 403 does: the key is
    // valid, wait until resets_at, never rotate — with the machine fields named, matching
    // auth.quotaParts exactly.
    const text = (await app.inject({ method: 'GET', url: '/llms.txt' })).body
    expect(text).toContain('429')
    expect(text).toContain('free_tier_quota')
    expect(text).toContain('account_quota')
    expect(text).toContain('global_quota')
    expect(text).toContain('resets_at')
    expect(text).toContain('do not rotate')
  })

  it('serves an OpenAPI 3.1 spec whose paths and request schema match the contract', async () => {
    const res = await app.inject({ method: 'GET', url: '/openapi.json' })
    expect(res.statusCode).toBe(200)
    const spec = res.json()
    expect(spec.openapi).toBe('3.1.0')
    // One version on every discovery surface: the card, the MCP server info, and this document
    // all read src/version.ts.
    expect(spec.info.version).toBe(SERVICE_VERSION)
    // Pinned path list: if server.ts grows or renames a route, update openapi.ts AND this.
    expect(Object.keys(spec.paths).sort()).toEqual([
      '/healthz',
      '/v1/encode',
      '/v1/jobs/{jobId}',
      '/v1/uploads',
    ])
    expect(spec.components.securitySchemes.bearerAuth.scheme).toBe('bearer')
    // Honest transcription of contract.ts: strict object, same required set, same jobId rule.
    const req = spec.components.schemas.EncodeRequest
    expect(req.additionalProperties).toBe(false)
    // Managed storage: caller/destination/callback are optional now — only these three are required.
    expect(req.required.sort()).toEqual(['contentType', 'jobId', 'source'].sort())
    expect(req.properties.jobId.pattern).toBe('^[A-Za-z0-9_-]{1,255}$')
    // caller is deliberately uncapped (the identity store accepts any non-empty product
    // name and is the real gate) — a reintroduced maxLength would strand long-named products.
    expect(req.properties.caller.minLength).toBe(1)
    expect(req.properties.caller.maxLength).toBeUndefined()
    // The advertised content types are GENERATED from the encoder registry — this pins the
    // derivation so a hand-listed drift (the h264/h265 bug) can't reappear.
    expect(req.properties.contentType.enum.sort()).toEqual(
      [...video.supportedMimeTypes, ...audio.supportedMimeTypes, ...image.supportedMimeTypes].sort()
    )
    // Enforced request rules are machine-checkable, not prose-only.
    expect(req.properties.callback.properties.url.pattern).toBe('^https?://')
    const prefix = spec.components.schemas.Destination.properties.prefix
    expect(prefix.pattern).toBe('^[^/]')
    expect(prefix.not.pattern).toBe('(^|/)\\.\\.(/|$)')
    // The async half is documented too — the callback rides as an OpenAPI 3.1 webhook.
    expect(spec.webhooks.encodingComplete.post.requestBody.content['application/json']).toBeDefined()
    expect(spec.components.schemas.CallbackPayload.required).toContain('status')
    // The auth ladder's retryable rung is first-class contract: both authed endpoints
    // can answer 503 + Retry-After while the key store is unreadable — never a key verdict.
    for (const responses of [
      spec.paths['/v1/encode'].post.responses,
      spec.paths['/v1/jobs/{jobId}'].get.responses,
    ]) {
      expect(responses['503'].headers['Retry-After']).toBeDefined()
      expect(responses['503'].description).toContain('do not rotate keys')
      // So is the free-tier meter's 429: reason + resets_at in the body,
      // Retry-After counting down to the reset, and again never a key verdict.
      expect(responses['429'].headers['Retry-After']).toBeDefined()
      expect(responses['429'].description).toContain('free_tier_quota')
      expect(responses['429'].description).toContain('do not rotate keys')
      // Typed, not prose-only: generated clients can read code / reason / resets_at.
      expect(responses['429'].content['application/problem+json'].schema.$ref).toBe(
        '#/components/schemas/QuotaProblem'
      )
    }
    expect(spec.components.schemas.QuotaProblem.required).toEqual(['code', 'reason', 'resets_at'])
    expect(spec.paths['/v1/uploads'].post.responses['429']).toBeDefined()
    // Managed-storage surfaces on the spec: the uploads path + its schemas, and the structured
    // managed-output fields on the jobs response.
    expect(spec.paths['/v1/uploads'].post.responses['201']).toBeDefined()
    expect(spec.components.schemas.UploadRequest).toBeDefined()
    expect(spec.components.schemas.UploadContract).toBeDefined()
    expect(spec.components.schemas.PrimaryPlayback.properties.kind.enum).toEqual([
      'hls',
      'audio',
      'image',
    ])
    expect(spec.components.schemas.ManagedOutput.required).toEqual(
      expect.arrayContaining(['url', 'urlExpiresAt', 'objectExpiresAt'])
    )
    const jobState = spec.components.schemas.JobState.properties
    expect(jobState.primaryPlayback).toBeDefined()
    expect(jobState.outputs).toBeDefined()
    expect(jobState.storage).toBeDefined()
    // llms.txt carries the same fact for agents reading prose instead of the spec.
    const llms = await app.inject({ method: 'GET', url: '/llms.txt' })
    expect(llms.body).toContain('Retry-After')
  })

  it('reflects MEDIA_ENCODING_PUBLIC_BASE_URL in self-links without re-import', () => {
    // buildServiceCard/renderLlmsTxt read config at call time; config reads env at import.
    // Assert the default base is applied consistently across both surfaces.
    const card = buildServiceCard() as { links: Record<string, string> }
    const base = card.links.openapi.replace(/\/openapi\.json$/, '')
    expect(card.links.encode.startsWith(base)).toBe(true)
    expect(renderLlmsTxt()).toContain(`${base}/v1/encode`)
  })

  it('drops the default localhost self-origin when a public base is set', async () => {
    // config reads env at import, so re-import under the configured origin (canonicalization
    // is env + DNS, not code). The service's OWN self-links must then use that origin.
    vi.resetModules()
    vi.stubEnv('MEDIA_ENCODING_PUBLIC_BASE_URL', 'https://encoder.example.com')
    try {
      const disc = await import('../src/discovery')
      const llms = disc.renderLlmsTxt()
      const card = disc.buildServiceCard() as { links: Record<string, string> }
      expect(llms).not.toContain('localhost:8080')
      expect(JSON.stringify(card.links)).not.toContain('localhost:8080')
      expect(card.links.uploads).toBe('https://encoder.example.com/v1/uploads')
    } finally {
      vi.unstubAllEnvs()
      vi.resetModules()
    }
  })
})
