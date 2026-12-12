import { TrashIcon } from '@heroicons/react/20/solid'

import { useMutation } from '@redwoodjs/web'

interface DeleteUploadButtonProps {
  upload: { id: string }
  onDelete: () => void
}

const DELETE_UPLOAD = gql`
  mutation DeleteUpload($id: UUID!) {
    deleteUpload(id: $id)
  }
`

const DeleteUploadButton = ({ upload, onDelete }: DeleteUploadButtonProps) => {
  const [deleteUpload] = useMutation(DELETE_UPLOAD, {
    refetchQueries: ['GetPostsQuery'],
  })

  return (
    <button
      type="button"
      className="inline-flex items-center gap-x-1.5 rounded-md bg-red-600 px-2.5 py-1.5 text-sm font-semibold text-white shadow-sm hover:bg-red-500 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600"
      onClick={async () => {
        if (
          window.confirm(
            'Are you sure you want to delete this? This cannot be undone.'
          )
        ) {
          await deleteUpload({ variables: { id: upload.id } })
          onDelete?.()
        }
      }}
    >
      <TrashIcon className="-ml-0.5 h-5 w-5" aria-hidden="true" />
      Remove
    </button>
  )
}

export default DeleteUploadButton
