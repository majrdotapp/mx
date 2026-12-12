/**
 * BullMQ retention. After the architectural correction, retention is
 * OPERATIONAL cleanup only and no longer the customer-facing durability mechanism — the managed
 * ~72h poll promise is upheld by the durable snapshot (snapshot.ts), not by the completed set. So
 * the queue defaults are the prior operational values (24h/1000 completed, 7d failed), UNIFORM
 * whether or not managed scratch is enabled. Capturing the Queue constructor options (bullmq +
 * ioredis mocked) proves exactly that — importing queue.ts needs no infrastructure.
 */

import { describe, it, expect, vi, afterEach } from 'vitest'

const captured = vi.hoisted(() => ({ opts: null as null | { defaultJobOptions?: Record<string, unknown> } }))

vi.mock('bullmq', () => ({
  Queue: class {
    constructor(_name: string, opts: { defaultJobOptions?: Record<string, unknown> }) {
      captured.opts = opts
    }
    add() {
      return Promise.resolve({ id: 'job' })
    }
  },
}))
vi.mock('ioredis', () => ({ default: class {} }))

const DAY = 24 * 60 * 60

async function loadQueue(env: Record<string, string> = {}): Promise<void> {
  vi.resetModules()
  captured.opts = null
  for (const [k, v] of Object.entries(env)) vi.stubEnv(k, v)
  await import('../src/queue')
}
afterEach(() => vi.unstubAllEnvs())

describe('encodeQueue default retention (operational cleanup only)', () => {
  it('managed OFF: legacy 24h/1000 completed, 7-day failed', async () => {
    await loadQueue({ SCRATCH_BUCKET: '' })
    expect(captured.opts?.defaultJobOptions?.removeOnComplete).toEqual({ age: DAY, count: 1000 })
    expect(captured.opts?.defaultJobOptions?.removeOnFail).toEqual({ age: 7 * DAY })
  })

  it('managed ON: retention is UNCHANGED — durability rides the snapshot, not the completed set', async () => {
    await loadQueue({ SCRATCH_BUCKET: 'scratch', SCRATCH_OBJECT_TTL_SECONDS: String(10 * DAY) })
    // Deliberately does NOT grow with objectTtlSeconds: a legacy job trimming the shared completed
    // set can no longer strand a managed poll (the snapshot is the authority), so retention stays
    // at the operational default regardless of the managed object window.
    expect(captured.opts?.defaultJobOptions?.removeOnComplete).toEqual({ age: DAY, count: 1000 })
    expect(captured.opts?.defaultJobOptions?.removeOnFail).toEqual({ age: 7 * DAY })
  })

  it('keeps the retry policy (3 attempts, exponential backoff)', async () => {
    await loadQueue({ SCRATCH_BUCKET: 'scratch' })
    expect(captured.opts?.defaultJobOptions?.attempts).toBe(3)
    expect(captured.opts?.defaultJobOptions?.backoff).toEqual({ type: 'exponential', delay: 1000 })
  })
})
