import type { JWTPayload } from 'jose'
import { createRemoteJWKSet, jwtVerify } from 'jose'

import { logger } from 'src/lib/logger'

// Supabase Auth JWT verification. Tokens are verified LOCALLY against the
// published JWKS, so the request path makes no calls to the identity service.

// Supabase Auth base URL. The default is the local Supabase CLI
// (`npx supabase start --workdir identity`). A deployed API must set
// IDENTITY_URL: with the default, it accepts no tokens from a real issuer.
export const identityUrl = () =>
  process.env.IDENTITY_URL || 'http://127.0.0.1:54321'

export const identityIssuer = () => `${identityUrl()}/auth/v1`

type VerifyKey = Parameters<typeof jwtVerify>[1]

let cachedJwks: VerifyKey | null = null
const remoteJwks = (): VerifyKey => {
  if (!cachedJwks) {
    cachedJwks = createRemoteJWKSet(
      new URL(`${identityIssuer()}/.well-known/jwks.json`),
      { cacheMaxAge: 600_000 } // ≥10 min, per the quickstart guidance
    )
  }
  return cachedJwks
}

// Soft-fail verification: an invalid token yields null — the request proceeds
// unauthenticated and @requireAuth rejects it — never a thrown 500. Only the
// rejection REASON is ever logged, never token contents.
export const verifyIdentityJwt = async (
  token: string,
  getKey: VerifyKey = remoteJwks()
): Promise<JWTPayload | null> => {
  try {
    const { payload } = await jwtVerify(token, getKey, {
      issuer: identityIssuer(),
      audience: 'authenticated',
      algorithms: ['ES256'],
    })

    if (typeof payload.sub !== 'string' || payload.sub.length === 0) {
      logger.warn({ reason: 'missing_sub' }, 'identity jwt rejected')
      return null
    }

    return payload
  } catch (error) {
    logger.warn(
      { reason: (error as { code?: string })?.code ?? 'invalid_token' },
      'identity jwt rejected'
    )
    return null
  }
}
