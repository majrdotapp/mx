import type { GetLyricsQuery, GetLyricsQueryVariables } from 'types/graphql'

import type { CellSuccessProps, CellFailureProps } from '@redwoodjs/web'

export const QUERY = gql`
  query GetCommentaryTracks($slug: String!) {
    song: adminGetSong(slug: $slug) {
      id
      tracks: adminTracks {
        id
        title
        type
        audio {
          id
        }
      }
    }
  }
`

export const Loading = () => <div>Loading...</div>

export const Empty = () => <div>Empty</div>

export const Failure = ({
  error,
}: CellFailureProps<GetLyricsQueryVariables>) => (
  <div style={{ color: 'red' }}>Error: {error?.message}</div>
)

export const Success = ({
  song,
  children,
}: CellSuccessProps<GetLyricsQuery, GetLyricsQueryVariables>) => {
  return <>{children(song.tracks)}</>
}
