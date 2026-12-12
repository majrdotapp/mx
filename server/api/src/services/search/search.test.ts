import { db } from 'src/lib/db'
import Sentry from 'src/lib/sentry'

import { _resetSearchIndexCache, search } from './search'

// Mock the db so we can assert how often the collection is loaded.
// A real DB is unnecessary — we only care about cache behavior and shape.
jest.mock('src/lib/db', () => ({
  db: {
    song: {
      findMany: jest.fn(),
    },
  },
}))

jest.mock('src/lib/sentry', () => ({
  __esModule: true,
  default: { captureException: jest.fn() },
}))

const findMany = db.song.findMany as jest.Mock
const captureException = Sentry.captureException as jest.Mock

const SONGS = [
  {
    id: 'song-1',
    title: 'Golden Hour',
    artist: { id: 'artist-1', name: 'Ava Lane' },
  },
  {
    id: 'song-2',
    title: 'Midnight Run',
    artist: { id: 'artist-2', name: 'The Marlows' },
  },
]

// Songs and artists are soft-deleted now, so a deleted song — or every song
// under a deleted artist — would sit in the public index until someone noticed,
// linking to a route that returns nothing.
describe('search index query', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    _resetSearchIndexCache()
    findMany.mockResolvedValue(SONGS)
  })

  it('asks only for live songs belonging to live artists', async () => {
    await search({ query: 'golden' })

    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          releasedAt: { not: null },
          deletedAt: null,
          artist: { deletedAt: null },
        }),
      })
    )
  })
})

describe('search', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    _resetSearchIndexCache()
    findMany.mockResolvedValue(SONGS)
  })

  it('returns ranked results in the expected shape', async () => {
    const results = await search({ query: 'golden', n: 5 })

    expect(results).toEqual([
      {
        rank: 1,
        label: 'Golden Hour by Ava Lane',
        songId: 'song-1',
        songTitle: 'Golden Hour',
        artistId: 'artist-1',
        artistName: 'Ava Lane',
      },
    ])
  })

  it('builds the index once and reuses it across requests', async () => {
    await search({ query: 'golden', n: 5 })
    await search({ query: 'midnight', n: 5 })
    await search({ query: 'marlows', n: 5 })

    expect(findMany).toHaveBeenCalledTimes(1)
  })

  it('shares one rebuild between concurrent requests', async () => {
    await Promise.all([
      search({ query: 'golden', n: 5 }),
      search({ query: 'midnight', n: 5 }),
    ])

    expect(findMany).toHaveBeenCalledTimes(1)
  })

  it('rebuilds after the TTL expires', async () => {
    let clock = 0
    _resetSearchIndexCache(() => clock)

    await search({ query: 'golden', n: 5 })
    clock = 61_000
    await search({ query: 'golden', n: 5 })

    expect(findMany).toHaveBeenCalledTimes(2)
  })

  it('serves the stale index without waiting when a rebuild fails', async () => {
    let clock = 0
    _resetSearchIndexCache(() => clock)

    await search({ query: 'golden', n: 5 })
    clock = 61_000
    findMany.mockRejectedValueOnce(new Error('db down'))

    const results = await search({ query: 'golden', n: 5 })

    expect(results).toHaveLength(1)
    expect(results[0]).toMatchObject({ songId: 'song-1' })

    // The failed rebuild is reported from a background catch that settles
    // after the stale result is returned — flush it before asserting.
    await new Promise((resolve) => setImmediate(resolve))
    expect(captureException).toHaveBeenCalledTimes(1)
  })

  it('does not double-report a cold-start build failure', async () => {
    findMany.mockRejectedValueOnce(new Error('db down'))

    // The caller awaits the build on cold start, so the error reaches the
    // GraphQL handler (which reports it) — the background catch must not
    // report it a second time.
    await expect(search({ query: 'golden', n: 5 })).rejects.toThrow('db down')
    expect(captureException).not.toHaveBeenCalled()
  })

  it('backs off database retries after a failed rebuild', async () => {
    let clock = 0
    _resetSearchIndexCache(() => clock)

    await search({ query: 'golden', n: 5 })
    expect(findMany).toHaveBeenCalledTimes(1)

    clock = 61_000
    findMany.mockRejectedValueOnce(new Error('db down'))
    await search({ query: 'golden', n: 5 })
    // Let the failed background rebuild settle so the backoff is recorded.
    await new Promise((resolve) => setImmediate(resolve))
    expect(findMany).toHaveBeenCalledTimes(2)

    // Within the backoff window: serve stale, do not touch the database.
    clock = 62_000
    const stale = await search({ query: 'golden', n: 5 })
    expect(stale).toHaveLength(1)
    expect(findMany).toHaveBeenCalledTimes(2)

    // After the backoff window: retry the rebuild.
    clock = 67_000
    await search({ query: 'golden', n: 5 })
    expect(findMany).toHaveBeenCalledTimes(3)
  })

  it('caps the result count server-side', async () => {
    const many = Array.from({ length: 40 }, (_, i) => ({
      id: `song-${i}`,
      title: `Common Song ${i}`,
      artist: { id: `artist-${i}`, name: `Artist ${i}` },
    }))
    findMany.mockResolvedValue(many)

    const uncapped = await search({ query: 'common song' })
    const huge = await search({ query: 'common song', n: 999 })

    expect(uncapped.length).toBeLessThanOrEqual(25)
    expect(huge.length).toBeLessThanOrEqual(25)
  })
})
