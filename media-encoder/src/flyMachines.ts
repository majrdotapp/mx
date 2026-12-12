/**
 * Fly Machines API client — the wake half of the scale-to-zero worker.
 *
 * The worker process group holds NO HTTP surface, so the Fly proxy can never autostart it:
 * proxy autostart fires on proxied traffic, and nothing routes to the worker. That is why the
 * worker used to run 24/7. It is also why proxy AUTOSTOP would be wrong here even if we gave the
 * worker a service — the proxy stops on idle CONNECTIONS, and an encode holds no connection, so
 * it would happily stop a machine mid-ffmpeg. Wake and sleep therefore have to be work-aware,
 * which means driving them ourselves:
 *
 *   - the API starts the worker when a job is accepted (startWorkerMachines, from operations.ts)
 *   - the worker stops itself once the queue is genuinely drained (stopSelf, from worker.ts)
 *
 * SAFE BY ABSENCE. With no token or app name configured every call is a logged no-op that
 * reports `skipped`, so local dev, tests, and any deploy whose secret has not landed behave
 * exactly as before: the worker simply stays up (or stays down) and nothing throws. No function
 * here ever rejects — a wake failure must never turn into a failed enqueue, because the job is
 * already durably in Redis by then and the caller's 202 is truthful.
 */

import { config } from './config'
import { logger, logEvent } from './logging'
import { clearSleepIntent } from './queue'
import { captureException } from './sentry'

/** The Fly process group this module wakes. Matches `[processes] worker` in fly.toml. */
const WORKER_PROCESS_GROUP = 'worker'

/** Machine states that already have (or are getting) a running process — nothing to start. */
const LIVE_STATES = new Set(['started', 'starting', 'replacing'])

type Machine = {
  id: string
  name?: string
  state: string
  config?: {
    env?: Record<string, string>
    metadata?: Record<string, string>
  }
}

/**
 * Which process group a machine belongs to.
 *
 * `config.metadata.fly_process_group` is Fly's own canonical field and is read FIRST.
 * `config.env.FLY_PROCESS_GROUP` is injected by flyctl at deploy time and is read as a fallback,
 * so a machine created through a path that does not inject it (raw Machines API, a different
 * flyctl) is still classified correctly rather than silently vanishing from the wake set.
 * Both are present on every machine in this estate today — metadata is preferred because it is
 * the field Fly owns, not because env is missing.
 */
function processGroup(m: Machine): string | undefined {
  return m.config?.metadata?.fly_process_group ?? m.config?.env?.FLY_PROCESS_GROUP
}

/** Whether the Machines API is usable. False => every export is a no-op. */
export function machinesApiConfigured(): boolean {
  return Boolean(config.fly.apiToken && config.fly.appName)
}

type FlyReply = { ok: boolean; status: number; body: unknown }

/**
 * One bounded Fly API call — INCLUDING the response body.
 *
 * The deadline must outlive the headers. `fetch` resolves as soon as headers arrive, so clearing
 * the abort timer at that point leaves `res.json()` unbounded: a stalled body would hang forever,
 * `inFlight` would never clear, and every later enqueue/poll/reconciler pass would await that dead
 * promise — no wake would ever fire again until the process restarted. So the body
 * is consumed inside the same AbortController scope, and the timer is only cleared after.
 *
 * Callers get a plain reply rather than a Response, which makes it impossible to reintroduce that
 * bug by reading the body somewhere else.
 */
async function flyFetch(
  path: string,
  init: RequestInit = {},
  /** Overrides the configured deadline. Used by callers working inside a tighter budget. */
  timeoutMs: number = config.fly.timeoutMs
): Promise<FlyReply> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), Math.max(1, timeoutMs))
  try {
    const res = await fetch(`${config.fly.apiUrl}${path}`, {
      ...init,
      signal: controller.signal,
      headers: {
        ...(init.headers ?? {}),
        authorization: `Bearer ${config.fly.apiToken}`,
        'content-type': 'application/json',
      },
    })
    // Still inside the deadline. A non-JSON or empty body is fine — only the listing reads it.
    const body = await res.json().catch(() => null)
    return { ok: res.ok, status: res.status, body }
  } finally {
    clearTimeout(timer)
  }
}

/**
 * Coalesce concurrent wakes. A burst of enqueues shares one in-flight start, and for a short
 * cooldown afterwards we skip re-asking: a machine that is booting reports `starting` for a
 * while, and re-issuing start against it is pointless API load on the caller's critical path.
 * Process-local only — one web machine is the deployed shape, and a second one racing would at
 * worst issue a duplicate start, which Fly treats as idempotent.
 */
let inFlight: Promise<WakeResult> | null = null
let lastWokeAt = 0
/**
 * "No worker machines" is a persistent STATE, not an event: it stays true until an operator
 * changes the config. The reconciler runs every FLY_WAKE_RECONCILE_MS, so alerting on each pass
 * would emit a Sentry exception every 30s forever — thousands of copies of one fact, which buries
 * real alerts rather than surfacing this one. Report it ONCE and re-arm only when workers reappear,
 * mirroring the connection-error pattern in majr's encodingSweeper.
 */
let noMachinesReported = false

export type WakeResult = {
  /** True when the API was not configured, so nothing was attempted. */
  skipped: boolean
  /** Machines that were not live and received a start call. */
  started: number
  /** Machines already live — the common case once warm. */
  alreadyLive: number
}

const NOOP: WakeResult = { skipped: true, started: 0, alreadyLive: 0 }

/**
 * Start every stopped machine in the `worker` process group.
 *
 * Best effort by construction: callers must not await this on the response path (see
 * operations.ts) and must not branch on the outcome. A failure is loud (error log + Sentry) but
 * never fatal, because the pull backstop covers it — `GET /v1/jobs/:jobId` re-wakes while a job
 * is still QUEUED, so a caller that is polling repairs a dropped wake without operator action.
 */
export async function startWorkerMachines(): Promise<WakeResult> {
  if (!machinesApiConfigured()) return NOOP
  if (inFlight) return inFlight

  const sinceLast = Date.now() - lastWokeAt
  if (sinceLast < config.fly.wakeCooldownMs) {
    return { skipped: false, started: 0, alreadyLive: 0 }
  }

  inFlight = (async (): Promise<WakeResult> => {
    try {
      // Cancel any sleep the worker is midway through committing to. Done FIRST, before the
      // listing round trip, so the window in which the worker could still read its intent as
      // intact is as small as possible. Never throws.
      await clearSleepIntent()

      const listed = await flyFetch(`/v1/apps/${config.fly.appName}/machines`)
      if (!listed.ok) {
        throw new Error(`list machines failed: ${listed.status}`)
      }
      const machines = (listed.body ?? []) as Machine[]
      const workers = machines.filter((m) => processGroup(m) === WORKER_PROCESS_GROUP)

      // No worker machine provisioned at all. This is NOT the scale-to-zero steady state (that
      // leaves a STOPPED machine); it means `fly scale count worker=0` destroyed the group, and
      // no API call can bring it back. Say so loudly — the job will sit in Redis until someone
      // scales the group back to 1.
      if (workers.length === 0) {
        // Logged every pass (cheap, and the log stream is where you look when debugging), but
        // alerted only on the transition into this state.
        logger.error(
          { event: 'worker_wake_no_machines', app: config.fly.appName },
          'no machines in the worker process group; queued jobs cannot drain. The group IS ' +
            `declared in fly.toml, so this means its machine was destroyed — recover with \`fly ` +
            `scale count worker=1 -a ${config.fly.appName}\` (see README → Arming the worker)`
        )
        if (!noMachinesReported) {
          noMachinesReported = true
          captureException(new Error('no worker machines to wake'), {
            tags: { process: 'web', event: 'worker_wake_no_machines' },
          })
        }
        return { skipped: false, started: 0, alreadyLive: 0 }
      }
      // Workers exist again — re-arm the alert so a FUTURE disappearance is reported.
      noMachinesReported = false

      const toStart = workers.filter((m) => !LIVE_STATES.has(m.state))
      const alreadyLive = workers.length - toStart.length

      let started = 0
      let failed = 0
      for (const machine of toStart) {
        const res = await flyFetch(
          `/v1/apps/${config.fly.appName}/machines/${machine.id}/start`,
          { method: 'POST' }
        )
        if (res.ok) {
          started += 1
          continue
        }
        failed += 1
        logger.warn(
          { event: 'worker_wake_start_failed', machine: machine.id, status: res.status },
          'failed to start a worker machine'
        )
      }

      // Only a clean sweep advances the cooldown and reports success. Counting a 403/500 as
      // "started" would both over-report and then suppress every repair attempt for the whole
      // cooldown, leaving the job queued on a machine nothing is trying to wake.
      if (failed > 0) {
        captureException(new Error(`failed to start ${failed} worker machine(s)`), {
          tags: { process: 'web', event: 'worker_wake_start_failed' },
        })
        logEvent('worker_wake', { started, failed, alreadyLive })
        return { skipped: false, started, alreadyLive }
      }

      lastWokeAt = Date.now()
      logEvent('worker_wake', { started, alreadyLive })
      return { skipped: false, started, alreadyLive }
    } catch (err) {
      // Includes the AbortError from our own timeout. Never rethrow: the job is already queued.
      logger.error(
        { event: 'worker_wake_failed', error: err instanceof Error ? err.message : String(err) },
        'could not wake the encode worker; the job stays queued until a poll re-wakes it'
      )
      captureException(err, { tags: { process: 'web', event: 'worker_wake_failed' } })
      return { skipped: false, started: 0, alreadyLive: 0 }
    } finally {
      inFlight = null
    }
  })()

  return inFlight
}

/**
 * Outcome of asking Fly to stop this machine.
 *
 *  - `stopped`      Fly accepted the request. The machine is going away.
 *  - `failed`       Fly definitively refused (a non-2xx response we actually received).
 *  - `indeterminate` We never saw a response — our own timeout aborted the fetch, or the network
 *                    dropped it. The request may still have REACHED Fly and may still execute.
 *
 * The third case is the one that matters and is easy to miss. Aborting a local
 * fetch does not retract a remote request, so treating a timeout as `failed` and resuming would
 * let the worker reserve a job on a machine whose stop is still queued to run — killing the encode
 * mid-flight. Callers must reconcile actual machine state before resuming on `indeterminate`.
 */
export type StopOutcome = 'stopped' | 'failed' | 'indeterminate'

export async function stopSelf(): Promise<StopOutcome> {
  if (!machinesApiConfigured() || !config.fly.machineId) return 'failed'
  try {
    const res = await flyFetch(
      `/v1/apps/${config.fly.appName}/machines/${config.fly.machineId}/stop`,
      { method: 'POST' }
    )
    if (!res.ok) {
      logger.warn(
        { event: 'worker_sleep_failed', status: res.status },
        'Fly refused the stop; the worker stays up'
      )
      return 'failed'
    }
    logEvent('worker_sleep', { machine: config.fly.machineId })
    return 'stopped'
  } catch (err) {
    // No response observed. The request may or may not have landed — say so rather than guessing.
    logger.warn(
      { event: 'worker_sleep_indeterminate', error: err instanceof Error ? err.message : String(err) },
      'stop request produced no response; machine state must be reconciled before resuming'
    )
    return 'indeterminate'
  }
}

/**
 * Read this machine's current state from Fly. Used to resolve an `indeterminate` stop: if Fly did
 * execute it, the state will have left `started` and the worker must NOT resume.
 */
export async function readSelfState(timeoutMs?: number): Promise<string | null> {
  if (!machinesApiConfigured() || !config.fly.machineId) return null
  try {
    const res = await flyFetch(
      `/v1/apps/${config.fly.appName}/machines/${config.fly.machineId}`,
      {},
      timeoutMs ?? config.fly.timeoutMs
    )
    if (!res.ok) return null
    return ((res.body ?? {}) as Machine).state ?? null
  } catch {
    return null
  }
}

/**
 * Periodic reconciler, run on the ALWAYS-ON web machine.
 *
 * The wake path is a set of point-in-time handshakes, and every one of them has some window: a
 * wake suppressed by the cooldown, a wake that crossed a sleep between the intent check and the
 * stop, a worker that died during startup after a clean wake. Review found three of these,
 * and chasing each individually is a losing game — the honest answer is that no handshake between
 * Redis and the Fly API can be made atomic.
 *
 * So this does not try. It states the invariant directly and enforces it on a timer: IF WORK IS
 * QUEUED, A WORKER MUST BE RUNNING. Any way that invariant gets violated — known race, unknown
 * race, operator error, a stop that landed after a resume — is repaired within one interval,
 * without anyone polling and without the caller doing anything.
 *
 * Cheap enough to be unconditional: one Redis count, and a Fly call only when work is actually
 * outstanding. It lives on the web machine because that one is always up by design.
 */
export function startWakeReconciler(
  queueDepth: () => Promise<number>,
  intervalMs: number
): NodeJS.Timeout | null {
  if (!machinesApiConfigured() || intervalMs <= 0) return null

  const timer = setInterval(async () => {
    try {
      if ((await queueDepth()) <= 0) return
      // Work outstanding. startWorkerMachines is a no-op when every worker is already live, so the
      // steady state costs one listing; it starts something only when the invariant is broken.
      const result = await startWorkerMachines()
      if (result.started > 0) {
        logEvent('worker_wake_reconciled', { started: result.started })
      }
    } catch (err) {
      logger.warn(
        { event: 'worker_reconcile_failed', error: err instanceof Error ? err.message : String(err) },
        'wake reconciler pass failed; will retry next interval'
      )
    }
  }, intervalMs)

  timer.unref?.()
  return timer
}
