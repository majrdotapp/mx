import { ApolloLink, fromPromise } from '@apollo/client'
import { onError } from '@apollo/client/link/error'

import { GraphQLClientConfigProp } from '@redwoodjs/web/apollo'

import { identity } from 'src/lib/identity'

export const clientConfig: GraphQLClientConfigProp = {
  link: (redwoodApolloLinks) => {
    const refreshAuthLink = onError(({ graphQLErrors, operation, forward }) => {
      if (
        graphQLErrors?.some((e) => e.extensions?.code === 'UNAUTHENTICATED')
      ) {
        // Wait for the session refresh to complete before retrying — otherwise
        // the retry replays with the same stale credentials and fails again.
        // (The SDK auto-refreshes proactively; this is the belt for a token
        // that expired mid-flight.)
        return fromPromise(
          identity.auth.refreshSession().catch(() => null)
        ).flatMap(() => forward(operation))
      }
    })

    const clientHeaderLink = new ApolloLink((operation, forward) => {
      operation.setContext({
        headers: {
          'X-Client-Name': 'app.majr.ax',
        },
      })

      return forward(operation)
    })

    return ApolloLink.from([
      refreshAuthLink,
      clientHeaderLink,
      ...redwoodApolloLinks.map(({ link }) => link),
    ])
  },
}
