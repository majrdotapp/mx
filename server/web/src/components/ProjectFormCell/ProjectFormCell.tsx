import type { GetLyricsQuery, GetLyricsQueryVariables } from 'types/graphql'

import type { CellSuccessProps, CellFailureProps } from '@redwoodjs/web'

export const QUERY = gql`
  query GetProjectQuery($slug: String!) {
    project: adminGetSong(slug: $slug) {
      id
      title
      tier
      price
      status
      coverImage {
        id
        path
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
  project,
  children,
}: CellSuccessProps<GetLyricsQuery, GetLyricsQueryVariables>) => {
  return <>{children(project)}</>
}
