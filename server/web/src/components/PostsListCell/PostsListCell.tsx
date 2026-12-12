import type { GetPostsQuery, GetPostsQueryVariables } from 'types/graphql'

import type { CellSuccessProps, CellFailureProps } from '@redwoodjs/web'

export const QUERY = gql`
  query GetPostsQuery($slug: String!) {
    project: adminGetSong(slug: $slug) {
      id
      posts: adminPosts {
        id
        title
        caption
        takenAt
        updatedAt
        price
        tier
        images {
          id
          path
        }
        videos {
          id
          poster {
            id
            path
          }
        }
      }
      uploads {
        id
        createdAt
        updatedAt
        status
        filename
        error
      }
    }
  }
`

export const beforeQuery = (props) => {
  return {
    variables: props,
    pollInterval: 10000,
  }
}

export const Loading = () => <div>Loading...</div>

export const Empty = () => <div>Empty</div>

export const Failure = ({
  error,
}: CellFailureProps<GetPostsQueryVariables>) => (
  <div style={{ color: 'red' }}>Error: {error?.message}</div>
)

export const Success = ({
  project,
  children,
}: CellSuccessProps<GetPostsQuery, GetPostsQueryVariables>) => {
  return (
    <>
      {children(
        project.id,
        project.posts,
        project.uploads.filter((u) => u.status !== 'PROCESSED')
      )}
    </>
  )
}
