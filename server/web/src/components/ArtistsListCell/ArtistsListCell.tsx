import { useEffect } from 'react'

import type {
  FindArtistsListQuery,
  FindArtistsListQueryVariables,
} from 'types/graphql'

import { Link, navigate, routes } from '@redwoodjs/router'
import type { CellSuccessProps, CellFailureProps } from '@redwoodjs/web'

import { useAuth } from 'src/auth'

export const QUERY = gql`
  query FindArtistsListQuery {
    artists: adminGetArtists {
      id
      name
      slug
      coverImage {
        id
        path
      }

      songs {
        id
        title
        slug
        coverImage {
          id
          path
        }
      }
    }
  }
`

export const Loading = () => <div>Loading...</div>

export const Empty = () => {
  const authContext = useAuth()

  if (authContext?.currentUser && !authContext.currentUser.memberOf?.length) {
    window.location.replace(
      routes.signup({
        phone: encodeURIComponent(authContext.currentUser.phone),
      })
    )
  }

  return <div>Empty</div>
}

export const Failure = ({
  error,
}: CellFailureProps<FindArtistsListQueryVariables>) => (
  <div style={{ color: 'red' }}>Error: {error?.message}</div>
)

export const Success = ({
  artists,
  children,
}: CellSuccessProps<FindArtistsListQuery, FindArtistsListQueryVariables>) => {
  return <>{children(artists)}</>
}
