import { useEffect, useMemo } from 'react'

import debounce from 'debounce'
import type { GetLyricsQuery, GetLyricsQueryVariables } from 'types/graphql'

import { useMutation } from '@redwoodjs/web'
import type { CellSuccessProps, CellFailureProps } from '@redwoodjs/web'

export const QUERY = gql`
  query GetLyricsQuery($slug: String!) {
    song: adminGetSong(slug: $slug) {
      id
      slug
      lyricsDocument
    }
  }
`

const UPDATE_LYRICS = gql`
  mutation UpdateLyrics($songId: UUID!, $input: JSONObject!) {
    updateLyrics(songId: $songId, input: $input)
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
  const [updateLyrics] = useMutation(UPDATE_LYRICS, {
    refetchQueries: [{ query: QUERY, variables: { slug: song.slug } }],
  })

  const debouncedUpdateLyrics = useMemo(
    () => debounce(updateLyrics, 2000),
    [updateLyrics]
  )

  useEffect(() => {
    return () => {
      debouncedUpdateLyrics.flush()
    }
  }, [debouncedUpdateLyrics])

  return <>{children(song, debouncedUpdateLyrics)}</>
}
