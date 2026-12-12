import type { QueryResolvers } from 'types/graphql'

import type { ParsedClientVersion } from 'src/lib/clientVersion'
import {
  compareClientVersions,
  parseClientVersion,
} from 'src/lib/clientVersion'
import { db } from 'src/lib/db'
import { ttlCache } from 'src/lib/ttlCache'

// Version rules are a handful of near-static rows read on every app open.
// Cache the active set (all platforms — the table is tiny) for 60s and filter
// per request; no API mutation writes this table (rules are edited directly in
// the DB), and a new rule taking effect within a minute is harmless.
// Exported for tests.
export const activeRulesCache = ttlCache(() =>
  db.clientVersionRule.findMany({ where: { deletedAt: null } })
)

// Default-allow: a version is allowed unless an active rule says
// otherwise, so unknown future versions need no backend registration. A rule
// row with an unparseable version can never brick clients — it is skipped,
// not enforced.
export const clientVersionPolicy: QueryResolvers['clientVersionPolicy'] =
  async ({ platform, version }) => {
    const requested = parseClientVersion(version)

    if (!requested) {
      return { status: 'MALFORMED' }
    }

    const rules = (await activeRulesCache.get()).filter(
      (rule) => rule.platform === platform.toLowerCase()
    )

    for (const rule of rules) {
      if (rule.kind === 'BLOCKED_VERSION') {
        const blocked = rule.version ? parseClientVersion(rule.version) : null
        if (blocked && compareClientVersions(requested, blocked) === 0) {
          return { status: 'UPGRADE_REQUIRED', cause: 'BLOCKED_VERSION' }
        }
      }

      if (rule.kind === 'BLOCKED_RANGE') {
        const lower = rule.minVersion
          ? parseClientVersion(rule.minVersion)
          : null
        const upper = rule.maxVersion
          ? parseClientVersion(rule.maxVersion)
          : null
        if (
          lower &&
          upper &&
          compareClientVersions(requested, lower) >= 0 &&
          compareClientVersions(requested, upper) <= 0
        ) {
          return { status: 'UPGRADE_REQUIRED', cause: 'BLOCKED_RANGE' }
        }
      }
    }

    let minimum: { parsed: ParsedClientVersion; raw: string } | null = null

    for (const rule of rules) {
      if (rule.kind !== 'MINIMUM' || !rule.version) {
        continue
      }
      const parsed = parseClientVersion(rule.version)
      if (!parsed) {
        continue
      }
      if (!minimum || compareClientVersions(parsed, minimum.parsed) > 0) {
        minimum = { parsed, raw: rule.version }
      }
    }

    if (minimum && compareClientVersions(requested, minimum.parsed) < 0) {
      return {
        status: 'UPGRADE_REQUIRED',
        cause: 'BELOW_MINIMUM',
        minimumVersion: minimum.raw,
      }
    }

    return { status: 'ALLOWED' }
  }
