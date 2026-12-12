/**
 * Worker idle-sleep — the half of scale-to-zero that decides when it is safe to stop.
 *
 * Every test here is really the same question: can this ever stop a machine that still has work?
 * That is the only failure mode with teeth. A sleep that fires too late costs a few cents; a
 * sleep that fires during an encode strands a customer's upload.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

const encodeQueueCounts = vi.hoisted(() => vi.fn())
const stopSelf = vi.hoisted(() => vi.fn(async () => 'stopped' as string))
const readSelfState = vi.hoisted(() => vi.fn(async () => 'started' as string | null))

const markSleepIntent = vi.hoisted(() => vi.fn(async () => {}))
const sleepIntentHolds = vi.hoisted(() => vi.fn(async () => true))
vi.mock('../src/queue', () => ({
  createWorkerConnection: () => ({}),
  encodeQueueCounts,
  markSleepIntent,
  sleepIntentHolds,
  clearSleepIntent: vi.fn(async () => {}),
}))
vi.mock('../src/flyMachines', () => ({ stopSelf, readSelfState, startWorkerMachines: vi.fn() }))
vi.mock('../src/callback', () => ({
  sendCallback: vi.fn(),
  CallbackRejectedError: class extends Error {},
  CallbackBlockedError: class extends Error {},
}))
vi.mock('../src/snapshot', () => ({ writeManagedSnapshot: vi.fn() }))
vi.mock('../src/reservation', () => ({ extendReservationToAtLeast: vi.fn() }))
vi.mock('../src/encoders', () => ({ selectEncoder: vi.fn() }))
vi.mock('../src/sentry', () => ({ captureException: vi.fn(), initSentry: vi.fn() }))
vi.mock('bullmq', () => ({
  Worker: class {
    on() {
      return this
    }
    close() {
      return Promise.resolve()
    }
  },
  Queue: class {},
}))

const IDLE_MS = 60_000
const POLL_MS = 10_000

const SAVED = {
  stop: process.env.WORKER_IDLE_STOP_MS,
  poll: process.env.WORKER_IDLE_POLL_MS,
}

/** Load worker.ts with the idle knobs in place (config reads env at module load). */
async function loadWorker(idleStopMs: number) {
  process.env.WORKER_IDLE_STOP_MS = String(idleStopMs)
  process.env.WORKER_IDLE_POLL_MS = String(POLL_MS)
  vi.resetModules()
  return import('../src/worker')
}

const IDLE = { waiting: 0, active: 0, delayed: 0, paused: 0 }
const fakeWorker = () =>
  ({
    close: vi.fn(async () => {}),
    pause: vi.fn(async () => {}),
    resume: vi.fn(() => {}),
  }) as never

beforeEach(() => {
  vi.useFakeTimers()
  encodeQueueCounts.mockReset()
  stopSelf.mockClear()
  stopSelf.mockResolvedValue('stopped')
  readSelfState.mockClear()
  readSelfState.mockResolvedValue('started')
  markSleepIntent.mockClear()
  sleepIntentHolds.mockClear()
  sleepIntentHolds.mockResolvedValue(true)
})
afterEach(() => {
  vi.useRealTimers()
  if (SAVED.stop === undefined) delete process.env.WORKER_IDLE_STOP_MS
  else process.env.WORKER_IDLE_STOP_MS = SAVED.stop
  if (SAVED.poll === undefined) delete process.env.WORKER_IDLE_POLL_MS
  else process.env.WORKER_IDLE_POLL_MS = SAVED.poll
})

/** Advance fake time while letting the loop's awaits settle between ticks. */
async function tick(ms: number) {
  await vi.advanceTimersByTimeAsync(ms)
}

describe('startIdleSleep — disabled by default', () => {
  it('returns null and schedules nothing when idleStopMs is 0', async () => {
    const { startIdleSleep } = await loadWorker(0)

    expect(startIdleSleep(fakeWorker())).toBeNull()

    await tick(IDLE_MS * 10)
    expect(encodeQueueCounts).not.toHaveBeenCalled()
    expect(stopSelf).not.toHaveBeenCalled()
  })
})

describe('startIdleSleep — never sleeps on outstanding work', () => {
  it('does not stop while a job is active, however long it runs', async () => {
    encodeQueueCounts.mockResolvedValue({ ...IDLE, active: 1 })
    const { startIdleSleep } = await loadWorker(IDLE_MS)
    startIdleSleep(fakeWorker())

    // A 4K encode can outlast the idle window many times over. Connection-based autostop is
    // exactly what would kill this job; the counts read is what saves it.
    await tick(IDLE_MS * 6)
    expect(stopSelf).not.toHaveBeenCalled()
  })

  it.each([
    ['waiting', { ...IDLE, waiting: 1 }],
    ['delayed', { ...IDLE, delayed: 1 }],
    ['paused', { ...IDLE, paused: 1 }],
  ])('does not stop while a job is %s', async (_label, counts) => {
    encodeQueueCounts.mockResolvedValue(counts)
    const { startIdleSleep } = await loadWorker(IDLE_MS)
    startIdleSleep(fakeWorker())

    await tick(IDLE_MS * 3)
    expect(stopSelf).not.toHaveBeenCalled()
  })

  it('requires the idle window to be CONTINUOUS, not merely sampled', async () => {
    // Idle, idle, then one job appears, then idle again. A naive "was it idle N ago?" check would
    // sleep straight through the job that landed in the middle.
    encodeQueueCounts
      .mockResolvedValueOnce(IDLE)
      .mockResolvedValueOnce(IDLE)
      .mockResolvedValueOnce({ ...IDLE, waiting: 1 })
      .mockResolvedValue(IDLE)
    const { startIdleSleep } = await loadWorker(IDLE_MS)
    startIdleSleep(fakeWorker())

    // Enough ticks that an uninterrupted run would have slept by now.
    await tick(POLL_MS * 6)
    expect(stopSelf).not.toHaveBeenCalled()
  })

  it('stays awake when the counts read fails, rather than reading the error as empty', async () => {
    encodeQueueCounts.mockRejectedValue(new Error('redis down'))
    const { startIdleSleep } = await loadWorker(IDLE_MS)
    startIdleSleep(fakeWorker())

    // A Redis blip must never be mistaken for a drained queue — that is the one error here that
    // could stop a machine with work outstanding.
    await tick(IDLE_MS * 4)
    expect(stopSelf).not.toHaveBeenCalled()
  })
})

describe('startIdleSleep — sleeps once genuinely drained', () => {
  it('closes the worker before stopping the machine', async () => {
    encodeQueueCounts.mockResolvedValue(IDLE)
    const worker = fakeWorker() as unknown as {
      close: ReturnType<typeof vi.fn>
      pause: ReturnType<typeof vi.fn>
    }
    const { startIdleSleep } = await loadWorker(IDLE_MS)
    startIdleSleep(worker as never)

    await tick(IDLE_MS + POLL_MS * 2)

    expect(stopSelf).toHaveBeenCalledTimes(1)
    // Ordering matters: stop reserving jobs BEFORE asking Fly to halt the machine. pause() rather
    // than close() so every abort path below can still resume.
    expect(worker.pause).toHaveBeenCalled()
    expect(worker.pause.mock.invocationCallOrder[0]).toBeLessThan(
      stopSelf.mock.invocationCallOrder[0]
    )
  })

  it('stops exactly once, even as further ticks would have fired', async () => {
    encodeQueueCounts.mockResolvedValue(IDLE)
    const { startIdleSleep } = await loadWorker(IDLE_MS)
    startIdleSleep(fakeWorker())

    await tick(IDLE_MS * 5)
    expect(stopSelf).toHaveBeenCalledTimes(1)
  })

  it('aborts and RESUMES when the Fly stop fails, so the machine keeps consuming', async () => {
    // The failure: a terminal close() here left the machine `started` but
    // consuming nothing, and a wake sees `started` as live and issues no start — so nothing on
    // earth would recover it. pause()/resume() makes the whole sequence reversible.
    encodeQueueCounts.mockResolvedValue(IDLE)
    stopSelf.mockResolvedValue('failed')
    const worker = fakeWorker() as unknown as {
      resume: ReturnType<typeof vi.fn>
      close: ReturnType<typeof vi.fn>
    }
    const { startIdleSleep } = await loadWorker(IDLE_MS)
    startIdleSleep(worker as never)

    await tick(IDLE_MS + POLL_MS * 2)

    expect(stopSelf).toHaveBeenCalled()
    expect(worker.resume).toHaveBeenCalled()
    expect(worker.close).not.toHaveBeenCalled()
  })

  it('aborts when a job arrives between the last count read and the pause', async () => {
    // The enqueue race: that job's wake saw us `started` and issued no start, so stopping now
    // would strand it. The post-pause re-read is what catches it.
    let call = 0
    encodeQueueCounts.mockImplementation(async () => {
      call += 1
      // idle until the sequence commits, then non-empty on the post-pause re-read
      return call >= 8 ? { ...IDLE, waiting: 1 } : IDLE
    })
    const worker = fakeWorker() as unknown as { resume: ReturnType<typeof vi.fn> }
    const { startIdleSleep } = await loadWorker(IDLE_MS)
    startIdleSleep(worker as never)

    await tick(IDLE_MS + POLL_MS * 3)

    expect(stopSelf).not.toHaveBeenCalled()
    expect(worker.resume).toHaveBeenCalled()
  })

  it('aborts when a wake cleared the sleep intent while we were committing', async () => {
    encodeQueueCounts.mockResolvedValue(IDLE)
    sleepIntentHolds.mockResolvedValue(false)
    const worker = fakeWorker() as unknown as { resume: ReturnType<typeof vi.fn> }
    const { startIdleSleep } = await loadWorker(IDLE_MS)
    startIdleSleep(worker as never)

    await tick(IDLE_MS + POLL_MS * 2)

    expect(markSleepIntent).toHaveBeenCalled()
    expect(stopSelf).not.toHaveBeenCalled()
    expect(worker.resume).toHaveBeenCalled()
  })

  it('drains terminal side effects before the machine is stopped', async () => {
    // worker.close()/pause() waits for the PROCESSOR only. Metering, snapshots and FAILED
    // callbacks run in untracked listeners, and Fly halting the machine mid-flight loses them
    // permanently — they are never retried.
    encodeQueueCounts.mockResolvedValue(IDLE)
    const drain = vi.fn(async () => {})
    const { startIdleSleep } = await loadWorker(IDLE_MS)
    startIdleSleep(fakeWorker(), drain)

    await tick(IDLE_MS + POLL_MS * 2)

    expect(drain).toHaveBeenCalled()
    expect(drain.mock.invocationCallOrder[0]).toBeLessThan(stopSelf.mock.invocationCallOrder[0])
  })

  it('stays DOWN when an indeterminate stop turns out to have landed', async () => {
    // No response seen, but Fly did execute the stop. Resuming would put the worker back to
    // reserving jobs on a machine that is already going away.
    encodeQueueCounts.mockResolvedValue(IDLE)
    stopSelf.mockResolvedValue('indeterminate')
    readSelfState.mockResolvedValue('stopping')
    const worker = fakeWorker() as unknown as {
      resume: ReturnType<typeof vi.fn>
      close: ReturnType<typeof vi.fn>
    }
    const { startIdleSleep } = await loadWorker(IDLE_MS)
    startIdleSleep(worker as never)

    await tick(IDLE_MS + POLL_MS * 2)

    expect(readSelfState).toHaveBeenCalled()
    expect(worker.resume).not.toHaveBeenCalled()
    expect(worker.close).toHaveBeenCalled()
  })

  it('resumes only after the machine holds `started` for the whole settle window', async () => {
    encodeQueueCounts.mockResolvedValue(IDLE)
    stopSelf.mockResolvedValue('indeterminate')
    readSelfState.mockResolvedValue('started')
    const worker = fakeWorker() as unknown as { resume: ReturnType<typeof vi.fn> }
    const { startIdleSleep } = await loadWorker(IDLE_MS)
    startIdleSleep(worker as never)

    await tick(IDLE_MS + POLL_MS * 2)

    expect(worker.resume).toHaveBeenCalled()
  })

  it('RESUMES rather than closing when Fly state is unreadable', async () => {
    // An unreadable API is not evidence about the
    // machine. If the stop never landed and we close anyway, the machine stays `started`, so every
    // wake AND the reconciler read it as live, issue no /start, and consumption never returns —
    // a permanent wedge. Resuming risks at most one interrupted encode, which BullMQ's
    // stalled-job recovery re-queues. Never trade recoverable for permanent.
    encodeQueueCounts.mockResolvedValue(IDLE)
    stopSelf.mockResolvedValue('indeterminate')
    readSelfState.mockResolvedValue(null)
    const worker = fakeWorker() as unknown as {
      resume: ReturnType<typeof vi.fn>
      close: ReturnType<typeof vi.fn>
    }
    const { startIdleSleep } = await loadWorker(IDLE_MS)
    startIdleSleep(worker as never)

    await tick(IDLE_MS + POLL_MS * 4)

    expect(worker.close).not.toHaveBeenCalled()
    expect(worker.resume).toHaveBeenCalled()
  })

  it('tolerates a transient read failure and still concludes from a later good read', async () => {
    // One failed poll must not decide anything on its own — the window is there to be used.
    encodeQueueCounts.mockResolvedValue(IDLE)
    stopSelf.mockResolvedValue('indeterminate')
    readSelfState
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce('started')
      .mockResolvedValue('stopped')
    const worker = fakeWorker() as unknown as {
      resume: ReturnType<typeof vi.fn>
      close: ReturnType<typeof vi.fn>
    }
    const { startIdleSleep } = await loadWorker(IDLE_MS)
    startIdleSleep(worker as never)

    await tick(IDLE_MS + POLL_MS * 4)

    // Positive proof arrived on the third read, so closing is correct here.
    expect(worker.close).toHaveBeenCalled()
    expect(worker.resume).not.toHaveBeenCalled()
  })

  it.each([['starting'], ['replacing'], ['created']])(
    'does NOT treat %s as departing — those are live-or-becoming-live',
    async (state) => {
      // `!== started` was too loose. flyMachines itself treats starting/replacing
      // as LIVE, so closing on them means the machine settles back to `started` with no consumer
      // and every wake + the reconciler read it as live — jobs strand forever.
      encodeQueueCounts.mockResolvedValue(IDLE)
      stopSelf.mockResolvedValue('indeterminate')
      readSelfState.mockResolvedValue(state)
      const worker = fakeWorker() as unknown as {
        resume: ReturnType<typeof vi.fn>
        close: ReturnType<typeof vi.fn>
      }
      const { startIdleSleep } = await loadWorker(IDLE_MS)
      startIdleSleep(worker as never)

      await tick(IDLE_MS + POLL_MS * 4)

      expect(worker.close).not.toHaveBeenCalled()
      expect(worker.resume).toHaveBeenCalled()
    }
  )

  it.each([['stopping'], ['stopped'], ['suspended'], ['destroyed']])(
    'treats %s as positive proof the machine is departing',
    async (state) => {
      encodeQueueCounts.mockResolvedValue(IDLE)
      stopSelf.mockResolvedValue('indeterminate')
      readSelfState.mockResolvedValue(state)
      const worker = fakeWorker() as unknown as {
        resume: ReturnType<typeof vi.fn>
        close: ReturnType<typeof vi.fn>
      }
      const { startIdleSleep } = await loadWorker(IDLE_MS)
      startIdleSleep(worker as never)

      await tick(IDLE_MS + POLL_MS * 4)

      expect(worker.close).toHaveBeenCalled()
      expect(worker.resume).not.toHaveBeenCalled()
    }
  )

  it('never runs two shutdown sequences concurrently, even with a slow counts read', async () => {
    // SetInterval does not wait for an async callback, so a poll shorter than a
    // slow encodeQueueCounts() overlapped two ticks. Both reached the shutdown sequence, and their
    // competing sleep-intent tokens made one abort+resume while the other called stopSelf() — a
    // newly reserved encode killed by the stop. The guard is now claimed before the first await.
    let inFlight = 0
    let maxConcurrent = 0
    encodeQueueCounts.mockImplementation(async () => {
      inFlight += 1
      maxConcurrent = Math.max(maxConcurrent, inFlight)
      // Deliberately far slower than the poll interval.
      await new Promise((r) => setTimeout(r, POLL_MS * 3))
      inFlight -= 1
      return IDLE
    })
    const { startIdleSleep } = await loadWorker(IDLE_MS)
    startIdleSleep(fakeWorker())

    await tick(IDLE_MS * 3)

    expect(maxConcurrent).toBe(1)
    expect(stopSelf.mock.calls.length).toBeLessThanOrEqual(1)
  })

  it('resumes the worker if the sequence throws after pausing', async () => {
    // The pause must never outlive a failure — a paused worker consumes nothing and looks healthy.
    const worker = fakeWorker() as unknown as {
      resume: ReturnType<typeof vi.fn>
      pause: ReturnType<typeof vi.fn>
    }
    // Idle until the sequence commits and pauses; the first POST-pause read then throws.
    encodeQueueCounts.mockImplementation(async () => {
      if (worker.pause.mock.calls.length > 0) throw new Error('redis died mid-sequence')
      return IDLE
    })
    const { startIdleSleep } = await loadWorker(IDLE_MS)
    startIdleSleep(worker as never)

    await tick(IDLE_MS + POLL_MS * 3)

    expect(worker.pause).toHaveBeenCalled()
    expect(worker.resume).toHaveBeenCalled()
    expect(stopSelf).not.toHaveBeenCalled()
  })

  it('never keeps the worker paused past the settle window, however slow the reads', async () => {
    // FLY_API_TIMEOUT_MS and WORKER_STOP_SETTLE_MS are independent knobs, so a slow
    // read could hold the pause far past the window. A paused worker consumes nothing while wakes
    // and the reconciler both see a live machine and cannot resume it.
    encodeQueueCounts.mockResolvedValue(IDLE)
    stopSelf.mockResolvedValue('indeterminate')
    // Each read burns most of the default 10s settle window on its own.
    readSelfState.mockImplementation(async () => {
      await new Promise((r) => setTimeout(r, 4_000))
      return 'started'
    })
    const worker = fakeWorker() as unknown as { resume: ReturnType<typeof vi.fn> }
    const { startIdleSleep } = await loadWorker(IDLE_MS)
    startIdleSleep(worker as never)

    // Idle window + settle window + slack. If reads were unbounded this would still be paused.
    await tick(IDLE_MS + 30_000)

    expect(worker.resume).toHaveBeenCalled()
  })

  it('passes the remaining settle budget down to each state read', async () => {
    encodeQueueCounts.mockResolvedValue(IDLE)
    stopSelf.mockResolvedValue('indeterminate')
    readSelfState.mockResolvedValue('started')
    const { startIdleSleep } = await loadWorker(IDLE_MS)
    startIdleSleep(fakeWorker())

    await tick(IDLE_MS + 30_000)

    // Never called bare — every read carries an explicit, shrinking deadline.
    expect(readSelfState).toHaveBeenCalled()
    for (const call of readSelfState.mock.calls) {
      expect(typeof call[0]).toBe('number')
      expect(call[0]).toBeGreaterThan(0)
    }
  })

  it('only ever closes on POSITIVE proof the machine is departing', async () => {
    // The invariant: close() is the one irreversible action, so it needs evidence,
    // not the absence of evidence.
    encodeQueueCounts.mockResolvedValue(IDLE)
    stopSelf.mockResolvedValue('indeterminate')
    readSelfState.mockResolvedValue('started')
    const worker = fakeWorker() as unknown as { close: ReturnType<typeof vi.fn> }
    const { startIdleSleep } = await loadWorker(IDLE_MS)
    startIdleSleep(worker as never)

    await tick(IDLE_MS + POLL_MS * 4)

    expect(worker.close).not.toHaveBeenCalled()
  })

  it('stays DOWN when a pending stop lands partway through the settle window', async () => {
    // The round-3 finding: one immediate read can still say `started` because Fly has not moved
    // the machine yet. Watching until it settles is what catches the late transition.
    encodeQueueCounts.mockResolvedValue(IDLE)
    stopSelf.mockResolvedValue('indeterminate')
    readSelfState
      .mockResolvedValueOnce('started')
      .mockResolvedValueOnce('started')
      .mockResolvedValue('stopping')
    const worker = fakeWorker() as unknown as {
      resume: ReturnType<typeof vi.fn>
      close: ReturnType<typeof vi.fn>
    }
    const { startIdleSleep } = await loadWorker(IDLE_MS)
    startIdleSleep(worker as never)

    await tick(IDLE_MS + POLL_MS * 4)

    expect(readSelfState.mock.calls.length).toBeGreaterThan(1)
    expect(worker.resume).not.toHaveBeenCalled()
    expect(worker.close).toHaveBeenCalled()
  })

  it('does not stop before the full idle window has elapsed', async () => {
    encodeQueueCounts.mockResolvedValue(IDLE)
    const { startIdleSleep } = await loadWorker(IDLE_MS)
    startIdleSleep(fakeWorker())

    await tick(IDLE_MS - POLL_MS)
    expect(stopSelf).not.toHaveBeenCalled()
  })
})
