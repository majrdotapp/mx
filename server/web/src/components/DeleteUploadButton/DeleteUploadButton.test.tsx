import { render, screen, fireEvent, waitFor } from '@redwoodjs/testing/web'

import DeleteUploadButton from './DeleteUploadButton'

// Deleting media is irreversible for the artist — there is no trash to restore
// from. The confirm is the only thing in front of it, and the id sent has to be
// the one the button was handed. The five delete buttons are near-identical
// copies of one another, which is exactly the shape that grows a copy-paste bug,
// so each asserts its OWN mutation and its OWN id.

describe('DeleteUploadButton', () => {
  const confirmSpy = jest.spyOn(window, 'confirm')
  let deleted: string[] = []

  beforeEach(() => {
    deleted = []
    confirmSpy.mockReset()
    mockGraphQLMutation('DeleteUpload', ({ id }) => {
      deleted.push(id as string)
      return { deleteUpload: true }
    })
  })
  afterAll(() => confirmSpy.mockRestore())

  it('has an accessible name', () => {
    confirmSpy.mockReturnValue(false)
    render(<DeleteUploadButton upload={{ id: 'u1' }} onDelete={jest.fn()} />)

    expect(screen.getByRole('button', { name: /remove/i })).toBeInTheDocument()
  })

  it('warns that the deletion cannot be undone', () => {
    confirmSpy.mockReturnValue(false)
    render(<DeleteUploadButton upload={{ id: 'u1' }} onDelete={jest.fn()} />)

    fireEvent.click(screen.getByRole('button'))

    expect(confirmSpy).toHaveBeenCalledWith(
      expect.stringMatching(/cannot be undone/i)
    )
  })

  it('deletes the upload it was given, then notifies the parent', async () => {
    confirmSpy.mockReturnValue(true)
    const onDelete = jest.fn()

    render(<DeleteUploadButton upload={{ id: 'u1' }} onDelete={onDelete} />)
    fireEvent.click(screen.getByRole('button'))

    await waitFor(() => expect(deleted).toEqual(['u1']))
    await waitFor(() => expect(onDelete).toHaveBeenCalled())
  })

  it('deletes NOTHING when the confirmation is dismissed', async () => {
    confirmSpy.mockReturnValue(false)
    const onDelete = jest.fn()

    render(<DeleteUploadButton upload={{ id: 'u1' }} onDelete={onDelete} />)
    fireEvent.click(screen.getByRole('button'))

    await waitFor(() => expect(confirmSpy).toHaveBeenCalled())
    expect(deleted).toEqual([])
    expect(onDelete).not.toHaveBeenCalled()
  })
})
