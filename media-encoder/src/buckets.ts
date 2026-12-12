/**
 * App-layer bucket allowlist — the complement to least-privilege S3 IAM.
 *
 * source.bucket / destination.bucket are fully caller-controlled, and the service's S3
 * credentials may (for operational reasons) be scoped more broadly than a single bucket. This
 * bounds the blast radius of a leaked service token or over-broad credential: a request naming
 * a bucket outside the configured allowlist is refused before any S3 call. An empty allowlist
 * means unrestricted (preserves the single-tenant / dev default), so enabling it is opt-in and
 * needs no caller change — callers already target the allowlisted buckets.
 *
 * NOTE: this is a GLOBAL allowlist (which buckets the service may touch at all), not per-caller
 * scoping — that is the central-auth work. This is the interim risk reducer.
 */

import { config } from './config'

/** Thrown when a request names a bucket outside the configured allowlist. */
export class BucketNotAllowedError extends Error {}

/** An empty allowlist means unrestricted; otherwise the bucket must be listed. */
export function isBucketAllowed(bucket: string, allowlist: readonly string[]): boolean {
  return allowlist.length === 0 || allowlist.includes(bucket)
}

export function isSourceBucketAllowed(bucket: string): boolean {
  return isBucketAllowed(bucket, config.bucketAllowlist.source)
}

export function isDestinationBucketAllowed(bucket: string): boolean {
  return isBucketAllowed(bucket, config.bucketAllowlist.destination)
}

export function assertSourceBucketAllowed(bucket: string): void {
  if (!isSourceBucketAllowed(bucket)) {
    throw new BucketNotAllowedError(`source bucket not allowed: ${bucket}`)
  }
}

export function assertDestinationBucketAllowed(bucket: string): void {
  if (!isDestinationBucketAllowed(bucket)) {
    throw new BucketNotAllowedError(`destination bucket not allowed: ${bucket}`)
  }
}
