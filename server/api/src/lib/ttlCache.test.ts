import { ttlCache } from './ttlCache'

describe('ttlCache', () => {
  it('fetches once and serves repeat reads within the TTL', async () => {
    const fetcher = jest.fn().mockResolvedValue(['row'])
    const cache = ttlCache(fetcher, 60_000)

    expect(await cache.get()).toEqual(['row'])
    expect(await cache.get()).toEqual(['row'])
    expect(fetcher).toHaveBeenCalledTimes(1)
  })

  it('refetches once the TTL has elapsed', async () => {
    // A zero TTL means every entry is already expired on the next read — the
    // expiry comparison itself, without mocking the clock.
    const fetcher = jest
      .fn()
      .mockResolvedValueOnce(['old'])
      .mockResolvedValueOnce(['new'])
    const cache = ttlCache(fetcher, 0)

    expect(await cache.get()).toEqual(['old'])
    expect(await cache.get()).toEqual(['new'])
    expect(fetcher).toHaveBeenCalledTimes(2)
  })

  it('clear() forces the next get to refetch', async () => {
    const fetcher = jest
      .fn()
      .mockResolvedValueOnce(['old'])
      .mockResolvedValueOnce(['new'])
    const cache = ttlCache(fetcher, 60_000)

    expect(await cache.get()).toEqual(['old'])
    cache.clear()
    expect(await cache.get()).toEqual(['new'])
    expect(fetcher).toHaveBeenCalledTimes(2)
  })
})
