// Client version strings are dotted numerics: "1", "1.4", "1.4.2", "1.4.2.1".
// Anything else is malformed — the policy reports it as such rather than
// silently blocking (or silently allowing) it.
const VERSION_PATTERN = /^\d+(\.\d+){0,3}$/

export type ParsedClientVersion = number[]

export const parseClientVersion = (
  version: string
): ParsedClientVersion | null => {
  if (!VERSION_PATTERN.test(version)) {
    return null
  }

  const parts = version.split('.').map(Number)

  if (parts.some((part) => !Number.isSafeInteger(part))) {
    return null
  }

  return parts
}

// Missing components compare as zero: 1.4 == 1.4.0 < 1.4.1
export const compareClientVersions = (
  a: ParsedClientVersion,
  b: ParsedClientVersion
): -1 | 0 | 1 => {
  const length = Math.max(a.length, b.length)

  for (let i = 0; i < length; i++) {
    const diff = (a[i] ?? 0) - (b[i] ?? 0)
    if (diff !== 0) {
      return diff < 0 ? -1 : 1
    }
  }

  return 0
}
