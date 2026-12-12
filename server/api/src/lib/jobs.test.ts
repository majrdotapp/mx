import { Queue } from 'bullmq'

import Sentry from 'src/lib/sentry'

import { enqueueThirdPartyJob } from './jobs'

// No real Redis in tests: mock the queue and the connection. The contract
// under test is the enqueue seam itself — lazily constructed, and NEVER
// throwing into the mutation that calls it.
const mockAdd = jest.fn()
jest.mock('bullmq', () => ({
  Queue: jest.fn(() => ({ add: mockAdd })),
}))
jest.mock('ioredis', () => jest.fn(() => ({ on: jest.fn() })))
jest.mock('src/lib/logger', () => ({
  logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn() },
}))
jest.mock('src/lib/sentry', () => ({
  __esModule: true,
  default: { captureException: jest.fn() },
}))

const QueueMock = Queue as unknown as jest.Mock
const captureException = Sentry.captureException as jest.Mock

beforeEach(() => jest.clearAllMocks())

describe('jobs.enqueueThirdPartyJob', () => {
  // Runs first: the module-level import above must not have constructed the
  // queue (a service import must not open sockets); the first enqueue does,
  // and later enqueues share it.
  it('constructs the queue lazily, on the first enqueue only', async () => {
    mockAdd.mockResolvedValue({})
    expect(QueueMock).not.toHaveBeenCalled()

    await enqueueThirdPartyJob({
      name: 'archiveFeedEvents',
      data: { postId: 'p1' },
    })
    await enqueueThirdPartyJob({
      name: 'archiveFeedEvents',
      data: { trackId: 't1' },
    })

    expect(QueueMock).toHaveBeenCalledTimes(1)
  })

  it('adds the job by name and reports success', async () => {
    mockAdd.mockResolvedValueOnce({})

    const ok = await enqueueThirdPartyJob({
      name: 'archiveFeedEvents',
      data: { songId: 's1' },
    })

    expect(ok).toBe(true)
    expect(mockAdd).toHaveBeenCalledWith('archiveFeedEvents', { songId: 's1' })
  })

  it('gives up after the enqueue budget when Redis is black-holed', async () => {
    // A black-holed Redis (connection accepted, nothing answered) makes add()
    // hang rather than reject — the connection-level bounds alone would cost
    // several seconds. The race must cap the mutation's wait and report
    // failure, not hang the request.
    mockAdd.mockImplementationOnce(() => new Promise(() => {}))

    const ok = await enqueueThirdPartyJob({
      name: 'archiveFeedEvents',
      data: { songId: 's1' },
    })

    expect(ok).toBe(false)
    expect(captureException).toHaveBeenCalledTimes(1)
  })

  it('never throws when the enqueue fails — logs and captures instead', async () => {
    // A Redis outage must degrade to a lost background job, not a failed
    // mutation: the delete/signup/publish that enqueued it has already done
    // its DB work.
    mockAdd.mockRejectedValueOnce(new Error('redis down'))

    const ok = await enqueueThirdPartyJob({
      name: 'notifyProjectFeedEvent',
      data: { projectFeedEventId: 'e1' },
    })

    expect(ok).toBe(false)
    expect(captureException).toHaveBeenCalledTimes(1)
  })
})
