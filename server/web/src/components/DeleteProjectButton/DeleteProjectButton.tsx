import { TrashIcon } from '@heroicons/react/20/solid'

import { useParams } from '@redwoodjs/router'
import { routes } from '@redwoodjs/router'
import { useMutation } from '@redwoodjs/web'

interface DeleteProjectButtonProps {
  projectId: string
}

const DELETE_PROJECT = gql`
  mutation DeleteProject($id: UUID!) {
    song: deleteSong(id: $id)
  }
`

const DeleteProjectButton = ({ projectId }: DeleteProjectButtonProps) => {
  const { artistSlug } = useParams()
  const [deleteProject] = useMutation(DELETE_PROJECT, {
    refetchQueries: ['FindArtistsListQuery'],
    onCompleted: () => {
      window.location.replace(routes.projects_artist({ artistSlug }))
    },
  })

  return (
    <button
      type="button"
      // Icon-only: the TrashIcon is aria-hidden, so without a label this button
      // announces as an unnamed "button" and a screen-reader user cannot tell
      // what it deletes. Its siblings carry a visible "Remove" text node.
      aria-label="Delete project"
      className="text-muted-foreground hover:text-destructive focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
      onClick={async (e) => {
        e.stopPropagation()
        if (
          window.confirm(
            'Are you sure you want to delete this? This cannot be undone.'
          )
        ) {
          await deleteProject({ variables: { id: projectId } })
        }
      }}
    >
      <TrashIcon className="-ml-0.5 h-5 w-5" aria-hidden="true" />
    </button>
  )
}

export default DeleteProjectButton
