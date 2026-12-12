/**
 * Bounded-concurrency map. Runs at most `limit` invocations of `fn` at once so a job with
 * many units of work (thousands of HLS segments to upload, several renditions to encode)
 * doesn't open every stream / spawn every ffmpeg at once and exhaust FDs, memory, or CPU.
 *
 * Fail-fast: once any invocation rejects, no NEW items are started (in-flight ones finish),
 * and the first error propagates. Shared by storage uploads and the rendition encoder.
 */
export async function mapLimit<T, R>(
  items: T[],
  limit: number,
  fn: (item: T, index: number) => Promise<R>
): Promise<R[]> {
  const results = new Array<R>(items.length)
  let next = 0
  let failed = false
  const run = async (): Promise<void> => {
    while (next < items.length && !failed) {
      const idx = next++
      try {
        results[idx] = await fn(items[idx], idx)
      } catch (err) {
        failed = true // stop pulling new work; let siblings drain and surface the error
        throw err
      }
    }
  }
  await Promise.all(
    Array.from({ length: Math.max(1, Math.min(limit, items.length)) }, run)
  )
  return results
}
