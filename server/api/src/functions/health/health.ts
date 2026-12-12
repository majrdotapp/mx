import type { APIGatewayEvent, Context } from 'aws-lambda'

/**
 * Liveness probe for a platform HTTP health check (point it at /health).
 *
 * Why this exists: the previous check was TCP-only, and a TCP accept succeeds
 * even when the Node event loop is wedged — a hung process looked healthy.
 * This handler only responds after the event loop has actually run JS, so a
 * wedged process fails the check and Fly restarts the machine.
 *
 * Deliberately does NOT touch the database or any downstream: a Postgres or
 * pooler outage should surface as request errors and Sentry events, not as
 * Fly restart-looping otherwise-healthy Node processes.
 *
 * Also deliberately a dedicated function rather than the GraphQL endpoint:
 * the graphql handler fronts a per-IP rate limiter, and Fly's checks all
 * arrive from the local proxy — a throttled health check would read as a dead
 * machine.
 */
export const handler = async (_event: APIGatewayEvent, _context: Context) => {
  return {
    statusCode: 200,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ status: 'ok' }),
  }
}
