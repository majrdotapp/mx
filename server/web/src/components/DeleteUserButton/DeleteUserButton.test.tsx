import { render, screen, fireEvent, waitFor } from '@redwoodjs/testing/web'

import DeleteUserButton from './DeleteUserButton'

// Deleting a member is an admin action against somebody else's account, so the
// id sent has to be the one the button was handed — deleting the wrong row here
// is unrecoverable. The five delete buttons are near-identical copies of one
// another, exactly the shape that grows a copy-paste bug, so each asserts its
// OWN mutation and its OWN id.

describe('DeleteUserButton', () => {
  const confirmSpy = jest.spyOn(window, 'confirm')
  let deleted: string[] = []

  beforeEach(() => {
    deleted = []
    confirmSpy.mockReset()
    mockGraphQLMutation('DeleteUser', ({ id }) => {
      deleted.push(id as string)
      return { deleteUser: true }
    })
  })
  afterAll(() => confirmSpy.mockRestore())

  it('has an accessible name', () => {
    confirmSpy.mockReturnValue(false)
    render(<DeleteUserButton user={{ id: 'usr1' }} onDelete={jest.fn()} />)

    expect(screen.getByRole('button', { name: /remove/i })).toBeInTheDocument()
  })

  it('warns that the deletion cannot be undone', () => {
    confirmSpy.mockReturnValue(false)
    render(<DeleteUserButton user={{ id: 'usr1' }} onDelete={jest.fn()} />)

    fireEvent.click(screen.getByRole('button'))

    expect(confirmSpy).toHaveBeenCalledWith(
      expect.stringMatching(/cannot be undone/i)
    )
  })

  it('deletes the user it was given, then notifies the parent', async () => {
    confirmSpy.mockReturnValue(true)
    const onDelete = jest.fn()

    render(<DeleteUserButton user={{ id: 'usr1' }} onDelete={onDelete} />)
    fireEvent.click(screen.getByRole('button'))

    await waitFor(() => expect(deleted).toEqual(['usr1']))
    await waitFor(() => expect(onDelete).toHaveBeenCalled())
  })

  it('deletes NOTHING when the confirmation is dismissed', async () => {
    confirmSpy.mockReturnValue(false)
    const onDelete = jest.fn()

    render(<DeleteUserButton user={{ id: 'usr1' }} onDelete={onDelete} />)
    fireEvent.click(screen.getByRole('button'))

    await waitFor(() => expect(confirmSpy).toHaveBeenCalled())
    expect(deleted).toEqual([])
    expect(onDelete).not.toHaveBeenCalled()
  })
})
