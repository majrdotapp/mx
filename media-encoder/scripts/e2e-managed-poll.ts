/**
 * Durability probe (fresh process) for the managed-storage E2E. A brand-new OS process — its own
 * BullMQ Redis connection, zero shared memory with the worker or the enqueuing server — reloads
 * the job from Redis and re-enriches it, then prints the JobResponse as JSON. The parent E2E uses
 * this to prove the terminal manifest + managedDestination survive a process restart: they live in
 * Redis (persisted by the worker via job.updateData), not in any server's memory.
 *
 * Env (Redis/S3/scratch) is inherited from the parent, which sets it before spawning.
 *
 *   tsx scripts/e2e-managed-poll.ts <account> <product> <jobId>
 */

async function main(): Promise<void> {
  const [account, product, jobId] = process.argv.slice(2)
  if (!account || !product || !jobId) {
    process.stderr.write('usage: e2e-managed-poll.ts <account> <product> <jobId>\n')
    process.exit(2)
  }
  // Imported here (not at top) so config reads the inherited env first.
  const { getEncodingJob } = await import('../src/operations')
  const { encodeQueue } = await import('../src/queue')
  const { closeSnapshotConnection } = await import('../src/snapshot')
  const { closeReservationConnection } = await import('../src/reservation')
  const result = await getEncodingJob({ identity: { account, product } }, jobId)
  await closeSnapshotConnection()
  await closeReservationConnection()
  await encodeQueue.close()
  process.stdout.write(JSON.stringify(result))
  process.exit(result.ok ? 0 : 1)
}

main().catch((err) => {
  process.stderr.write(err instanceof Error ? (err.stack ?? err.message) : String(err))
  process.exit(2)
})
