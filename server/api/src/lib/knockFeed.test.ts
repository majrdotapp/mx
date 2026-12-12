import knock from 'src/lib/knock'

import { archiveProjectFeedEvents } from './knockFeed'

jest.mock('src/lib/knock', () => ({
  __esModule: true,
  default: {
    messages: { list: jest.fn(), batchSetStatus: jest.fn() },
  },
}))

const list = knock.messages.list as jest.Mock
const batchSetStatus = knock.messages.batchSetStatus as jest.Mock

const CUTOFF = '2026-08-01T00:00:00.000Z'

beforeEach(() => {
  jest.clearAllMocks()
  process.env.KNOCK_API_KEY = 'sk_test_unit'
})

describe('knockFeed.archiveProjectFeedEvents cutoff', () => {
  it('archives only messages inserted at or before `before`', async () => {
    // The re-import race: the queued archive runs after the song was recreated
    // under the same id, and a fresh publish has already produced a newer
    // What's New message. Only the pre-deletion messages may be swept.
    list.mockResolvedValueOnce({
      entries: [
        { id: 'old', inserted_at: '2026-07-31T23:59:59.000Z' },
        { id: 'new', inserted_at: '2026-08-01T00:00:01.000Z' },
      ],
      page_info: { after: null },
    })

    await archiveProjectFeedEvents({ songId: 's1', before: CUTOFF })

    expect(batchSetStatus).toHaveBeenCalledTimes(1)
    expect(batchSetStatus).toHaveBeenCalledWith(['old'], 'archived')
  })

  it('archives everything when no cutoff is given (plain deletes)', async () => {
    list.mockResolvedValueOnce({
      entries: [
        { id: 'a', inserted_at: '2026-07-31T00:00:00.000Z' },
        { id: 'b', inserted_at: '2026-08-02T00:00:00.000Z' },
      ],
      page_info: { after: null },
    })

    await archiveProjectFeedEvents({ postId: 'p1' })

    expect(batchSetStatus).toHaveBeenCalledWith(['a', 'b'], 'archived')
  })

  it('fails toward cleanup for a message with no inserted_at', async () => {
    // Only happens if the API shape changes; skipping it would silently strand
    // the message in the feed forever, so archive it (the pre-cutoff default).
    list.mockResolvedValueOnce({
      entries: [{ id: 'undated' }],
      page_info: { after: null },
    })

    await archiveProjectFeedEvents({ songId: 's1', before: CUTOFF })

    expect(batchSetStatus).toHaveBeenCalledWith(['undated'], 'archived')
  })

  it('propagates Knock failures so BullMQ retries', async () => {
    list.mockRejectedValueOnce(new Error('knock down'))

    await expect(
      archiveProjectFeedEvents({ songId: 's1', before: CUTOFF })
    ).rejects.toThrow('knock down')
    expect(batchSetStatus).not.toHaveBeenCalled()
  })
})
