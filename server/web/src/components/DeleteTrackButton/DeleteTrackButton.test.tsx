import { render, screen, fireEvent, waitFor } from '@redwoodjs/testing/web'

import DeleteTrackButton from './DeleteTrackButton'

// Deleting a track removes audio the artist may not have another copy of. The
// confirm is the only thing in front of it, and the id sent has to be the one
// the button was handed. The five delete buttons are near-identical copies of
// one another — exactly the shape that grows a copy-paste bug — so each asserts
// its OWN mutation and its OWN id.

describe('DeleteTrackButton', () => {
  const confirmSpy = jest.spyOn(window, 'confirm')
  let deleted: string[] = []

  beforeEach(() => {
    deleted = []
    confirmSpy.mockReset()
    mockGraphQLMutation('DeleteTrack', ({ id }) => {
      deleted.push(id as string)
      return { deleteTrack: true }
    })
  })
  afterAll(() => confirmSpy.mockRestore())

  it('has an accessible name', () => {
    confirmSpy.mockReturnValue(false)
    render(<DeleteTrackButton track={{ id: 't1' }} onDelete={jest.fn()} />)

    expect(screen.getByRole('button', { name: /remove/i })).toBeInTheDocument()
  })

  it('warns that the deletion cannot be undone', () => {
    confirmSpy.mockReturnValue(false)
    render(<DeleteTrackButton track={{ id: 't1' }} onDelete={jest.fn()} />)

    fireEvent.click(screen.getByRole('button'))

    expect(confirmSpy).toHaveBeenCalledWith(
      expect.stringMatching(/cannot be undone/i)
    )
  })

  it('deletes the track it was given, then notifies the parent', async () => {
    confirmSpy.mockReturnValue(true)
    const onDelete = jest.fn()

    render(<DeleteTrackButton track={{ id: 't1' }} onDelete={onDelete} />)
    fireEvent.click(screen.getByRole('button'))

    await waitFor(() => expect(deleted).toEqual(['t1']))
    await waitFor(() => expect(onDelete).toHaveBeenCalled())
  })

  it('deletes NOTHING when the confirmation is dismissed', async () => {
    confirmSpy.mockReturnValue(false)
    const onDelete = jest.fn()

    render(<DeleteTrackButton track={{ id: 't1' }} onDelete={onDelete} />)
    fireEvent.click(screen.getByRole('button'))

    await waitFor(() => expect(confirmSpy).toHaveBeenCalled())
    expect(deleted).toEqual([])
    expect(onDelete).not.toHaveBeenCalled()
  })
})
