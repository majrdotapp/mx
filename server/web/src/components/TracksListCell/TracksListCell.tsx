import type { GetTracksQuery, GetTracksQueryVariables } from 'types/graphql'

import type { CellSuccessProps, CellFailureProps } from '@redwoodjs/web'

export const QUERY = gql`
  query GetTracksQuery($slug: String!) {
    song: adminGetSong(slug: $slug) {
      id
      tracks: adminTracks {
        id
        title
        filename
        caption
        sortOrder
        type
        price
        tier
        audio {
          id
          path
          duration
        }
      }
    }
  }
`

export const Loading = () => <div>Loading...</div>

export const Empty = () => <div>Empty</div>

export const Failure = ({
  error,
}: CellFailureProps<GetTracksQueryVariables>) => (
  <div style={{ color: 'red' }}>Error: {error?.message}</div>
)

export const Success = ({
  song,
  children,
}: CellSuccessProps<GetTracksQuery, GetTracksQueryVariables>) => {
  return <>{children(song.tracks)}</>
}
