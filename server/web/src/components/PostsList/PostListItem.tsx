import { MEDIA_BASE_URL } from 'src/lib/env'
import { classNames } from 'src/lib/util'

import SetCoverButton from './SetCoverButton'
import SetProfileButton from './SetProfileButton'

const PostListItem = ({
  artistSlug,
  projectId,
  post,
  selectedPost,
  onSelect,
}) => {
  const media = post.images
    .map((i) => ({ path: i.path, imageId: i.id }))
    .concat(
      post.videos.map((video) => ({
        path: video.poster.path,
        videoId: video.id,
      }))
    )
  return (
    <>
      {media.map((m) => (
        <li
          key={m.imageId || m.videoId}
          className={classNames(
            post.id === selectedPost?.id
              ? 'border-primary'
              : 'border-transparent',
            'relative rounded-md border-2 p-1'
          )}
        >
          <button
            onClick={() => onSelect(post)}
            type="button"
            className="group block overflow-hidden rounded-md bg-muted"
          >
            <object
              className="pointer-events-none block aspect-square h-full w-full rounded-md object-cover group-hover:opacity-75"
              data={`${MEDIA_BASE_URL}/${m.path}`}
              type="image/webp"
            >
              <div className="col flex h-full w-full bg-muted">
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  fill="none"
                  viewBox="0 0 24 24"
                  strokeWidth={1.5}
                  stroke="currentColor"
                  className="m-auto h-1/2 min-h-[120px] w-1/2 min-w-[120px] text-muted-foreground"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M12 9v3.75m9-.75a9 9 0 1 1-18 0 9 9 0 0 1 18 0Zm-9 3.75h.008v.008H12v-.008Z"
                  />
                </svg>
              </div>
            </object>
            <div className="absolute bottom-4 flex w-full flex-row justify-around">
              {m.imageId || m.videoId ? (
                <SetProfileButton
                  artistSlug={artistSlug}
                  media={m}
                  className="hidden group-hover:block"
                />
              ) : null}
              {m.imageId ? (
                <SetCoverButton
                  projectId={projectId}
                  media={m}
                  className="hidden group-hover:block"
                />
              ) : null}
            </div>
          </button>
        </li>
      ))}
    </>
  )
}

export default PostListItem
