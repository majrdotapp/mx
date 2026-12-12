// Module-scope TTL cache for near-static tables (products, client version
// rules). The API is a long-running process and the cached rows are tiny, so a
// plain in-memory value with a short TTL removes a Postgres round trip from
// hot read paths. Only use this where TTL-length staleness is harmless.
export const ttlCache = <T>(fetcher: () => Promise<T>, ttlMs = 60_000) => {
  let cached: { value: T; expiresAt: number } | null = null

  return {
    async get(): Promise<T> {
      if (cached && Date.now() < cached.expiresAt) {
        return cached.value
      }
      const value = await fetcher()
      cached = { value, expiresAt: Date.now() + ttlMs }
      return value
    },
    // Bust after a mutation so writers read their own writes immediately.
    clear() {
      cached = null
    },
  }
}
