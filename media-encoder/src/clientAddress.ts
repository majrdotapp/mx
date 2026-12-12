/**
 * The caller's network address, for per-IP request limiting and any future
 * address-keyed decision. This is the SANCTIONED source — prefer it over `request.ip`.
 *
 * It deliberately returns TWO components rather than one string, because this service is
 * reachable two ways and NEITHER component is trustworthy on both paths:
 *
 *   PUBLIC  — the public hostname (dedicated public IPv6 + shared public IPv4) traverses
 *             Fly Proxy, which overwrites the address headers below.
 *   PRIVATE — http://media-encoding.internal:8080 is direct 6PN and BYPASSES the proxy entirely
 *             (stated in fly.toml), so nothing overwrites anything.
 *
 * Both paths terminate on the SAME listener (`internal_port = 8080`), and every header a proxied
 * request carries can also be typed by hand by a 6PN caller. There is therefore NO in-process
 * signal that proves a request came through the proxy. A single collapsed "the client IP" string
 * would have to guess, and guessing wrong is the whole vulnerability: a private caller sending
 * `Fly-Client-IP: 1.2.3.4` would pick its own limiter bucket at will.
 *
 * So the components are returned separately, with their trust stated, and the limiter combines
 * them (see "How a limiter must use this" below).
 *
 * HEADER TRUST, ESTABLISHED BY EXPERIMENT (2026-08-05, against Fly's own https://debug.fly.dev,
 * which echoes what the proxy delivered). Fly's public docs do not state the overwrite behaviour,
 * so it was measured rather than assumed:
 *
 *   Sent nothing              -> Fly-Client-Ip: <real client>
 *                                X-Forwarded-For: <real client>, <fly proxy>
 *
 *   Sent Fly-Client-IP: 1.2.3.4
 *        X-Forwarded-For: 9.9.9.9
 *                             -> Fly-Client-Ip: <real client>          ** 1.2.3.4 DISCARDED **
 *                                X-Forwarded-For: 9.9.9.9, <real client>, <fly proxy>
 *
 * Conclusions:
 *
 *   1. `Fly-Client-IP` is REPLACED by the proxy — on the PROXIED path only. On the private path
 *      there is no proxy to replace it, so it is fully caller-controlled there.
 *   2. `X-Forwarded-For` is APPENDED to. The attacker's value survives as the LEFTMOST entry, so
 *      the left of that list is attacker-controlled on both paths and is never read here.
 *
 * HOW A LIMITER MUST USE THIS — bound BOTH, not either:
 *
 *   - A ceiling per `peer`. The TCP peer cannot be forged by anyone, on either path. On the public
 *     path every request shares one peer (the proxy), so this is a whole-ingress ceiling and should
 *     be set high. On the private path it pins each sibling machine to its own bucket.
 *   - A finer limit per `forwarded` WITHIN a peer. On the public path this is the real per-client
 *     limit. On the private path a caller can forge `forwarded` and rotate freely — which buys them
 *     nothing, because the per-`peer` ceiling above still binds them.
 *
 * That pairing is what makes an unforgeable bound hold on both paths without needing to tell the
 * paths apart. Keying on `forwarded` alone would be exploitable from 6PN; keying on `peer` alone
 * would collapse the entire public internet into one bucket.
 */

import type { FastifyRequest } from 'fastify'

/**
 * Fastify's `request.ip` is NOT a source of caller address here — use clientAddress() below.
 *
 * Fastify 4 accepted a hop count for `trustProxy`, and this service passed 2, measured against the
 * real Fly X-Forwarded-For shape (`<real client>, <fly proxy>`):
 *
 *   trustProxy   normal XFF     forged XFF
 *   false        socket peer    socket peer      (every public caller identical)
 *   true         real client    ** FORGED **     (leftmost entry: attacker-controlled)
 *   1            fly proxy      fly proxy        (rightmost entry: Fly's own appended address)
 *   2            real client    real client      <- what this service used on Fastify 4
 *   3            real client    ** FORGED **     (reaches past the client into forged territory)
 *
 * Fastify 5 removed that whole mechanism. `lib/request.js` maps a numeric `trustProxy` to a trust
 * function returning false for every address — hop-count trust cannot validate the immediate peer,
 * so a direct caller could spoof X-Forwarded-* simply by supplying enough hops. The safe window
 * above was also only ever one value wide, and correct only while Fly appended exactly one hop —
 * an observed behaviour, never a documented contract.
 *
 * So `trustProxy` is no longer set (see server.ts) and `request.ip` is the socket peer. That costs
 * this service nothing, because request.ip is read nowhere in it. Do NOT restore hop counting as a
 * TrustProxyFunction: this service is reachable directly over 6PN, exactly the case Fastify 5
 * closed. The components below never depended on hop count and are unchanged.
 * Pinned by tests/clientAddress.test.ts.
 */

/** Header the Fly proxy overwrites on proxied requests (see the experiment above). Lowercase:
 *  Node normalises incoming header names, and `request.headers` is keyed lowercase. */
const FLY_CLIENT_IP = 'fly-client-ip'

export type ClientAddress = {
  /**
   * The TCP peer. UNFORGEABLE on both paths — it is the connection's source, not a header.
   * Public path: the Fly proxy (shared by every public caller). Private path: the sibling machine.
   * null only when the socket has no remote address (already closed).
   */
  peer: string | null
  /**
   * The proxy-stamped client address. TRUSTWORTHY ONLY ON THE PROXIED PATH — a 6PN caller can send
   * this header themselves and nothing overwrites it. Never use it as a sole limiter key; pair it
   * with `peer` as described in the module header. null when the header is absent or blank.
   */
  forwarded: string | null
}

/**
 * Resolve both address components. Never consults X-Forwarded-For: it is append-only, so its
 * attacker-supplied prefix cannot be told from a legitimate upstream hop by position alone.
 *
 * Both fields may be null. A caller that cannot key a request must give it its own shared bucket —
 * an unkeyable request must never become an unlimited one.
 */
export function clientAddress(request: FastifyRequest): ClientAddress {
  const header = request.headers[FLY_CLIENT_IP]
  // Node gives string | string[] | undefined. A duplicated header arrives as an array; on the
  // proxied path the proxy's value is appended last, so take the LAST — never the caller's.
  const raw = Array.isArray(header) ? header[header.length - 1] : header
  const forwarded = raw?.trim()

  return {
    peer: request.socket.remoteAddress ?? null,
    forwarded: forwarded ? forwarded : null,
  }
}
