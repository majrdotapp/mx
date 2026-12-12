/**
 * Application layer (managed storage). The queue, BullMQ Job lookup, the durable
 * snapshot, the atomic reservation, and the S3 storage layer are mocked, so this exercises the real
 * normalization / capability-gating / reservation-outcome handling / snapshot-authority polling logic
 * with no infrastructure.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

const enqueueEncode = vi.hoisted(() => vi.fn(async () => ({ id: 'job' })))
const jobFromId = vi.hoisted(() => vi.fn())
const listManagedObjects = vi.hoisted(() => vi.fn())
const presignManagedGet = vi.hoisted(() => vi.fn(async (_b: string, key: string, ttl: number) => `https://signed/${key}?ttl=${ttl}`))
const getManagedObjectText = vi.hoisted(() => vi.fn(async () => '#EXTM3U\n'))
const isNotFoundError = vi.hoisted(() => (e: { name?: string } | undefined) => e?.name === 'NoSuchKey')
const presignPut = vi.hoisted(() => vi.fn(async () => ({ url: 'https://signed/put', headers: {} })))
const probeScratchStorage = vi.hoisted(() => vi.fn(async () => ({ ok: true }) as { ok: true } | { ok: false; reason: string }))
const headScratchSource = vi.hoisted(() => vi.fn(async () => 'readable' as 'readable' | 'not_found' | 'denied'))
const readManagedSnapshot = vi.hoisted(() => vi.fn(async () => null as unknown))
const acquireReservation = vi.hoisted(() => vi.fn(async () => 'acquired' as 'acquired' | 'match' | 'conflict'))
const releaseReservation = vi.hoisted(() => vi.fn(async () => {}))
const readReservationToken = vi.hoisted(() => vi.fn(async () => null as string | null))
const reservationRunToken = vi.hoisted(() => vi.fn(() => 'run-token'))
const reservationTtlSeconds = vi.hoisted(() => vi.fn(() => 1000))
// The SSRF egress guard is mocked so these tests stay hermetic (no real DNS on callback URLs);
// egressGuard.test.ts covers the guard's real resolution/classification logic.
const resolveCallbackTarget = vi.hoisted(() =>
  vi.fn(async () => ({ ok: true, host: 'cb.example', addresses: [{ address: '93.184.216.34', family: 4 }] }) as
    | { ok: true; host: string; addresses: { address: string; family: number }[] }
    | { ok: false; reason: string; definitive: boolean })
)

vi.mock('../src/queue', () => ({ encodeQueue: { name: 'encode' }, enqueueEncode }))
vi.mock('bullmq', () => ({ Job: { fromId: jobFromId }, Queue: class {}, Worker: class {} }))
vi.mock('../src/storage', () => ({ listManagedObjects, presignManagedGet, getManagedObjectText, isNotFoundError, presignPut, probeScratchStorage, headScratchSource }))
vi.mock('../src/snapshot', () => ({ readManagedSnapshot }))
vi.mock('../src/reservation', () => ({ acquireReservation, releaseReservation, readReservationToken, reservationRunToken, reservationTtlSeconds }))
vi.mock('../src/egressGuard', () => ({ resolveCallbackTarget }))

type Ops = typeof import('../src/operations')

async function loadOps(env: Record<string, string> = {}): Promise<Ops> {
  vi.resetModules()
  vi.stubEnv('SCRATCH_BUCKET', 'scratch')
  vi.stubEnv('ALLOWED_SOURCE_BUCKETS', 'uploads,scratch')
  vi.stubEnv('ALLOWED_DESTINATION_BUCKETS', 'public,scratch')
  vi.stubEnv('MEDIA_ENCODING_CALLBACK_SECRET', 'e2e-callback-secret')
  for (const [k, v] of Object.entries(env)) vi.stubEnv(k, v)
  return import('../src/operations')
}

const acme = { identity: { account: 'acme', product: 'acme' } }
const encodeReq = (over: Record<string, unknown> = {}) => ({ jobId: 'job1', contentType: 'image/jpeg', source: { bucket: 'uploads', key: 'k.jpg' }, ...over })
const IMG = `outputs/acme/acme/job1/image.webp`
const futureIso = (ms = 3 * 24 * 60 * 60 * 1000) => new Date(Date.now() + ms).toISOString()

function managedSnap(over: Record<string, unknown> = {}) {
  return {
    v: 1, jobId: 'job1', account: 'acme', product: 'acme', status: 'SUCCEEDED',
    manifest: { type: 'image', primary: { path: IMG } },
    destination: { bucket: 'scratch', prefix: 'outputs/acme/acme/job1' },
    managedExpiresAt: futureIso(), ...over,
  }
}
const imageInventory = () => listManagedObjects.mockResolvedValue({ objects: [{ key: IMG, bytes: 400, lastModified: new Date(0) }], truncated: false })

beforeEach(() => {
  enqueueEncode.mockClear()
  presignPut.mockClear()
  presignManagedGet.mockClear()
  getManagedObjectText.mockReset().mockResolvedValue('#EXTM3U\n')
  listManagedObjects.mockReset()
  probeScratchStorage.mockReset().mockResolvedValue({ ok: true })
  headScratchSource.mockReset().mockResolvedValue('readable')
  readManagedSnapshot.mockReset().mockResolvedValue(null)
  acquireReservation.mockReset().mockResolvedValue('acquired')
  releaseReservation.mockReset().mockResolvedValue(undefined)
  readReservationToken.mockReset().mockResolvedValue(null)
  jobFromId.mockReset().mockResolvedValue(null)
  resolveCallbackTarget
    .mockReset()
    .mockResolvedValue({ ok: true, host: 'cb.example', addresses: [{ address: '93.184.216.34', family: 4 }] })
})
afterEach(() => vi.unstubAllEnvs())

describe('enqueueEncoding — normalization', () => {
  it('defaults caller to the credential product when omitted', async () => {
    const ops = await loadOps()
    expect((await ops.enqueueEncoding(acme, encodeReq())).ok).toBe(true)
    expect(enqueueEncode.mock.calls[0][0].caller).toBe('acme')
  })

  it('rejects a key-authed caller claiming another product (400 caller_mismatch)', async () => {
    const ops = await loadOps()
    expect(await ops.enqueueEncoding(acme, encodeReq({ caller: 'x' }))).toMatchObject({ ok: false, error: 'caller_mismatch' })
    expect(enqueueEncode).not.toHaveBeenCalled()
  })

  it('defaults an omitted destination to managed scratch + stamps managedDestination', async () => {
    const ops = await loadOps()
    await ops.enqueueEncoding(acme, encodeReq())
    const [normalized, , opts] = enqueueEncode.mock.calls[0]
    expect(normalized.destination).toEqual({ bucket: 'scratch', prefix: 'outputs/acme/acme/job1' })
    expect(opts.managedDestination).toBe(true)
  })

  it('rejects an omitted destination when managed scratch is unavailable (503)', async () => {
    const ops = await loadOps({ SCRATCH_BUCKET: '' })
    expect(await ops.enqueueEncoding(acme, encodeReq())).toMatchObject({ ok: false, error: 'managed_storage_unavailable' })
    expect(enqueueEncode).not.toHaveBeenCalled()
  })

  it('production shape (explicit non-scratch destination) is NOT managed — no probe, no reservation-conflict', async () => {
    const ops = await loadOps()
    const res = await ops.enqueueEncoding(acme, encodeReq({ destination: { bucket: 'public', prefix: 'p' }, callback: { url: 'https://x/y' } }))
    expect(res.ok).toBe(true)
    expect(enqueueEncode.mock.calls[0][2].managedDestination).toBe(false)
    expect(probeScratchStorage).not.toHaveBeenCalled()
  })
})

describe('enqueueEncoding — capability-specific readiness', () => {
  const hybrid = (over: Record<string, unknown> = {}) =>
    encodeReq({ source: { bucket: 'scratch', key: 'uploads/acme/acme/u' }, destination: { bucket: 'public', prefix: 'p' }, ...over })

  it('managed destination probes the FULL capability set (sentinel round-trip)', async () => {
    const ops = await loadOps()
    await ops.enqueueEncoding(acme, encodeReq())
    expect(probeScratchStorage.mock.calls[0][1]).toEqual(['PUT', 'GET', 'LIST', 'DELETE'])
    expect(headScratchSource).not.toHaveBeenCalled()
  })

  it('hybrid scratch-source + retainSource=true: HEADs the real source (GET), no LIST/DELETE probe', async () => {
    const ops = await loadOps()
    await ops.enqueueEncoding(acme, hybrid())
    expect(headScratchSource).toHaveBeenCalledWith('scratch', 'uploads/acme/acme/u')
    expect(probeScratchStorage).not.toHaveBeenCalled() // no ListBucket / sentinel required
  })

  it('hybrid scratch-source + retainSource=false: HEADs the source AND probes DELETE only', async () => {
    const ops = await loadOps()
    await ops.enqueueEncoding(acme, hybrid({ privacy: { retainSource: false } }))
    expect(headScratchSource).toHaveBeenCalledWith('scratch', 'uploads/acme/acme/u')
    expect(probeScratchStorage.mock.calls[0][1]).toEqual(['DELETE'])
  })

  it('a DENIED source read on the hybrid → 503 managed_storage_unavailable, no enqueue', async () => {
    const ops = await loadOps()
    headScratchSource.mockResolvedValue('denied')
    const res = await ops.enqueueEncoding(acme, hybrid())
    expect(res).toMatchObject({ ok: false, error: 'managed_storage_unavailable' })
    expect(enqueueEncode).not.toHaveBeenCalled()
  })

  it('a MISSING hybrid source → 404 source_not_found (caller-actionable), no enqueue', async () => {
    const ops = await loadOps()
    headScratchSource.mockResolvedValue('not_found')
    const res = await ops.enqueueEncoding(acme, hybrid())
    expect(res).toMatchObject({ ok: false, error: 'source_not_found' })
    expect(enqueueEncode).not.toHaveBeenCalled()
  })

  it('non-scratch source + non-scratch destination does NOT probe or HEAD', async () => {
    const ops = await loadOps()
    await ops.enqueueEncoding(acme, encodeReq({ destination: { bucket: 'public', prefix: 'p' }, callback: { url: 'https://x/y' } }))
    expect(probeScratchStorage).not.toHaveBeenCalled()
    expect(headScratchSource).not.toHaveBeenCalled()
  })
})

describe('enqueueEncoding — atomic reservation', () => {
  it('a fresh acquire enqueues under the run token', async () => {
    const ops = await loadOps()
    acquireReservation.mockResolvedValue('acquired')
    expect((await ops.enqueueEncoding(acme, encodeReq())).ok).toBe(true)
    expect(acquireReservation).toHaveBeenCalled()
    expect(enqueueEncode.mock.calls[0][2].runToken).toBe('run-token')
  })

  it('a conflict → 409 managed_job_id_in_use, NO enqueue, NO snapshot mutation', async () => {
    const ops = await loadOps()
    acquireReservation.mockResolvedValue('conflict')
    expect(await ops.enqueueEncoding(acme, encodeReq())).toMatchObject({ ok: false, error: 'managed_job_id_in_use' })
    expect(enqueueEncode).not.toHaveBeenCalled()
  })

  it('a match with a live BullMQ job is idempotent — reports its status, does NOT re-enqueue', async () => {
    const ops = await loadOps()
    acquireReservation.mockResolvedValue('match')
    jobFromId.mockResolvedValue({ getState: async () => 'completed', data: { attribution: acme.identity } })
    const res = await ops.enqueueEncoding(acme, encodeReq())
    expect(res).toMatchObject({ ok: true, status: 'SUCCEEDED' })
    expect(enqueueEncode).not.toHaveBeenCalled()
  })

  it('a match with the BullMQ job gone but a snapshot alive reports the snapshot status, no re-encode', async () => {
    const ops = await loadOps()
    acquireReservation.mockResolvedValue('match')
    jobFromId.mockResolvedValue(null)
    readManagedSnapshot.mockResolvedValue(managedSnap({ status: 'SUCCEEDED' }))
    const res = await ops.enqueueEncoding(acme, encodeReq())
    expect(res).toMatchObject({ ok: true, status: 'SUCCEEDED' })
    expect(enqueueEncode).not.toHaveBeenCalled()
  })

  it('a match whose job AND snapshot are both gone re-enqueues safely', async () => {
    const ops = await loadOps()
    acquireReservation.mockResolvedValue('match')
    jobFromId.mockResolvedValue(null)
    readManagedSnapshot.mockResolvedValue(null)
    expect((await ops.enqueueEncoding(acme, encodeReq())).ok).toBe(true)
    expect(enqueueEncode).toHaveBeenCalled()
  })

  it('releases a FRESH reservation if enqueue fails and NO job was accepted', async () => {
    const ops = await loadOps()
    acquireReservation.mockResolvedValue('acquired')
    enqueueEncode.mockRejectedValueOnce(new Error('redis down'))
    jobFromId.mockResolvedValue(null) // re-read finds no accepted job → safe to release
    await expect(ops.enqueueEncoding(acme, encodeReq())).rejects.toThrow(/redis down/)
    expect(releaseReservation).toHaveBeenCalledWith(acme.identity, 'job1', 'run-token')
  })

  it('KEEPS the reservation when a racing identical POST already accepted the job', async () => {
    const ops = await loadOps()
    acquireReservation.mockResolvedValue('acquired')
    // The add throws for THIS request, but the re-read finds a job carrying OUR run token — a racing
    // duplicate (which saw `match`) accepted it. Deleting the shared reservation would strand it.
    enqueueEncode.mockRejectedValueOnce(new Error('timeout after accept'))
    jobFromId.mockResolvedValue({ data: { runToken: 'run-token' } })
    await expect(ops.enqueueEncoding(acme, encodeReq())).rejects.toThrow(/timeout after accept/)
    expect(releaseReservation).not.toHaveBeenCalled()
  })

  it('never deletes a DIFFERENT run-token job on release', async () => {
    const ops = await loadOps()
    acquireReservation.mockResolvedValue('acquired')
    enqueueEncode.mockRejectedValueOnce(new Error('boom'))
    jobFromId.mockResolvedValue({ data: { runToken: 'SOMEONE-ELSE' } })
    await expect(ops.enqueueEncoding(acme, encodeReq())).rejects.toThrow(/boom/)
    expect(releaseReservation).not.toHaveBeenCalled()
  })
})

describe('getEncodingJob — polling source-of-truth', () => {
  it('not_found when neither a job nor a snapshot exists', async () => {
    const ops = await loadOps()
    expect(await ops.getEncodingJob(acme, 'job1')).toEqual({ ok: false, error: 'not_found' })
  })

  it('reports an ACTIVE job from BullMQ, not the snapshot', async () => {
    const ops = await loadOps()
    jobFromId.mockResolvedValue({ getState: async () => 'active', data: { attribution: acme.identity } })
    expect(await ops.getEncodingJob(acme, 'job1')).toMatchObject({ ok: true, body: { status: 'PROCESSING' } })
    expect(readManagedSnapshot).not.toHaveBeenCalled()
  })

  it('enriches a SUCCEEDED managed job from the snapshot', async () => {
    const ops = await loadOps()
    readManagedSnapshot.mockResolvedValue(managedSnap())
    imageInventory()
    const body = (await ops.getEncodingJob(acme, 'job1') as { ok: true; body: Record<string, unknown> }).body
    expect(body.status).toBe('SUCCEEDED')
    expect(body.primaryPlayback).toEqual({ kind: 'image', path: IMG })
  })

  it('serves the snapshot even after the BullMQ job is evicted (durable poll)', async () => {
    const ops = await loadOps()
    readManagedSnapshot.mockResolvedValue(managedSnap())
    imageInventory()
    expect(await ops.getEncodingJob(acme, 'job1')).toMatchObject({ ok: true, body: { status: 'SUCCEEDED' } })
  })

  it('managed SUCCEEDED job present but NO snapshot ⇒ outputs_expired', async () => {
    const ops = await loadOps()
    jobFromId.mockResolvedValue({ getState: async () => 'completed', data: { attribution: acme.identity, managedDestination: true, manifest: { type: 'image', primary: { path: 'x' } } } })
    expect(await ops.getEncodingJob(acme, 'job1')).toEqual({ ok: false, error: 'outputs_expired' })
  })

  it('does NOT enrich a non-managed SUCCEEDED job', async () => {
    const ops = await loadOps()
    jobFromId.mockResolvedValue({ getState: async () => 'completed', data: { attribution: acme.identity, destination: { bucket: 'public', prefix: 'p' }, manifest: { type: 'image', primary: { path: 'p/i.webp' } } } })
    const body = (await ops.getEncodingJob(acme, 'job1') as { ok: true; body: Record<string, unknown> }).body
    expect(body).toEqual({ jobId: 'job1', status: 'SUCCEEDED', manifest: { type: 'image', primary: { path: 'p/i.webp' } } })
  })
})

describe('getEncodingJob — run-token guard + FAILED first', () => {
  it('serves a SUCCEEDED snapshot when its runToken matches the live reservation', async () => {
    const ops = await loadOps()
    readManagedSnapshot.mockResolvedValue(managedSnap({ runToken: 'tok-A' }))
    readReservationToken.mockResolvedValue('tok-A')
    imageInventory()
    expect(await ops.getEncodingJob(acme, 'job1')).toMatchObject({ ok: true, body: { status: 'SUCCEEDED' } })
  })

  it('refuses to serve a snapshot whose runToken mismatches the live reservation (not_found)', async () => {
    const ops = await loadOps()
    readManagedSnapshot.mockResolvedValue(managedSnap({ runToken: 'tok-OLD' }))
    readReservationToken.mockResolvedValue('tok-NEW')
    expect(await ops.getEncodingJob(acme, 'job1')).toEqual({ ok: false, error: 'not_found' })
    expect(listManagedObjects).not.toHaveBeenCalled()
  })

  it('a FAILED snapshot reports FAILED even AFTER managedExpiresAt (no FAILED→410)', async () => {
    const ops = await loadOps()
    readManagedSnapshot.mockResolvedValue(managedSnap({ status: 'FAILED', manifest: null, error: 'encode failed', managedExpiresAt: new Date(Date.now() - 1000).toISOString() }))
    expect(await ops.getEncodingJob(acme, 'job1')).toEqual({ ok: true, body: { jobId: 'job1', status: 'FAILED', error: 'encode failed' } })
    expect(listManagedObjects).not.toHaveBeenCalled()
  })
})

describe('getEncodingJob — signing-time expiry + incomplete', () => {
  it('clearly past managedExpiresAt → outputs_expired, no listing', async () => {
    const ops = await loadOps()
    readManagedSnapshot.mockResolvedValue(managedSnap({ managedExpiresAt: new Date(Date.now() - 1000).toISOString() }))
    imageInventory()
    expect(await ops.getEncodingJob(acme, 'job1')).toEqual({ ok: false, error: 'outputs_expired' })
    expect(listManagedObjects).not.toHaveBeenCalled()
  })

  it('too little lifetime left at signing time → outputs_expired (via the enrichment)', async () => {
    const ops = await loadOps()
    readManagedSnapshot.mockResolvedValue(managedSnap({ managedExpiresAt: new Date(Date.now() + 3000).toISOString() })) // ~3s < 5s signer min
    imageInventory()
    expect(await ops.getEncodingJob(acme, 'job1')).toEqual({ ok: false, error: 'outputs_expired' })
    expect(presignManagedGet).not.toHaveBeenCalled()
  })

  it('missing required artifact → outputs_incomplete, no presign', async () => {
    const ops = await loadOps()
    readManagedSnapshot.mockResolvedValue(managedSnap())
    listManagedObjects.mockResolvedValue({ objects: [{ key: `outputs/acme/acme/job1/thumb.webp`, bytes: 40, lastModified: new Date(0) }], truncated: false })
    expect(await ops.getEncodingJob(acme, 'job1')).toEqual({ ok: false, error: 'outputs_incomplete' })
    expect(presignManagedGet).not.toHaveBeenCalled()
  })

  it('truncated inventory → outputs_truncated', async () => {
    const ops = await loadOps()
    readManagedSnapshot.mockResolvedValue(managedSnap())
    listManagedObjects.mockResolvedValue({ objects: [{ key: IMG, bytes: 1, lastModified: new Date(0) }], truncated: true })
    expect(await ops.getEncodingJob(acme, 'job1')).toEqual({ ok: false, error: 'outputs_truncated' })
  })
})

describe('createManagedUpload', () => {
  it('scratch unset => managed_storage_unavailable, nothing minted, no probe', async () => {
    const ops = await loadOps({ SCRATCH_BUCKET: '' })
    expect(await ops.createManagedUpload(acme, {})).toEqual({ ok: false, error: 'managed_storage_unavailable', reason: 'scratch_bucket_unset' })
    expect(presignPut).not.toHaveBeenCalled()
    expect(probeScratchStorage).not.toHaveBeenCalled()
  })

  it('mints a contract when configured and the FULL-capability probe passes', async () => {
    const ops = await loadOps()
    expect((await ops.createManagedUpload(acme, { contentType: 'image/jpeg' })).ok).toBe(true)
    expect(probeScratchStorage.mock.calls[0][1]).toEqual(['PUT', 'GET', 'LIST', 'DELETE'])
    expect(presignPut).toHaveBeenCalled()
  })

  it('active probe failure => managed_storage_unavailable (probe_*), NO url minted', async () => {
    const ops = await loadOps()
    probeScratchStorage.mockResolvedValue({ ok: false, reason: 'list_failed' })
    expect(await ops.createManagedUpload(acme, {})).toMatchObject({ ok: false, error: 'managed_storage_unavailable', reason: 'probe_list_failed' })
    expect(presignPut).not.toHaveBeenCalled()
  })

  it('presigner failure maps to a deliberate 503, not a 500', async () => {
    const ops = await loadOps()
    presignPut.mockRejectedValueOnce(new Error('presigner boom'))
    expect(await ops.createManagedUpload(acme, {})).toMatchObject({ ok: false, error: 'managed_storage_unavailable', reason: 'presign_failed' })
  })
})

describe('callback delivery requires a signing secret', () => {
  it('callback-bearing enqueue WITHOUT a secret => 503, no job', async () => {
    const ops = await loadOps({ MEDIA_ENCODING_CALLBACK_SECRET: '' })
    const res = await ops.enqueueEncoding(acme, encodeReq({ destination: { bucket: 'public', prefix: 'p' }, callback: { url: 'https://x/y' } }))
    expect(res).toMatchObject({ ok: false, error: 'callback_delivery_unavailable' })
    expect(enqueueEncode).not.toHaveBeenCalled()
  })

  it('a polling-only enqueue succeeds WITHOUT a secret', async () => {
    const ops = await loadOps({ MEDIA_ENCODING_CALLBACK_SECRET: '' })
    expect((await ops.enqueueEncoding(acme, encodeReq())).ok).toBe(true)
    expect(enqueueEncode).toHaveBeenCalled()
  })
})

describe('callback URL SSRF guard (enqueue-time, defense in depth)', () => {
  const withCb = (url: string) => encodeReq({ destination: { bucket: 'public', prefix: 'p' }, callback: { url } })

  it('rejects a callback URL that resolves to a non-public address (400 callback_url_not_allowed), no job', async () => {
    const ops = await loadOps()
    resolveCallbackTarget.mockResolvedValue({ ok: false, reason: 'blocked address 10.0.0.5', definitive: true })
    const res = await ops.enqueueEncoding(acme, withCb('https://internal.example/cb'))
    expect(res).toMatchObject({ ok: false, error: 'callback_url_not_allowed' })
    expect(enqueueEncode).not.toHaveBeenCalled()
    expect(acquireReservation).not.toHaveBeenCalled() // rejected before reserving the jobId
  })

  it('a public callback URL is admitted and enqueued', async () => {
    const ops = await loadOps()
    // default mock resolves to a public address
    expect((await ops.enqueueEncoding(acme, withCb('https://caller.example/cb'))).ok).toBe(true)
    expect(enqueueEncode).toHaveBeenCalled()
  })

  it('a transient DNS failure is non-definitive → enqueue proceeds (the worker re-guards at delivery)', async () => {
    const ops = await loadOps()
    resolveCallbackTarget.mockResolvedValue({ ok: false, reason: 'dns failure: ETIMEOUT', definitive: false })
    expect((await ops.enqueueEncoding(acme, withCb('https://caller.example/cb'))).ok).toBe(true)
    expect(enqueueEncode).toHaveBeenCalled()
  })

  it('a polling-only enqueue (no callback) never invokes the egress guard', async () => {
    const ops = await loadOps()
    await ops.enqueueEncoding(acme, encodeReq())
    expect(resolveCallbackTarget).not.toHaveBeenCalled()
  })
})

describe('enqueueEncoding — per-identity bucket grants (cross-tenant isolation)', () => {
  // acme's identity is { account: 'acme', product: 'acme' }. A grant naming a DIFFERENT account
  // must not let acme reach that account's buckets; a grant for acme must let acme through.
  const grantsFor = (grants: unknown) => ({ BUCKET_GRANTS: JSON.stringify(grants) })
  const prod = (over: Record<string, unknown> = {}) =>
    encodeReq({ destination: { bucket: 'public', prefix: 'p' }, callback: { url: 'https://x/y' }, ...over })

  it('grants unset => enforcement OFF: a non-scratch encode still works (no behavior change)', async () => {
    const ops = await loadOps()
    expect((await ops.enqueueEncoding(acme, prod())).ok).toBe(true)
  })

  it('BUCKET_GRANTS "[]" (explicit deny-all) is ON, not off — denies a non-scratch encode', async () => {
    const ops = await loadOps({ BUCKET_GRANTS: '[]' })
    expect(await ops.enqueueEncoding(acme, prod())).toMatchObject({ ok: false, error: 'bucket_grant_denied' })
    expect(enqueueEncode).not.toHaveBeenCalled()
  })

  it('same-tenant success: acme reads its granted source and writes its granted destination', async () => {
    const ops = await loadOps(
      grantsFor([{ account: 'acme', source: [{ bucket: 'uploads' }], destination: [{ bucket: 'public' }] }])
    )
    expect((await ops.enqueueEncoding(acme, prod())).ok).toBe(true)
  })

  it('cross-tenant READ denied: acme cannot use a source bucket granted only to another account', async () => {
    const ops = await loadOps(grantsFor([{ account: 'victim', source: [{ bucket: 'uploads' }] }]))
    // Omitted destination => managed scratch (grant-exempt); the non-scratch SOURCE is what is denied.
    expect(await ops.enqueueEncoding(acme, encodeReq())).toMatchObject({ ok: false, error: 'bucket_grant_denied' })
    expect(enqueueEncode).not.toHaveBeenCalled()
  })

  it('cross-tenant WRITE denied, validated independently: source granted but destination is not', async () => {
    const ops = await loadOps(grantsFor([{ account: 'acme', source: [{ bucket: 'uploads' }] }]))
    expect(await ops.enqueueEncoding(acme, prod())).toMatchObject({ ok: false, error: 'bucket_grant_denied' })
    expect(enqueueEncode).not.toHaveBeenCalled()
  })

  it('prefix scoping: a source key outside the granted prefix is denied', async () => {
    const ops = await loadOps(grantsFor([{ account: 'acme', source: [{ bucket: 'uploads', prefix: 'acme' }] }]))
    expect(await ops.enqueueEncoding(acme, encodeReq({ source: { bucket: 'uploads', key: 'victim/secret.jpg' } })))
      .toMatchObject({ ok: false, error: 'bucket_grant_denied' })
  })

  it('prefix scoping: a source key inside the granted prefix is allowed', async () => {
    const ops = await loadOps(grantsFor([{ account: 'acme', source: [{ bucket: 'uploads', prefix: 'acme' }] }]))
    expect((await ops.enqueueEncoding(acme, encodeReq({ source: { bucket: 'uploads', key: 'acme/ok.jpg' } }))).ok).toBe(true)
  })

  it('denies an opaque ".."-containing key that does not LITERALLY start with the granted prefix', async () => {
    // S3 keys are opaque: "other/../acme/secret.jpg" is a distinct object, never resolved to
    // "acme/secret.jpg", so an "acme" grant must not cover it (the P1 the matcher fixes).
    const ops = await loadOps(grantsFor([{ account: 'acme', source: [{ bucket: 'uploads', prefix: 'acme' }] }]))
    expect(await ops.enqueueEncoding(acme, encodeReq({ source: { bucket: 'uploads', key: 'other/../acme/secret.jpg' } })))
      .toMatchObject({ ok: false, error: 'bucket_grant_denied' })
  })

  it('scratch is UNAFFECTED by grants: a fully-managed flow succeeds even when acme has no grant', async () => {
    const ops = await loadOps(grantsFor([{ account: 'victim', source: [{ bucket: 'uploads' }] }]))
    const managed = encodeReq({ source: { bucket: 'scratch', key: 'uploads/acme/acme/up1' } })
    expect((await ops.enqueueEncoding(acme, managed)).ok).toBe(true)
  })
})
