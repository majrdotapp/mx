import PendingListItem from './PendingListItem'
import PostListItem from './PostListItem'

const PostsList = ({
  artistSlug,
  projectId,
  posts,
  uploads,
  selectedPost,
  onSelect,
  onSelectUpload,
  selectedUpload,
}) => {
  return (
    <ul className="grid grid-cols-1 gap-x-2 gap-y-8 rounded-b-md bg-transparent p-4 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
      {posts.map((post) => (
        <PostListItem
          artistSlug={artistSlug}
          projectId={projectId}
          key={post.id}
          post={post}
          onSelect={onSelect}
          selectedPost={selectedPost}
        />
      ))}
      {uploads.map((upload) => (
        <PendingListItem
          projectId={projectId}
          key={upload.id}
          upload={upload}
          onSelect={onSelectUpload}
          selectedUpload={selectedUpload}
        />
      ))}
    </ul>
  )
}

export default PostsList
