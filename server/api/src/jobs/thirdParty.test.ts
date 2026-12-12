import { archiveProjectFeedEvents } from 'src/lib/knockFeed'
import { syncArtistContact } from 'src/services/contacts/contacts'
import { notifyProjectFeedEvent } from 'src/services/projectFeedEvents/projectFeedEvent'

import { processThirdPartyJob, runThirdPartyJob } from './thirdParty'

// Keep module load from touching Redis (bullmq/ioredis are only exercised by
// initWorker, which these tests never call).
jest.mock('bullmq', () => ({ Queue: jest.fn(), Worker: jest.fn() }))
jest.mock('ioredis', () => jest.fn(() => ({ on: jest.fn() })))

// The handlers own their behavior (and have their own tests); here we only
// verify the queue's dispatch — that each job name reaches its handler with
// its data, and that an unknown name FAILS the job instead of completing as a
// silent no-op.
jest.mock('src/lib/knockFeed', () => ({ archiveProjectFeedEvents: jest.fn() }))
jest.mock('src/services/contacts/contacts', () => ({
  syncArtistContact: jest.fn(),
}))
jest.mock('src/services/projectFeedEvents/projectFeedEvent', () => ({
  notifyProjectFeedEvent: jest.fn(),
}))
jest.mock('src/lib/logger', () => ({
  logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn() },
}))
jest.mock('src/lib/sentry', () => ({
  __esModule: true,
  default: { captureException: jest.fn() },
}))

beforeEach(() => jest.clearAllMocks())

describe('thirdParty.processThirdPartyJob', () => {
  it('routes archiveFeedEvents to the Knock archive', async () => {
    await processThirdPartyJob({
      name: 'archiveFeedEvents',
      data: { songId: 's1' },
    })
    expect(archiveProjectFeedEvents).toHaveBeenCalledWith({ songId: 's1' })
  })

  it('routes notifyProjectFeedEvent to the Knock trigger', async () => {
    await processThirdPartyJob({
      name: 'notifyProjectFeedEvent',
      data: { projectFeedEventId: 'e1' },
    })
    expect(notifyProjectFeedEvent).toHaveBeenCalledWith({
      projectFeedEventId: 'e1',
    })
  })

  it('routes syncArtistContact to the CRM sync', async () => {
    await processThirdPartyJob({
      name: 'syncArtistContact',
      data: { contactId: 'c1', artistName: 'Band', deepLink: 'https://x/y' },
    })
    expect(syncArtistContact).toHaveBeenCalledWith({
      contactId: 'c1',
      artistName: 'Band',
      deepLink: 'https://x/y',
    })
  })

  it('throws on an unknown job name (drifted enqueue site must be visible)', async () => {
    await expect(
      processThirdPartyJob({ name: 'nope', data: {} })
    ).rejects.toThrow('unknown third-party job: nope')
  })

  it('propagates a handler failure so BullMQ retries', async () => {
    ;(archiveProjectFeedEvents as jest.Mock).mockRejectedValueOnce(
      new Error('knock down')
    )
    await expect(
      processThirdPartyJob({ name: 'archiveFeedEvents', data: { postId: 'p' } })
    ).rejects.toThrow('knock down')
  })
})

describe('thirdParty.runThirdPartyJob (per-job timeout)', () => {
  it('passes a completing job through untouched', async () => {
    ;(archiveProjectFeedEvents as jest.Mock).mockResolvedValueOnce('done')
    await expect(
      runThirdPartyJob({ name: 'archiveFeedEvents', data: { postId: 'p' } })
    ).resolves.toEqual('done')
  })

  it('fails a hung job instead of wedging a worker slot forever', async () => {
    // A third party that accepts the connection and never responds — the
    // shared axios helper sets no request timeout, so only this race stands
    // between a dead socket and a permanently occupied worker slot.
    ;(archiveProjectFeedEvents as jest.Mock).mockImplementationOnce(
      () => new Promise(() => {})
    )
    await expect(
      runThirdPartyJob({ name: 'archiveFeedEvents', data: { postId: 'p' } }, 20)
    ).rejects.toThrow('timed out after 20ms')
  })
})
