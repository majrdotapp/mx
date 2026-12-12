import { useEffect } from 'react'

import { useAuth } from 'src/auth'
import { identity } from 'src/lib/identity'

// Bridges identity session events into Redwood's auth state.
// Without this, a session revoked in another tab — or a refresh token that
// dies — leaves Redwood believing the user is authenticated until a manual
// reload: private routes stay mounted while every GraphQL call fails.
const IdentityAuthListener = () => {
  const { reauthenticate } = useAuth()

  useEffect(() => {
    const {
      data: { subscription },
    } = identity.auth.onAuthStateChange((event) => {
      if (
        event === 'SIGNED_OUT' ||
        event === 'SIGNED_IN' ||
        event === 'TOKEN_REFRESHED'
      ) {
        reauthenticate()
      }
    })

    return () => subscription.unsubscribe()
  }, [reauthenticate])

  return null
}

export default IdentityAuthListener
