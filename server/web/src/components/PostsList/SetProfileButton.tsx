import { useMutation } from '@redwoodjs/web'

import { classNames } from 'src/lib/util'

const SET_PROFILE_MEDIA = gql`
  mutation SetProfileMedia($slug: String, $input: SetProfileMediaInput!) {
    artist: setProfileMedia(slug: $slug, input: $input) {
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

const SetProfileButton = ({ artistSlug, media, className }) => {
  const [setProfileMedia] = useMutation(SET_PROFILE_MEDIA, {
    onCompleted: () => {
      window.alert('Profile media updated.')
    },
  })

  const handleClick = async (e) => {
    e.stopPropagation()
    await setProfileMedia({
      variables: {
        slug: artistSlug,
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
      Set Profile
    </span>
  )
}

export default SetProfileButton
