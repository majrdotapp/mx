/**
 * Egress guard for caller-supplied outbound URLs — currently the completion `callback.url`.
 *
 * The worker POSTs a signed completion callback to a URL the CALLER chose, from inside the Fly
 * private network. Without a guard that is an SSRF primitive: a per-product / MCP key holder (no
 * longer only first-party majr) could point the callback at an internal address — the
 * unauthenticated operator console, the key-map host, a link-local metadata endpoint — and have
 * the worker issue an authenticated, in-network POST on their behalf, or 30x an attacker-hosted
 * public URL to the same target.
 *
 * This module closes it with these rules:
 *   * scheme allowlist (http/https only);
 *   * resolve the host ONCE and refuse any address that is not public unicast — default-deny over
 *     the IANA special-purpose ranges (loopback, private, CGNAT, link-local incl. the
 *     169.254.169.254 cloud-metadata IP, ULA, and the IPv4-embedding IPv6 transition ranges that
 *     smuggle an internal v4 past a naive v6 check);
 *   * pin the connection to the exact vetted address(es) via a custom `lookup` on the request, so a
 *     DNS rebind cannot swap the address between the check and the connect (TOCTOU close).
 * Redirects are NOT followed (callback.ts delivers over `node:http(s).request`, which does not
 * follow 30x), so a redirect cannot walk the request to an unvetted host either.
 */

import { lookup as dnsLookup } from 'node:dns'
import { isIP } from 'node:net'
import type { LookupFunction } from 'node:net'
import { promisify } from 'node:util'

/** One resolved address: the literal + its IP family (4 or 6), as `dns.lookup(..., {all:true})` returns. */
export interface ResolvedAddress {
  address: string
  family: number
}

/** Resolve every A/AAAA for a host. Injected in tests; defaults to the real system resolver. */
export type LookupAllFn = (host: string) => Promise<ResolvedAddress[]>

const dnsLookupAll = promisify(dnsLookup)
const defaultLookupAll: LookupAllFn = (host) =>
  dnsLookupAll(host, { all: true }) as Promise<ResolvedAddress[]>

// --- IP classification -------------------------------------------------------------------------
//
// Node has no `ipaddress.is_global`, so we enumerate the non-public ranges explicitly and block
// on a match (an unparseable address is blocked too). The v6 transition ranges that embed an IPv4
// (IPv4-mapped, NAT64, 6to4, Teredo) are blocked WHOLESALE rather than unwrapped: a real host's
// getaddrinfo never returns those forms, so there is no legitimate target to lose, and blocking
// the whole range means the embedded (possibly-internal) v4 can never leak through.

const V4_BLOCKED: ReadonlyArray<readonly [string, number]> = [
  ['0.0.0.0', 8], // "this" network / unspecified
  ['10.0.0.0', 8], // RFC1918 private
  ['100.64.0.0', 10], // RFC6598 CGNAT / shared
  ['127.0.0.0', 8], // loopback
  ['169.254.0.0', 16], // link-local (incl. 169.254.169.254 cloud metadata)
  ['172.16.0.0', 12], // RFC1918 private
  ['192.0.0.0', 24], // IETF protocol assignments
  ['192.0.2.0', 24], // TEST-NET-1
  ['192.88.99.0', 24], // 6to4 relay anycast
  ['192.168.0.0', 16], // RFC1918 private
  ['198.18.0.0', 15], // benchmarking
  ['198.51.100.0', 24], // TEST-NET-2
  ['203.0.113.0', 24], // TEST-NET-3
  ['224.0.0.0', 4], // multicast
  ['240.0.0.0', 4], // reserved / future (incl. 255.255.255.255 broadcast)
]

// IPv6 policy is DEFAULT-DENY to the global-unicast block 2000::/3 (RFC 4291 §2.4): an address is
// public ONLY if it falls inside 2000::/3 AND outside the special-purpose carve-outs below. Every
// other prefix is denied WITHOUT enumeration — the unspecified/loopback ::/128 & ::1, IPv4-mapped
// ::ffff:0:0/96, NAT64 64:ff9b::/96, discard 100::/64, ULA fc00::/7 (Fly 6PN / .internal),
// link-local fe80::/10, multicast ff00::/8, and the entire 0000::/3, 4000::/2 (incl. SRv6 5f00::/16)
// and 8000::/1 halves — so a range we failed to list can never fail OPEN. This is the auditable
// equivalent of Python's `ipaddress.is_global` the seo guard relies on.
const V6_GLOBAL_UNICAST: readonly [string, number] = ['2000::', 3]

// Special-purpose prefixes that sit INSIDE 2000::/3 yet are not public callback endpoints, so they
// must be carved back out. (Everything non-public outside 2000::/3 is already denied by default.)
const V6_BLOCKED_WITHIN_GLOBAL: ReadonlyArray<readonly [string, number]> = [
  // The whole IETF Protocol Assignments allocation (RFC 2928) is reserved for protocol machinery,
  // not global-unicast callback endpoints. Block it WHOLESALE so every sub-block fails closed
  // without enumeration — Teredo 2001::/32, benchmarking 2001:2::/48, LISP EID 2001:5::/32, ORCHID
  // 2001:10::/28 + ORCHIDv2 2001:20::/28, 2001:100::/40, and any future sub-allocation. Real global
  // space (e.g. Google 2001:4860::/32) has 0x0200+ in the second hextet, sits outside /23, and stays
  // allowed.
  ['2001::', 23], // IETF Protocol Assignments — not globally reachable
  ['2001:db8::', 32], // documentation (2001:0db8, outside 2001::/23)
  ['2002::', 16], // 6to4 (embeds an IPv4)
  ['3fff::', 20], // documentation (RFC 9637)
]

/** Parse a dotted-quad to a 32-bit unsigned int, or null if it is not a well-formed IPv4. */
function ipv4ToInt(ip: string): number | null {
  const parts = ip.split('.')
  if (parts.length !== 4) return null
  let n = 0
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null
    const v = Number(part)
    if (v > 255) return null
    n = n * 256 + v
  }
  return n >>> 0
}

function v4InCidr(ip: number, net: string, bits: number): boolean {
  const netInt = ipv4ToInt(net)
  if (netInt === null) return false
  if (bits === 0) return true
  const mask = (~((1 << (32 - bits)) - 1)) >>> 0
  return (ip & mask) >>> 0 === (netInt & mask) >>> 0
}

const V6_FULL = (1n << 128n) - 1n

/** Parse an IPv6 literal (incl. `::` compression and an embedded IPv4 tail) to a 128-bit BigInt. */
function ipv6ToBigInt(input: string): bigint | null {
  let ip = input.split('%')[0] // strip any zone id
  // Fold an embedded IPv4 tail (e.g. ::ffff:1.2.3.4) into two hextets.
  if (ip.includes('.')) {
    const idx = ip.lastIndexOf(':')
    if (idx === -1) return null
    const v4 = ipv4ToInt(ip.slice(idx + 1))
    if (v4 === null) return null
    const hi = ((v4 >>> 16) & 0xffff).toString(16)
    const lo = (v4 & 0xffff).toString(16)
    ip = ip.slice(0, idx + 1) + hi + ':' + lo
  }
  const halves = ip.split('::')
  if (halves.length > 2) return null
  const toParts = (s: string): number[] | null => {
    if (s === '') return []
    const out: number[] = []
    for (const p of s.split(':')) {
      if (!/^[0-9a-fA-F]{1,4}$/.test(p)) return null
      out.push(parseInt(p, 16))
    }
    return out
  }
  let groups: number[]
  if (halves.length === 2) {
    const left = toParts(halves[0])
    const right = toParts(halves[1])
    if (left === null || right === null) return null
    const missing = 8 - left.length - right.length
    if (missing < 0) return null
    groups = [...left, ...new Array(missing).fill(0), ...right]
  } else {
    const all = toParts(halves[0])
    if (all === null) return null
    groups = all
  }
  if (groups.length !== 8) return null
  let n = 0n
  for (const g of groups) n = (n << 16n) | BigInt(g)
  return n
}

function v6InCidr(ip: bigint, net: string, bits: number): boolean {
  const netN = ipv6ToBigInt(net)
  if (netN === null) return false
  const low = bits === 0 ? V6_FULL : (1n << BigInt(128 - bits)) - 1n
  const mask = V6_FULL - low // top `bits` bits set
  return (ip & mask) === (netN & mask)
}

/**
 * True if `ip` must NOT be dialed — i.e. it is not a public unicast address. An address that does
 * not parse as a valid IPv4/IPv6 literal is blocked (fail closed).
 */
export function isBlockedIp(ip: string): boolean {
  const version = isIP(ip)
  if (version === 4) {
    const n = ipv4ToInt(ip)
    if (n === null) return true
    return V4_BLOCKED.some(([net, bits]) => v4InCidr(n, net, bits))
  }
  if (version === 6) {
    const n = ipv6ToBigInt(ip)
    if (n === null) return true
    // Default-deny: block anything outside global unicast, then anything inside it that is a
    // special-purpose carve-out. IPv4-mapped/NAT64/6to4/Teredo all fail closed (mapped/NAT64 fall
    // outside 2000::/3; 6to4/Teredo are explicit carve-outs).
    if (!v6InCidr(n, V6_GLOBAL_UNICAST[0], V6_GLOBAL_UNICAST[1])) return true
    return V6_BLOCKED_WITHIN_GLOBAL.some(([net, bits]) => v6InCidr(n, net, bits))
  }
  return true
}

// --- URL guard ---------------------------------------------------------------------------------

/** Strip the square brackets WHATWG `URL.hostname` wraps an IPv6 literal in; a no-op otherwise. */
function bareHost(hostname: string): string {
  return hostname.startsWith('[') && hostname.endsWith(']') ? hostname.slice(1, -1) : hostname
}

export type GuardResult =
  | { ok: true; host: string; addresses: ResolvedAddress[] }
  /** `definitive` = provably unsafe (bad scheme/host, or resolved to a blocked address). A
   *  non-definitive verdict is indeterminate (a transient DNS failure) — callers that want to fail
   *  open on a blip (the enqueue-time check) can, while the delivery path still fails closed. */
  | { ok: false; reason: string; definitive: boolean }

/**
 * Resolve `url`'s host and validate that EVERY resolved address is public. On success returns the
 * vetted addresses to pin the connection to — dialing exactly these (rather than re-resolving the
 * name at connect time) is what closes the DNS-rebinding/TOCTOU gap.
 *
 * `allowPrivate` skips the address check (CALLBACK_ALLOW_PRIVATE_NETWORK). It is for the local
 * Docker stack only, where the API runs on the host at a private address. The scheme check and the
 * connection pinning still apply.
 */
export async function resolveCallbackTarget(
  url: string,
  lookupAll: LookupAllFn = defaultLookupAll,
  allowPrivate = false
): Promise<GuardResult> {
  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    return { ok: false, reason: 'malformed url', definitive: true }
  }
  const scheme = parsed.protocol.toLowerCase()
  if (scheme !== 'http:' && scheme !== 'https:') {
    return { ok: false, reason: `scheme ${parsed.protocol} not allowed`, definitive: true }
  }
  // WHATWG `URL.hostname` keeps the brackets around an IPv6 literal ("[2606:4700:4700::1111]"), but
  // `dns.lookup` (and our classifier) need the bare literal, and Node's own urlToHttpOptions strips
  // them before dialing — so strip here to keep the guard's view aligned with the socket's. The
  // caller keeps the ORIGINAL bracketed URL for the request/Host/SNI (see callback.ts). For a bare
  // IP literal there is no DNS to rebind, so the pinned lookup is simply never consulted.
  const host = bareHost(parsed.hostname)
  if (!host) return { ok: false, reason: 'missing host', definitive: true }

  let resolved: ResolvedAddress[]
  try {
    resolved = await lookupAll(host)
  } catch (err) {
    // Indeterminate: a resolver blip must not permanently 400 a legitimate public callback at
    // enqueue. The delivery path treats any non-ok result as fail-closed.
    return { ok: false, reason: `dns failure: ${err instanceof Error ? err.message : String(err)}`, definitive: false }
  }
  if (resolved.length === 0) return { ok: false, reason: 'no addresses resolved', definitive: true }
  for (const addr of resolved) {
    if (!allowPrivate && isBlockedIp(addr.address)) {
      return { ok: false, reason: `blocked address ${addr.address}`, definitive: true }
    }
  }
  return { ok: true, host, addresses: resolved }
}

// --- Connection pinning ------------------------------------------------------------------------

// The callback shapes `net`/`tls` invoke a `lookup` with — the `dns.lookup` contract:
// `(host, options, callback)`, plus the older `(host, callback)` form.
type LookupCallback = (
  err: NodeJS.ErrnoException | null,
  address?: string | ResolvedAddress[],
  family?: number
) => void

/**
 * A `dns.lookup`-compatible resolver (the `lookup` option of `http(s).request` / `net.connect`) that
 * ignores the system resolver and returns ONLY the pre-vetted addresses — so the socket connects to
 * the address we validated, never one a rebind swapped in after the check. It refuses any host other
 * than the one vetted (belt-and-suspenders: `http(s).request` does not follow redirects, so the
 * connector is only ever asked for that single host). The hostname stays in the request URL, so TLS
 * SNI, certificate verification, and the Host header all keep using the real name.
 */
export function pinnedLookup(expectedHost: string, addresses: ResolvedAddress[]): LookupFunction {
  return ((host: string, options: unknown, callback?: unknown): void => {
    const cb = (typeof options === 'function' ? options : callback) as LookupCallback
    const opts = (typeof options === 'object' && options !== null ? options : {}) as {
      all?: boolean
      family?: number
    }
    if (host !== expectedHost) {
      cb(new Error(`egress guard: unexpected host ${host} (pinned to ${expectedHost})`))
      return
    }
    let pool = addresses
    if (opts.family === 4 || opts.family === 6) {
      const filtered = addresses.filter((a) => a.family === opts.family)
      if (filtered.length > 0) pool = filtered
    }
    if (opts.all) {
      cb(
        null,
        pool.map((a) => ({ address: a.address, family: a.family }))
      )
    } else {
      cb(null, pool[0].address, pool[0].family)
    }
  }) as unknown as LookupFunction
}
