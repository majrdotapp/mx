import { TrashIcon } from '@heroicons/react/20/solid'

import { useMutation } from '@redwoodjs/web'

import { classNames } from 'src/lib/util'

interface DeleteArtistButtonProps {
  artist: { id: string; name: string }
  onDelete?: () => void
  className?: string
}

const DELETE_ARTIST = gql`
  mutation DeleteArtist($id: UUID!) {
    deleteArtist(id: $id)
  }
`

const DeleteArtistButton = ({
  artist,
  onDelete,
  className,
}: DeleteArtistButtonProps) => {
  // The sidebar's artist switcher lists every artist for an admin, so it has to
  // drop the deleted one too, not just the admin page.
  const [deleteArtist] = useMutation(DELETE_ARTIST, {
    refetchQueries: ['AdminAccountsQuery', 'SidebarArtistsQuery'],
  })

  return (
    <button
      type="button"
      className={classNames(
        'inline-flex items-center gap-x-1.5 rounded-md bg-red-600 px-2.5 py-1.5 text-sm font-semibold text-white shadow-sm hover:bg-red-500 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600',
        className
      )}
      onClick={async () => {
        if (
          window.confirm(
            `Delete ${artist.name} and all of their projects? This cannot be undone.`
          )
        ) {
          await deleteArtist({ variables: { id: artist.id } })
          onDelete?.()
        }
      }}
    >
      <TrashIcon className="-ml-0.5 h-5 w-5" aria-hidden="true" />
      Delete
    </button>
  )
}

export default DeleteArtistButton
