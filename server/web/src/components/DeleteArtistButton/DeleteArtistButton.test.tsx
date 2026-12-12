import { render, screen, fireEvent, waitFor } from '@redwoodjs/testing/web'

import DeleteArtistButton from './DeleteArtistButton'

// Deleting an artist takes their whole catalogue with it, so the id sent has to
// be the one the button was handed. Same shape as DeleteUserButton, so it
// asserts its OWN mutation and its OWN id.

describe('DeleteArtistButton', () => {
  const confirmSpy = jest.spyOn(window, 'confirm')
  const artist = { id: 'art1', name: 'Blue' }
  let deleted: string[] = []

  beforeEach(() => {
    deleted = []
    confirmSpy.mockReset()
    mockGraphQLMutation('DeleteArtist', ({ id }) => {
      deleted.push(id as string)
      return { deleteArtist: true }
    })
  })
  afterAll(() => confirmSpy.mockRestore())

  it('has an accessible name', () => {
    confirmSpy.mockReturnValue(false)
    render(<DeleteArtistButton artist={artist} onDelete={jest.fn()} />)

    expect(screen.getByRole('button', { name: /delete/i })).toBeInTheDocument()
  })

  it('names the artist and warns that the deletion cannot be undone', () => {
    confirmSpy.mockReturnValue(false)
    render(<DeleteArtistButton artist={artist} onDelete={jest.fn()} />)

    fireEvent.click(screen.getByRole('button'))

    expect(confirmSpy).toHaveBeenCalledWith(
      expect.stringMatching(/Blue.*cannot be undone/i)
    )
  })

  it('deletes the artist it was given, then notifies the parent', async () => {
    confirmSpy.mockReturnValue(true)
    const onDelete = jest.fn()

    render(<DeleteArtistButton artist={artist} onDelete={onDelete} />)
    fireEvent.click(screen.getByRole('button'))

    await waitFor(() => expect(deleted).toEqual(['art1']))
    await waitFor(() => expect(onDelete).toHaveBeenCalled())
  })

  it('deletes NOTHING when the confirmation is dismissed', async () => {
    confirmSpy.mockReturnValue(false)
    const onDelete = jest.fn()

    render(<DeleteArtistButton artist={artist} onDelete={onDelete} />)
    fireEvent.click(screen.getByRole('button'))

    await waitFor(() => expect(confirmSpy).toHaveBeenCalled())
    expect(deleted).toEqual([])
    expect(onDelete).not.toHaveBeenCalled()
  })
})
