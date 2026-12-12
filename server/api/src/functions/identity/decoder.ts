import type { Decoder } from '@redwoodjs/api'

import { verifyIdentityJwt } from 'src/lib/identity'

// Decoder for shared-identity callers (auth-provider: identity).
// Bearer transport ONLY — no cookie fallback: the identity SDK always sends
// the access token in the Authorization header. Soft-fails to null so an
// invalid token is an unauthenticated request, never a 500.
const authDecoder: Decoder = async (authHeaderValue, type) => {
  if (type !== 'identity') {
    return null
  }

  const token = authHeaderValue
  if (!token || token === 'null' || token === 'undefined') {
    return null
  }

  return verifyIdentityJwt(token)
}

export default authDecoder
