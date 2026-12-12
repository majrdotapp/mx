import { useMutation } from '@redwoodjs/web'

import { classNames } from 'src/lib/util'

const SET_COVER_MEDIA = gql`
  mutation SetCoverMedia($songId: UUID!, $input: SetCoverMediaInput!) {
    project: setCoverMedia(songId: $songId, input: $input) {
      id
      coverImage {
        id
        path
      }
      coverVideo {
        id
        path
        poster {
          id
          path
        }
      }
    }
  }
`

const SetCoverButton = ({ projectId, media, className }) => {
  const [setCoverMedia] = useMutation(SET_COVER_MEDIA, {
    onCompleted: () => {
      window.alert('Cover media updated.')
    },
  })

  const handleClick = async (e) => {
    e.stopPropagation()
    await setCoverMedia({
      variables: {
        songId: projectId,
        input: {
          imageId: media.imageId,
          videoId: media.videoId,
        },
      },
    })
  }

  return (
    <span
      role="button"
      className={classNames(
        'rounded border border-indigo-400 bg-white/50 px-[4px] py-[2px] text-xs font-semibold text-indigo-600 shadow-sm hover:bg-white/100',
        className
      )}
      onClick={handleClick}
    >
      Set Cover
    </span>
  )
}

export default SetCoverButton
