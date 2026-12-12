import { TrashIcon } from '@heroicons/react/20/solid'

import { useMutation } from '@redwoodjs/web'

import { classNames } from 'src/lib/util'

interface DeleteUserButtonProps {
  user: { id: string }
  onDelete?: () => void
  className?: string
}

const DELETE_USER = gql`
  mutation DeleteUser($id: UUID!) {
    deleteUser(id: $id)
  }
`

const DeleteUserButton = ({
  user,
  onDelete,
  className,
}: DeleteUserButtonProps) => {
  const [deleteUser] = useMutation(DELETE_USER, {
    refetchQueries: ['AdminAccountsQuery'],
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
            'Are you sure you want to delete this? This cannot be undone.'
          )
        ) {
          await deleteUser({ variables: { id: user.id } })
          onDelete?.()
        }
      }}
    >
      <TrashIcon className="-ml-0.5 h-5 w-5" aria-hidden="true" />
      Remove
    </button>
  )
}

export default DeleteUserButton
