/**
 * Storage routing guard: reads/deletes must hit the SOURCE client and writes the DESTINATION
 * client. This is the anti-leak test for the two-backend split — a regression that sent a
 * write to the source backend (or read from the destination) would silently break the MX server, whose
 * source (MinIO) and destination (AWS S3) are different stores with different credentials.
 *
 * The AWS SDK is mocked so we can tag every call by the client's endpoint without a live S3.
 */

import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import { Readable } from 'node:stream'

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'

// Hoisted so the (hoisted) vi.mock factories below can close over them.
const { sendRecords, listCalls, uploadClients, getConfig, signedUrls, listConfig, objectStore, failOn } =
  vi.hoisted(() => ({
    sendRecords: [] as { endpoint: string; command: string }[],
    // ListObjectsV2 inputs, captured separately so sendRecords stays a 2-field exact-match shape.
    listCalls: [] as { prefix?: string; maxKeys?: number }[],
    uploadClients: [] as string[],
    // Tunable GetObject response so download-cap tests can vary the body size independently
    // of the reported ContentLength (to exercise both the precheck and the streaming counter).
    getConfig: { bytes: 2, contentLength: 2 as number | undefined },
    // Every getSignedUrl call, tagged by the signing client's endpoint (routing) + object key.
    signedUrls: [] as { endpoint: string; command: string; key: string }[],
    // Tunable ListObjectsV2 response for list/presign tests.
    listConfig: {
      contents: [] as { Key: string; Size: number; LastModified: Date }[],
      isTruncated: false,
    },
    // In-memory object store for the capability-probe tests: a PutObject records the body, a
    // GetObject echoes it, a DeleteObject removes it, and List includes matching keys — so the
    // sentinel round-trip (PUT→LIST→GET→DELETE) is exercised end to end without a live S3. Empty
    // for every other test (they never PutObject via .send), so their behavior is unchanged.
    objectStore: new Map<string, Buffer>(),
    // Command types the mock should reject, to simulate a missing IAM permission (e.g. {'Get'}).
    failOn: new Set<string>(),
  }))

const storeKey = (bucket: string, key: string) => `${bucket} ${key}`

vi.mock('@aws-sdk/client-s3', () => {
  class S3Client {
    endpoint: string
    constructor(opts: { endpoint?: string }) {
      this.endpoint = opts.endpoint ?? ''
    }
    async send(command: { __type: string; input: Record<string, unknown> }) {
      sendRecords.push({ endpoint: this.endpoint, command: command.__type })
      // Simulate a missing IAM permission for this command type (recorded above, so a caller can
      // still assert that cleanup was ATTEMPTED even when a capability is denied).
      if (failOn.has(command.__type)) throw new Error(`mock ${command.__type} denied`)
      const bucket = command.input.Bucket as string
      const key = command.input.Key as string | undefined
      if (command.__type === 'Put') {
        if (key !== undefined) objectStore.set(storeKey(bucket, key), command.input.Body as Buffer)
        return {}
      }
      if (command.__type === 'Delete') {
        if (key !== undefined) objectStore.delete(storeKey(bucket, key))
        return {}
      }
      if (command.__type === 'Get') {
        const stored = key !== undefined ? objectStore.get(storeKey(bucket, key)) : undefined
        if (stored) return { Body: Readable.from([stored]), ContentLength: stored.length }
        return {
          Body: Readable.from([Buffer.alloc(getConfig.bytes)]),
          ContentLength: getConfig.contentLength,
        }
      }
      if (command.__type === 'Head') {
        // A stored key exists → readable; otherwise a not-found (a 404-shaped error). A denied HEAD is
        // simulated via failOn (handled above), which throws a generic error → isNotFoundError false.
        const stored = key !== undefined ? objectStore.get(storeKey(bucket, key)) : undefined
        if (stored) return { ContentLength: stored.length }
        throw Object.assign(new Error('not found'), { name: 'NotFound', $metadata: { httpStatusCode: 404 } })
      }
      if (command.__type === 'List') {
        listCalls.push({
          prefix: command.input.Prefix as string | undefined,
          maxKeys: command.input.MaxKeys as number | undefined,
        })
        const prefix = (command.input.Prefix as string | undefined) ?? ''
        const fromStore = [...objectStore.keys()]
          .filter((sk) => sk.startsWith(storeKey(bucket, prefix)))
          .map((sk) => ({ Key: sk.slice(bucket.length + 1), Size: objectStore.get(sk)!.length, LastModified: new Date(0) }))
        return { Contents: [...listConfig.contents, ...fromStore], IsTruncated: listConfig.isTruncated }
      }
      return {}
    }
  }
  class GetObjectCommand {
    __type = 'Get'
    constructor(public input: Record<string, unknown>) {}
  }
  class DeleteObjectCommand {
    __type = 'Delete'
    constructor(public input: Record<string, unknown>) {}
  }
  class PutObjectCommand {
    __type = 'Put'
    constructor(public input: Record<string, unknown>) {}
  }
  class ListObjectsV2Command {
    __type = 'List'
    constructor(public input: Record<string, unknown>) {}
  }
  class HeadObjectCommand {
    __type = 'Head'
    constructor(public input: Record<string, unknown>) {}
  }
  return { S3Client, GetObjectCommand, DeleteObjectCommand, HeadObjectCommand, PutObjectCommand, ListObjectsV2Command }
})

// The presigner signs locally (no network). Record the signing client's endpoint so a routing
// regression (signing scratch on the source client) is caught, and return a deterministic URL.
vi.mock('@aws-sdk/s3-request-presigner', () => ({
  getSignedUrl: async (
    client: { endpoint: string },
    command: { __type: string; input: { Key?: string } }
  ) => {
    signedUrls.push({ endpoint: client.endpoint, command: command.__type, key: command.input.Key ?? '' })
    return `https://signed.example/${command.__type}/${command.input.Key ?? ''}`
  },
}))

vi.mock('@aws-sdk/lib-storage', () => {
  class Upload {
    constructor(opts: {
      client: { endpoint: string }
      params?: {
        Body?: { destroy?: () => void; on?: (e: string, cb: () => void) => void }
      }
    }) {
      uploadClients.push(opts.client.endpoint)
      // Real uploadFile passes a fs.ReadStream as Body; we never consume it here, so close it
      // to avoid a dangling async open() landing after the test removes the temp file.
      const body = opts.params?.Body
      if (body && typeof body.destroy === 'function') {
        body.on?.('error', () => {})
        body.destroy()
      }
    }
    async done() {
      return {}
    }
  }
  return { Upload }
})

const SOURCE_ENDPOINT = 'http://source.example:9000'
const DEST_ENDPOINT = 'https://dest.example'

async function loadStorage() {
  vi.resetModules()
  vi.stubEnv('S3_ENDPOINT', DEST_ENDPOINT)
  vi.stubEnv('S3_REGION', 'us-dest-1')
  vi.stubEnv('S3_ACCESS_KEY', 'destkey')
  vi.stubEnv('S3_SECRET_KEY', 'destsecret')
  vi.stubEnv('SOURCE_S3_ENDPOINT', SOURCE_ENDPOINT)
  vi.stubEnv('SOURCE_S3_REGION', 'us-src-1')
  vi.stubEnv('SOURCE_S3_ACCESS_KEY', 'srckey')
  vi.stubEnv('SOURCE_S3_SECRET_KEY', 'srcsecret')
  return import('../src/storage')
}

function tmpDir() {
  return mkdtempSync(path.join(os.tmpdir(), 'menc-storage-'))
}

beforeEach(() => {
  sendRecords.length = 0
  listCalls.length = 0
  uploadClients.length = 0
  signedUrls.length = 0
  getConfig.bytes = 2
  getConfig.contentLength = 2
  listConfig.contents = []
  listConfig.isTruncated = false
  objectStore.clear()
  failOn.clear()
})
afterEach(() => vi.unstubAllEnvs())

describe('storage routing (source vs destination clients)', () => {
  it('download reads from the SOURCE client', async () => {
    const { download } = await loadStorage()
    const dir = tmpDir()
    try {
      await download('uploads', 'k.mp4', path.join(dir, 'out.bin'))
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }

    expect(sendRecords).toContainEqual({ endpoint: SOURCE_ENDPOINT, command: 'Get' })
    // Never read from the destination backend.
    expect(
      sendRecords.some((r) => r.command === 'Get' && r.endpoint === DEST_ENDPOINT)
    ).toBe(false)
  })

  it('download rejects (before streaming) when ContentLength exceeds the cap', async () => {
    const { download } = await loadStorage()
    getConfig.bytes = 2
    getConfig.contentLength = 5000
    const dir = tmpDir()
    const onBytes = vi.fn()
    try {
      await expect(
        download('uploads', 'big.mp4', path.join(dir, 'out.bin'), { maxBytes: 1000, onBytes })
      ).rejects.toThrow(/too large/)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
    // Nothing streamed on the fast reject — no bytes to meter.
    expect(onBytes).not.toHaveBeenCalled()
  })

  it('download aborts mid-stream when bytes exceed the cap despite an absent ContentLength', async () => {
    const { download } = await loadStorage()
    getConfig.bytes = 2000
    getConfig.contentLength = undefined // absent/lying -> the streaming counter must catch it
    const dir = tmpDir()
    const onBytes = vi.fn()
    try {
      await expect(
        download('uploads', 'sneaky.mp4', path.join(dir, 'out.bin'), { maxBytes: 1000, onBytes })
      ).rejects.toThrow(/exceeded/)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
    // The failed transfer still moved real bytes — metering must see them (a hostile
    // oversized upload is exactly the COGS the FAILED event exists to record).
    expect(onBytes).toHaveBeenCalledTimes(1)
    expect(onBytes.mock.calls[0][0]).toBeGreaterThan(1000)
  })

  it('download allows an object within the cap and reports the received bytes', async () => {
    const { download } = await loadStorage()
    getConfig.bytes = 500
    getConfig.contentLength = 500
    const dir = tmpDir()
    const onBytes = vi.fn()
    try {
      const received = await download('uploads', 'ok.mp4', path.join(dir, 'out.bin'), {
        maxBytes: 1000,
        onBytes,
      })
      expect(received).toBe(500)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
    expect(onBytes).toHaveBeenCalledWith(500)
    expect(sendRecords).toContainEqual({ endpoint: SOURCE_ENDPOINT, command: 'Get' })
  })

  it('uploadFile writes through the DESTINATION client', async () => {
    const { uploadFile } = await loadStorage()
    const dir = tmpDir()
    const f = path.join(dir, 'in.bin')
    writeFileSync(f, 'data')
    try {
      await uploadFile('public', 'pre/x.webp', f, 'image/webp')
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }

    expect(uploadClients).toEqual([DEST_ENDPOINT])
  })

  it('uploadDir writes every file through the DESTINATION client', async () => {
    const { uploadDir } = await loadStorage()
    const dir = tmpDir()
    writeFileSync(path.join(dir, 'a.txt'), 'a')
    writeFileSync(path.join(dir, 'b.txt'), 'b')
    try {
      await uploadDir('public', 'pre', dir)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }

    expect(uploadClients).toHaveLength(2)
    expect(uploadClients.every((e) => e === DEST_ENDPOINT)).toBe(true)
  })

  it('download refuses a source bucket outside the allowlist before any S3 call', async () => {
    vi.stubEnv('ALLOWED_SOURCE_BUCKETS', 'uploads')
    const { download } = await loadStorage()
    const dir = tmpDir()
    try {
      await expect(
        download('someone-elses-bucket', 'k.mp4', path.join(dir, 'out.bin'))
      ).rejects.toThrow(/not allowed/)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
    expect(sendRecords).toHaveLength(0) // short-circuited before sourceClient.send
  })

  it('uploadFile refuses a destination bucket outside the allowlist', async () => {
    vi.stubEnv('ALLOWED_DESTINATION_BUCKETS', 'renditions')
    const { uploadFile } = await loadStorage()
    const dir = tmpDir()
    const f = path.join(dir, 'in.bin')
    writeFileSync(f, 'x')
    try {
      await expect(uploadFile('someone-elses-bucket', 'k.webp', f)).rejects.toThrow(
        /not allowed/
      )
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
    expect(uploadClients).toHaveLength(0)
  })

  it('deleteSourceObject deletes from the SOURCE client, never the destination', async () => {
    const { deleteSourceObject } = await loadStorage()
    await deleteSourceObject('uploads', 'k.mp4')

    expect(sendRecords).toContainEqual({ endpoint: SOURCE_ENDPOINT, command: 'Delete' })
    expect(
      sendRecords.some((r) => r.command === 'Delete' && r.endpoint === DEST_ENDPOINT)
    ).toBe(false)
  })
})

describe('managed scratch (managed storage): routing, presign, list', () => {
  const SCRATCH = 'scratch-bucket'

  it('download routes the SCRATCH bucket to the DESTINATION client', async () => {
    // Scratch lives on the destination backend but a managed encode names it as `source` —
    // reading it must go to the destination client, never the (MinIO) source backend.
    vi.stubEnv('SCRATCH_BUCKET', SCRATCH)
    const { download } = await loadStorage()
    const dir = tmpDir()
    try {
      await download(SCRATCH, 'uploads/acme/acme/u', path.join(dir, 'out.bin'))
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
    expect(sendRecords).toContainEqual({ endpoint: DEST_ENDPOINT, command: 'Get' })
    expect(sendRecords.some((r) => r.command === 'Get' && r.endpoint === SOURCE_ENDPOINT)).toBe(false)
  })

  it('deleteSourceObject routes the SCRATCH bucket to the DESTINATION client', async () => {
    vi.stubEnv('SCRATCH_BUCKET', SCRATCH)
    const { deleteSourceObject } = await loadStorage()
    await deleteSourceObject(SCRATCH, 'uploads/acme/acme/u')
    expect(sendRecords).toContainEqual({ endpoint: DEST_ENDPOINT, command: 'Delete' })
    expect(sendRecords.some((r) => r.command === 'Delete' && r.endpoint === SOURCE_ENDPOINT)).toBe(false)
  })

  it('a NON-scratch bucket still reads from the SOURCE client (routing is scoped)', async () => {
    vi.stubEnv('SCRATCH_BUCKET', SCRATCH)
    const { download } = await loadStorage()
    const dir = tmpDir()
    try {
      await download('uploads', 'k.mp4', path.join(dir, 'out.bin'))
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
    expect(sendRecords).toContainEqual({ endpoint: SOURCE_ENDPOINT, command: 'Get' })
  })

  it('presignPut signs a PUT on the DESTINATION client and echoes contentType', async () => {
    const { presignPut } = await loadStorage()
    const res = await presignPut(SCRATCH, 'uploads/acme/acme/u', {
      contentType: 'image/jpeg',
      ttlSeconds: 900,
    })
    expect(res.url).toContain('/Put/')
    expect(res.headers).toEqual({ 'Content-Type': 'image/jpeg' })
    expect(signedUrls).toContainEqual({
      endpoint: DEST_ENDPOINT,
      command: 'Put',
      key: 'uploads/acme/acme/u',
    })
  })

  it('presignPut omits the Content-Type header when no contentType is given', async () => {
    const { presignPut } = await loadStorage()
    const res = await presignPut(SCRATCH, 'k', { ttlSeconds: 900 })
    expect(res.headers).toEqual({})
  })

  it('listManagedObjects lists one page (trailing-slash prefix, MaxKeys 1000) — keys only, NO presign', async () => {
    const lm = new Date('2026-07-01T00:00:00Z')
    listConfig.contents = [
      { Key: 'outputs/acme/acme/job1/playlist.m3u8', Size: 200, LastModified: lm },
      { Key: 'outputs/acme/acme/job1/seg_000.ts', Size: 5000, LastModified: lm },
    ]
    const { listManagedObjects } = await loadStorage()
    const { objects, truncated } = await listManagedObjects(SCRATCH, 'outputs/acme/acme/job1')

    expect(truncated).toBe(false)
    expect(objects).toHaveLength(2)
    expect(objects[0]).toMatchObject({ key: 'outputs/acme/acme/job1/playlist.m3u8', bytes: 200 })
    // Prefix matched WITH a trailing slash so a sibling job (jobId a string-prefix) can't bleed in.
    expect(listCalls[0]).toEqual({ prefix: 'outputs/acme/acme/job1/', maxKeys: 1000 })
    // Split from presigning: listing must not presign — no URLs minted before validation.
    expect(signedUrls).toHaveLength(0)
  })

  it('listManagedObjects skips directory-marker keys and reports truncation', async () => {
    const lm = new Date('2026-07-01T00:00:00Z')
    listConfig.contents = [
      { Key: 'outputs/acme/acme/job1/', Size: 0, LastModified: lm },
      { Key: 'outputs/acme/acme/job1/image.webp', Size: 400, LastModified: lm },
    ]
    listConfig.isTruncated = true
    const { listManagedObjects } = await loadStorage()
    const { objects, truncated } = await listManagedObjects(SCRATCH, 'outputs/acme/acme/job1')
    expect(objects.map((o) => o.key)).toEqual(['outputs/acme/acme/job1/image.webp'])
    expect(truncated).toBe(true)
  })

  it('presignManagedGet signs a single GET on the DESTINATION client with the given ttl', async () => {
    const { presignManagedGet } = await loadStorage()
    const url = await presignManagedGet(SCRATCH, 'outputs/acme/acme/job1/image.webp', 1234)
    expect(url).toContain('/Get/')
    expect(signedUrls).toContainEqual({ endpoint: DEST_ENDPOINT, command: 'Get', key: 'outputs/acme/acme/job1/image.webp' })
  })

  it('getManagedObjectText reads an object body as UTF-8 text on the destination client', async () => {
    const { getManagedObjectText } = await loadStorage()
    objectStore.set(`${SCRATCH} outputs/acme/acme/job1/720p.m3u8`, Buffer.from('#EXTM3U\n720p_000.ts\n'))
    const text = await getManagedObjectText(SCRATCH, 'outputs/acme/acme/job1/720p.m3u8')
    expect(text).toBe('#EXTM3U\n720p_000.ts\n')
    expect(sendRecords).toContainEqual({ endpoint: DEST_ENDPOINT, command: 'Get' })
  })
})

describe('probeScratchStorage — capability-specific probe', () => {
  const SCRATCH = 'scratch-bucket'
  const FULL = ['PUT', 'GET', 'LIST', 'DELETE'] as const
  const deletes = () => sendRecords.filter((r) => r.command === 'Delete').length
  const sent = (cmd: string) => sendRecords.some((r) => r.command === cmd)

  it('isNotFoundError classifies a NoSuchKey / 404 as not-found, and AccessDenied as NOT', async () => {
    const { isNotFoundError } = await loadStorage()
    expect(isNotFoundError({ name: 'NoSuchKey' })).toBe(true)
    expect(isNotFoundError({ $metadata: { httpStatusCode: 404 } })).toBe(true)
    expect(isNotFoundError({ name: 'AccessDenied', $metadata: { httpStatusCode: 403 } })).toBe(false)
    expect(isNotFoundError(new Error('network'))).toBe(false)
  })

  it('FULL set: PUT → LIST → GET → DELETE a private sentinel on the DESTINATION client, then ok', async () => {
    const { probeScratchStorage } = await loadStorage()
    expect(await probeScratchStorage(SCRATCH, FULL)).toEqual({ ok: true })
    for (const cmd of ['Put', 'List', 'Get', 'Delete']) {
      expect(sendRecords).toContainEqual({ endpoint: DEST_ENDPOINT, command: cmd })
    }
    expect(listCalls.some((c) => c.prefix === '_readiness/')).toBe(true)
    expect([...objectStore.keys()].some((k) => k.includes('_readiness/'))).toBe(false) // cleaned up
  })

  // --- GET is only ever validated with a live PUT sentinel here (an object that
  // definitely exists). A GET-only hybrid proves read capability against its REAL source object via
  // headScratchSource (below), never against a nonexistent key — probing an absent key would falsely
  // require ListBucket. A DELETE-only subset (retainSource=false) still probes an absent key, which for
  // idempotent DeleteObject needs no ListBucket. ---

  it('DELETE-only subset: probes DELETE against an absent key; never PUT/LIST/GET', async () => {
    const { probeScratchStorage } = await loadStorage()
    expect(await probeScratchStorage(SCRATCH, ['DELETE'])).toEqual({ ok: true })
    expect(sent('Delete')).toBe(true)
    expect(sent('Put')).toBe(false)
    expect(sent('List')).toBe(false)
    expect(sent('Get')).toBe(false) // GET is never inferred from an absent key
  })

  it('DELETE-only subset: a denied DELETE → delete_failed', async () => {
    failOn.add('Delete')
    const { probeScratchStorage } = await loadStorage()
    expect(await probeScratchStorage(SCRATCH, ['DELETE'])).toEqual({ ok: false, reason: 'delete_failed' })
  })

  // --- Each missing capability in the FULL set → a distinct reason; cleanup always attempted ---

  it('missing PutObject → put_failed, cleanup still attempted', async () => {
    failOn.add('Put')
    const { probeScratchStorage } = await loadStorage()
    expect(await probeScratchStorage(SCRATCH, FULL)).toEqual({ ok: false, reason: 'put_failed' })
  })

  it('missing ListBucket → list_failed, sentinel removed', async () => {
    failOn.add('List')
    const { probeScratchStorage } = await loadStorage()
    expect(await probeScratchStorage(SCRATCH, FULL)).toEqual({ ok: false, reason: 'list_failed' })
    expect(deletes()).toBeGreaterThanOrEqual(1)
    expect([...objectStore.keys()].some((k) => k.includes('_readiness/'))).toBe(false)
  })

  it('missing GetObject → get_failed, sentinel removed', async () => {
    failOn.add('Get')
    const { probeScratchStorage } = await loadStorage()
    expect(await probeScratchStorage(SCRATCH, FULL)).toEqual({ ok: false, reason: 'get_failed' })
    expect([...objectStore.keys()].some((k) => k.includes('_readiness/'))).toBe(false)
  })

  it('missing DeleteObject → delete_failed (explicit + finally cleanup both attempted)', async () => {
    failOn.add('Delete')
    const { probeScratchStorage } = await loadStorage()
    expect(await probeScratchStorage(SCRATCH, FULL)).toEqual({ ok: false, reason: 'delete_failed' })
    expect(deletes()).toBeGreaterThanOrEqual(2)
  })
})

describe('headScratchSource — GET readiness via the real source object', () => {
  const SCRATCH = 'scratch-bucket'

  it('an EXISTING source object → readable, HEADed on the DESTINATION client, and NEVER lists (no ListBucket)', async () => {
    vi.stubEnv('SCRATCH_BUCKET', SCRATCH)
    const { headScratchSource } = await loadStorage()
    objectStore.set(storeKey(SCRATCH, 'uploads/acme/acme/u'), Buffer.from('bytes'))
    expect(await headScratchSource(SCRATCH, 'uploads/acme/acme/u')).toBe('readable')
    // Scratch routes to the destination backend (where scratch lives), the same client an encode reads with.
    expect(sendRecords).toContainEqual({ endpoint: DEST_ENDPOINT, command: 'Head' })
    // The whole point: prove GET without requiring ListBucket.
    expect(sendRecords.some((r) => r.command === 'List')).toBe(false)
  })

  it('a MISSING source object → not_found (deliberate, caller-actionable — never inferred from an absent-key GET)', async () => {
    vi.stubEnv('SCRATCH_BUCKET', SCRATCH)
    const { headScratchSource } = await loadStorage()
    expect(await headScratchSource(SCRATCH, 'uploads/acme/acme/missing')).toBe('not_found')
  })

  it('a DENIED head (403, not a 404) → denied (a real permission/storage failure, not source-missing)', async () => {
    vi.stubEnv('SCRATCH_BUCKET', SCRATCH)
    failOn.add('Head')
    const { headScratchSource } = await loadStorage()
    expect(await headScratchSource(SCRATCH, 'uploads/acme/acme/u')).toBe('denied')
  })

  it('refuses a source bucket outside the allowlist before any HEAD', async () => {
    vi.stubEnv('SCRATCH_BUCKET', SCRATCH)
    vi.stubEnv('ALLOWED_SOURCE_BUCKETS', 'scratch-bucket')
    const { headScratchSource } = await loadStorage()
    await expect(headScratchSource('someone-elses-bucket', 'k')).rejects.toThrow(/not allowed/)
    expect(sendRecords).toHaveLength(0)
  })
})
