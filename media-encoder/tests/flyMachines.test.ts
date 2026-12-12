/**
 * Fly Machines wake/sleep — the scale-to-zero worker's start and stop logic.
 *
 * The invariants worth protecting here are all about NOT making things worse. A wake runs on the
 * caller's enqueue path after the job is already durably queued, so the only ways this module can
 * cause harm are by throwing, by hanging, or by silently doing nothing when it was supposed to
 * work. Each of those has a test.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../src/logging', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/logging')>()
  return { ...actual, logEvent: vi.fn(), logger: { ...actual.logger, error: vi.fn(), warn: vi.fn() } }
})
vi.mock('../src/sentry', () => ({ captureException: vi.fn(), initSentry: vi.fn() }))
// queue.ts opens a Redis producer connection at import; flyMachines pulls in clearSleepIntent.
vi.mock('../src/queue', () => ({ clearSleepIntent: vi.fn(async () => {}) }))

// Mirrors the REAL Machines API shape: Fly populates BOTH config.metadata.fly_process_group
// (its own canonical field) and config.env.FLY_PROCESS_GROUP (injected by flyctl). Verified
// against 10 live machines across 4 apps. Fixtures carry both so they can't drift from reality.
const WORKER = (id: string, state: string) => ({
  id,
  state,
  config: {
    metadata: { fly_process_group: 'worker' },
    env: { FLY_PROCESS_GROUP: 'worker' },
  },
})
const WEB = (id: string, state: string) => ({
  id,
  state,
  config: {
    metadata: { fly_process_group: 'web' },
    env: { FLY_PROCESS_GROUP: 'web' },
  },
})
/** Only Fly's canonical metadata — e.g. a machine created via the raw Machines API. */
const WORKER_METADATA_ONLY = (id: string, state: string) => ({
  id,
  state,
  config: { metadata: { fly_process_group: 'worker' } },
})
/** Only the flyctl-injected env var — the older shape. */
const WORKER_ENV_ONLY = (id: string, state: string) => ({
  id,
  state,
  config: { env: { FLY_PROCESS_GROUP: 'worker' } },
})

/**
 * Reload the module under fresh env so both its process-local cooldown/in-flight state AND the
 * `config` module it closes over start clean. Setting env (not mutating the imported config) is
 * load-bearing: `vi.resetModules()` gives the re-imported module a NEW config instance, so an
 * object mutated out here would never be the one it reads.
 */
const FLY_ENV_KEYS = [
  'FLY_API_URL',
  'FLY_API_TOKEN',
  'FLY_APP_NAME',
  'FLY_MACHINE_ID',
  'FLY_API_TIMEOUT_MS',
  'FLY_WAKE_COOLDOWN_MS',
] as const

async function loadWith(overrides: Partial<Record<(typeof FLY_ENV_KEYS)[number], string>> = {}) {
  const env: Record<string, string> = {
    FLY_API_URL: 'https://api.machines.test',
    FLY_API_TOKEN: 'tok',
    FLY_APP_NAME: 'media-encoding',
    FLY_MACHINE_ID: 'self-machine',
    FLY_API_TIMEOUT_MS: '50',
    FLY_WAKE_COOLDOWN_MS: '0',
    ...overrides,
  }
  for (const key of FLY_ENV_KEYS) {
    if (env[key] === '') delete process.env[key]
    else process.env[key] = env[key]
  }
  vi.resetModules()
  return import('../src/flyMachines')
}

const SAVED = Object.fromEntries(FLY_ENV_KEYS.map((k) => [k, process.env[k]]))

beforeEach(() => {
  vi.restoreAllMocks()
})
afterEach(() => {
  for (const [k, v] of Object.entries(SAVED)) {
    if (v === undefined) delete process.env[k]
    else process.env[k] = v
  }
})

describe('startWorkerMachines — safe by absence', () => {
  it('is a no-op with no token, and never touches the network', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
    const { startWorkerMachines } = await loadWith({ FLY_API_TOKEN: '' })

    await expect(startWorkerMachines()).resolves.toEqual({
      skipped: true,
      started: 0,
      alreadyLive: 0,
    })
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it('is a no-op with no app name', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
    const { startWorkerMachines } = await loadWith({ FLY_APP_NAME: '' })

    expect((await startWorkerMachines()).skipped).toBe(true)
    expect(fetchSpy).not.toHaveBeenCalled()
  })
})

describe('startWorkerMachines — targeting', () => {
  it('starts only stopped machines in the worker process group', async () => {
    const calls: string[] = []
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
      const u = String(url)
      calls.push(`${init?.method ?? 'GET'} ${u}`)
      if (u.endsWith('/machines')) {
        return new Response(
          JSON.stringify([
            WORKER('w-stopped', 'stopped'),
            WORKER('w-live', 'started'),
            WEB('web-stopped', 'stopped'), // must NOT be started: wrong process group
          ]),
          { status: 200 }
        )
      }
      return new Response('{}', { status: 200 })
    })
    const { startWorkerMachines } = await loadWith()

    const result = await startWorkerMachines()

    expect(result).toEqual({ skipped: false, started: 1, alreadyLive: 1 })
    expect(calls).toContain('POST https://api.machines.test/v1/apps/media-encoding/machines/w-stopped/start')
    // The web machine is the one serving this very request — starting it would be nonsense, and
    // stopping-group confusion is exactly how a "wake" turns into an outage.
    expect(calls.join('|')).not.toContain('web-stopped')
    // An already-live worker is left alone rather than re-started.
    expect(calls.join('|')).not.toContain('w-live/start')
  })

  it('treats starting/replacing as live, so a booting machine is not re-started', async () => {
    const calls: string[] = []
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
      calls.push(`${init?.method ?? 'GET'} ${String(url)}`)
      if (String(url).endsWith('/machines')) {
        return new Response(
          JSON.stringify([WORKER('boot', 'starting'), WORKER('repl', 'replacing')]),
          { status: 200 }
        )
      }
      return new Response('{}', { status: 200 })
    })
    const { startWorkerMachines } = await loadWith()

    expect(await startWorkerMachines()).toEqual({ skipped: false, started: 0, alreadyLive: 2 })
    expect(calls.filter((c) => c.includes('/start'))).toHaveLength(0)
  })

  it('alerts ONCE on the no-worker state, not on every reconciler pass', async () => {
    // This is a persistent state, not an event — the reconciler runs every 30s, so alerting per
    // pass would emit a Sentry exception every 30s forever and bury real alerts.
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify([WEB('web', 'started')]), { status: 200 })
    )
    const { captureException } = await import('../src/sentry')
    const { startWorkerMachines } = await loadWith({ FLY_WAKE_COOLDOWN_MS: '0' })

    await startWorkerMachines()
    await startWorkerMachines()
    await startWorkerMachines()

    expect((captureException as ReturnType<typeof vi.fn>).mock.calls.length).toBe(1)
  })

  it('re-arms the alert once workers reappear, so a LATER disappearance is reported', async () => {
    let hasWorker = false
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
      if (String(url).endsWith('/machines')) {
        const machines = hasWorker ? [WORKER('w', 'started')] : [WEB('web', 'started')]
        return new Response(JSON.stringify(machines), { status: 200 })
      }
      return new Response('{}', { status: 200 })
    })
    const { captureException } = await import('../src/sentry')
    const { startWorkerMachines } = await loadWith({ FLY_WAKE_COOLDOWN_MS: '0' })

    await startWorkerMachines() // gone   -> alert #1
    hasWorker = true
    await startWorkerMachines() // back   -> re-arm
    hasWorker = false
    await startWorkerMachines() // gone again -> alert #2

    expect((captureException as ReturnType<typeof vi.fn>).mock.calls.length).toBe(2)
  })

  it('reports loudly when the worker group has been scaled away entirely', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify([WEB('web', 'started')]), { status: 200 })
    )
    const { captureException } = await import('../src/sentry')
    const { startWorkerMachines } = await loadWith()

    // No throw — the enqueue already succeeded — but this state cannot be self-healed by any
    // number of retries, so it has to reach an alert rather than only a log line.
    await expect(startWorkerMachines()).resolves.toEqual({
      skipped: false,
      started: 0,
      alreadyLive: 0,
    })
    expect(captureException).toHaveBeenCalled()
  })
})

describe('startWorkerMachines — never harms the caller', () => {
  it('resolves rather than rejects when the API errors', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('nope', { status: 500 }))
    const { startWorkerMachines } = await loadWith()

    await expect(startWorkerMachines()).resolves.toMatchObject({ started: 0 })
  })

  it('resolves rather than rejects when the network throws', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('ECONNREFUSED'))
    const { startWorkerMachines } = await loadWith()

    await expect(startWorkerMachines()).resolves.toMatchObject({ started: 0 })
  })

  it('coalesces a burst of concurrent enqueues into one listing', async () => {
    const cooldown = { FLY_WAKE_COOLDOWN_MS: '60000' }
    let listings = 0
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
      if (String(url).endsWith('/machines')) {
        listings += 1
        return new Response(JSON.stringify([WORKER('w', 'stopped')]), { status: 200 })
      }
      return new Response('{}', { status: 200 })
    })
    const { startWorkerMachines } = await loadWith(cooldown)

    await Promise.all([startWorkerMachines(), startWorkerMachines(), startWorkerMachines()])
    // …and a later call inside the cooldown does not re-ask either: a machine reports `starting`
    // for several seconds, and re-issuing start is pure API load on the enqueue path.
    await startWorkerMachines()

    expect(listings).toBe(1)
  })
})

describe('startWorkerMachines — start failures', () => {
  it('does not count a failed start, and does not let it advance the cooldown', async () => {
    // A 403/500 counted as "started" would over-report AND suppress every repair attempt for the
    // whole cooldown, leaving the job queued on a machine nothing is trying to wake.
    let listings = 0
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
      const u = String(url)
      if (u.endsWith('/machines')) {
        listings += 1
        return new Response(JSON.stringify([WORKER('w', 'stopped')]), { status: 200 })
      }
      return new Response('denied', { status: 403 })
    })
    const { captureException } = await import('../src/sentry')
    const { startWorkerMachines } = await loadWith({ FLY_WAKE_COOLDOWN_MS: '60000' })

    const first = await startWorkerMachines()
    expect(first.started).toBe(0)
    expect(captureException).toHaveBeenCalled()

    // Cooldown never advanced, so the very next enqueue retries rather than being suppressed.
    await startWorkerMachines()
    expect(listings).toBe(2)
  })
})

describe('startWorkerMachines — sleep coordination', () => {
  it('cancels an in-flight sleep before anything else', async () => {
    const order: string[] = []
    const { clearSleepIntent } = await import('../src/queue')
    ;(clearSleepIntent as ReturnType<typeof vi.fn>).mockImplementation(async () => {
      order.push('clear')
    })
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
      order.push(`fetch ${String(url).endsWith('/machines') ? 'list' : 'start'}`)
      if (String(url).endsWith('/machines')) {
        return new Response(JSON.stringify([WORKER('w', 'stopped')]), { status: 200 })
      }
      return new Response('{}', { status: 200 })
    })
    const { startWorkerMachines } = await loadWith()

    await startWorkerMachines()

    // Before the listing round trip, so the worker's final intent re-read has the smallest
    // possible window in which it could still see its own intent intact.
    expect(order[0]).toBe('clear')
  })
})

describe('stopSelf', () => {
  it('does nothing without a machine id, so a non-Fly process cannot stop anything', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
    const { stopSelf } = await loadWith({ FLY_MACHINE_ID: '' })

    expect(await stopSelf()).toBe('failed')
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it('stops its own machine and reports success', async () => {
    const calls: string[] = []
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
      calls.push(`${init?.method} ${String(url)}`)
      return new Response('{}', { status: 200 })
    })
    const { stopSelf } = await loadWith()

    expect(await stopSelf()).toBe('stopped')
    expect(calls).toEqual([
      'POST https://api.machines.test/v1/apps/media-encoding/machines/self-machine/stop',
    ])
  })

  it('reports INDETERMINATE (not failed) when no response is seen', async () => {
    // Aborting our local fetch does not retract the remote request — Fly may still execute the
    // stop. Reporting `failed` here would let the worker resume onto a machine that is about to
    // vanish, killing an encode mid-flight.
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('aborted'))
    const { stopSelf } = await loadWith()

    await expect(stopSelf()).resolves.toBe('indeterminate')
  })

  it('reports a definite refusal as failed', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('no', { status: 422 }))
    const { stopSelf } = await loadWith()

    await expect(stopSelf()).resolves.toBe('failed')
  })
})

describe('startWakeReconciler — the invariant backstop', () => {
  it('does nothing while the queue is empty', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
    const { startWakeReconciler } = await loadWith()
    vi.useFakeTimers()
    startWakeReconciler(async () => 0, 1000)

    await vi.advanceTimersByTimeAsync(5000)
    expect(fetchSpy).not.toHaveBeenCalled()
    vi.useRealTimers()
  })

  it('wakes a stopped worker whenever work is outstanding, with nobody polling', async () => {
    // This is the property that makes every wake race self-healing: no handshake between Redis
    // and the Fly API can be atomic, so the invariant is simply re-asserted on a timer.
    const calls: string[] = []
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
      calls.push(`${init?.method ?? 'GET'} ${String(url)}`)
      if (String(url).endsWith('/machines')) {
        return new Response(JSON.stringify([WORKER('w', 'stopped')]), { status: 200 })
      }
      return new Response('{}', { status: 200 })
    })
    const { startWakeReconciler } = await loadWith()
    vi.useFakeTimers()
    startWakeReconciler(async () => 3, 1000)

    await vi.advanceTimersByTimeAsync(1100)
    expect(calls.some((c) => c.includes('/machines/w/start'))).toBe(true)
    vi.useRealTimers()
  })

  it('is inert when the Machines API is not configured', async () => {
    const { startWakeReconciler } = await loadWith({ FLY_API_TOKEN: '' })
    expect(startWakeReconciler(async () => 5, 1000)).toBeNull()
  })
})

describe('flyFetch deadline — the permanent-wedge guard', () => {
  it('does not leave the in-flight wake hung when the response BODY stalls', async () => {
    // fetch resolves on HEADERS. If the abort deadline is cleared there, a stalled body hangs
    // forever, `inFlight` never clears, and every later enqueue/poll/reconciler pass awaits that
    // dead promise — no wake ever fires again until the process restarts.
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (_url, init) => {
      const signal = (init as RequestInit).signal as AbortSignal
      return {
        ok: true,
        status: 200,
        // A body that never settles on its own — only the abort can end it.
        json: () =>
          new Promise((_resolve, reject) => {
            signal.addEventListener('abort', () => reject(new Error('aborted')))
          }),
      } as unknown as Response
    })
    const { startWorkerMachines } = await loadWith({ FLY_API_TIMEOUT_MS: '60' })

    // Resolves (never rejects) rather than hanging — the deadline still covers the body read.
    await expect(startWorkerMachines()).resolves.toMatchObject({ skipped: false })

    // And the module is not wedged: a second call runs again instead of awaiting a dead promise.
    await expect(startWorkerMachines()).resolves.toBeDefined()
  })
})

describe('process-group identification', () => {
  async function wakeAgainst(machines: unknown[]) {
    const calls: string[] = []
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
      calls.push(`${init?.method ?? 'GET'} ${String(url)}`)
      if (String(url).endsWith('/machines')) {
        return new Response(JSON.stringify(machines), { status: 200 })
      }
      return new Response('{}', { status: 200 })
    })
    const { startWorkerMachines } = await loadWith()
    const result = await startWorkerMachines()
    return { result, calls }
  }

  it('identifies a worker from Fly metadata alone', async () => {
    const { result, calls } = await wakeAgainst([WORKER_METADATA_ONLY('m', 'stopped')])
    expect(result.started).toBe(1)
    expect(calls.some((c) => c.includes('/machines/m/start'))).toBe(true)
  })

  it('falls back to the flyctl env var when metadata is absent', async () => {
    // A machine created through a path that does not inject metadata must not silently vanish
    // from the wake set — that would look exactly like "no workers exist".
    const { result, calls } = await wakeAgainst([WORKER_ENV_ONLY('e', 'stopped')])
    expect(result.started).toBe(1)
    expect(calls.some((c) => c.includes('/machines/e/start'))).toBe(true)
  })

  it('still ignores machines in other process groups', async () => {
    const { result, calls } = await wakeAgainst([WEB('w', 'stopped')])
    expect(result.started).toBe(0)
    expect(calls.join('|')).not.toContain('/machines/w/start')
  })
})
