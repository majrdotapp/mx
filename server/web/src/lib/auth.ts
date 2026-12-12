import type { User } from '@supabase/supabase-js'

import type { CurrentUser } from '@redwoodjs/auth'
import { createAuthentication } from '@redwoodjs/auth'
import { routes } from '@redwoodjs/router'

import { identity, IDENTITY_STORAGE_KEY } from 'src/lib/identity'

// Redwood auth over the Supabase Auth SDK. `type: 'identity'` becomes the
// auth-provider header the api dispatches on, and getToken returns the SDK
// access token. Sessions persist in the SDK (localStorage + auto-refresh).
// Login/signup are page flows: the forms drive the identity client directly.
export function createAuth(customProviderHooks?: {
  useCurrentUser?: () => Promise<CurrentUser>
  useHasRole?: (
    currentUser: CurrentUser | null
  ) => (rolesToCheck: string | string[]) => boolean
}) {
  return createAuthentication(authImplementation, customProviderHooks)
}

const authImplementation = {
  type: 'identity',
  login: async () => {
    window.location.assign(routes.login())
  },
  signup: async () => {
    window.location.assign(routes.signup())
  },
  logout: async () => {
    // scope: 'local' revokes only THIS session. The SDK default is 'global',
    // which would also kill the same user's iOS session.
    const { error } = await identity.auth.signOut({ scope: 'local' })
    if (error) {
      // signOut only clears the persisted session after a server ack; when
      // the identity service is unreachable it returns the error and KEEPS
      // the local session, which the reload below would restore — bouncing
      // the "logged out" user straight back into the app. Logout must never
      // strand a user signed in: drop the persisted session directly.
      window.localStorage.removeItem(IDENTITY_STORAGE_KEY)
    }
    window.location.replace(routes.login())
  },
  getToken: async (): Promise<string | null> => {
    const { data } = await identity.auth.getSession()
    return data.session?.access_token ?? null
  },
  getUserMetadata: async (): Promise<User | null> => {
    const { data } = await identity.auth.getSession()
    return data.session?.user ?? null
  },
}
