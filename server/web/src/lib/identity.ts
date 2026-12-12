import { createClient } from '@supabase/supabase-js'

// Explicit persisted-session key (instead of the SDK's URL-derived default)
// so logout can clear the session deterministically even when the identity
// service is unreachable — see the logout implementation in src/lib/auth.ts.
export const IDENTITY_STORAGE_KEY = 'majr-identity-auth'

// Supabase Auth client. Both values are public identifiers, web-exposed via
// redwood.toml includeEnvironmentVariables, with local defaults in
// .env.defaults. A production web build must pass both as build arguments
// (the Docker build never sees .env.defaults). Sessions live in the SDK (localStorage) and
// auto-refresh; there is no auth-code-in-URL flow for phone OTP, so URL
// detection stays off.
export const identity = createClient(
  process.env.IDENTITY_URL as string,
  process.env.IDENTITY_PUBLISHABLE_KEY as string,
  {
    auth: {
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: false,
      storageKey: IDENTITY_STORAGE_KEY,
    },
  }
)

// Friendly copy for the OTP failure modes users actually hit.
export const otpErrorMessage = (error: {
  code?: string
  message?: string
}): string => {
  if (error.code === 'otp_expired') {
    // GoTrue uses this code for BOTH wrong and expired codes — the copy has
    // to cover a simple typo, not just expiry.
    return "That code didn't match or has expired. Check it and try again, or request a new code."
  }
  if (error.code === 'sms_send_failed') {
    return "We couldn't send a text to that number. Please try again."
  }
  return error.message || 'Oops! Something went wrong.'
}
