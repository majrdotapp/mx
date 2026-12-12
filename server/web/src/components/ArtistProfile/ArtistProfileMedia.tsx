import { MEDIA_BASE_URL } from 'src/lib/env'

import { Artist } from '../../../types/graphql'

interface ArtistProfileMediaProps {
  artist: Artist
  onSelect: () => void
}

const ArtistProfileMedia = ({ artist }: ArtistProfileMediaProps) => {
  const mediaPath = artist.coverVideo?.poster.path ?? artist.coverImage?.path

  return (
    <>
      <object
        className="pointer-events-none block h-full w-full rounded-md bg-gray-100 object-cover group-hover:opacity-75"
        data={`${MEDIA_BASE_URL}/${mediaPath}`}
        type="image/webp"
      >
        <div className="col flex h-full w-full bg-gray-200">
          <svg
            xmlns="http://www.w3.org/2000/svg"
            fill="none"
            viewBox="0 0 24 24"
            strokeWidth={1.5}
            stroke="#bbb"
            className="m-auto h-1/2 min-h-[120px] w-1/2 min-w-[120px]"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M12 9v3.75m9-.75a9 9 0 1 1-18 0 9 9 0 0 1 18 0Zm-9 3.75h.008v.008H12v-.008Z"
            />
          </svg>
        </div>
      </object>
      <div>
        <h3 className="mt-2 text-xs font-bold">How to set profile</h3>
        <p className="text-xs">
          Select any image or video you&rsquo;ve uploaded in a Project and
          &lsquo;Set Profile.&rsquo;
        </p>
        <p className="mt-2 text-xs text-black/40">
          Supported file types: mpeg, jpeg, png, webp, heic, mov, mp4
        </p>
      </div>
    </>
  )
}

export default ArtistProfileMedia
