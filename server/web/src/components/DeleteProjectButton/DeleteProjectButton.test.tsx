import { render, screen, fireEvent, waitFor } from '@redwoodjs/testing/web'

import DeleteProjectButton from './DeleteProjectButton'

// The component reads artistSlug from the route to build its post-delete
// redirect. Only that hook is overridden; the rest of the test router is left
// alone so routes.* still resolves for real.
jest.mock('@redwoodjs/router', () => ({
  ...jest.requireActual('@redwoodjs/router'),
  useParams: () => ({ artistSlug: 'aura-grove' }),
}))

// The odd one of the five delete buttons: it is icon-only, it sits INSIDE a
// clickable row, and it navigates away once the project is gone. Each of those
// is a way for it to go wrong that its siblings cannot.

describe('DeleteProjectButton', () => {
  const confirmSpy = jest.spyOn(window, 'confirm')
  const replaceSpy = jest.fn()
  let deleted: string[] = []

  // jsdom does not implement navigation, so location.replace has to be stubbed
  // for the redirect to be observable rather than a console warning.
  const originalLocation = window.location
  beforeAll(() => {
    delete (window as unknown as { location?: Location }).location
    ;(window as unknown as { location: unknown }).location = {
      ...originalLocation,
      replace: replaceSpy,
    }
  })
  afterAll(() => {
    ;(window as unknown as { location: unknown }).location = originalLocation
  })

  beforeEach(() => {
    deleted = []
    confirmSpy.mockReset()
    replaceSpy.mockReset()
    mockGraphQLMutation('DeleteProject', ({ id }) => {
      deleted.push(id as string)
      return { song: true }
    })
  })
  afterAll(() => confirmSpy.mockRestore())

  it('announces what it deletes, despite being icon-only', () => {
    // The TrashIcon is aria-hidden, so without a label this is an unnamed
    // "button" to a screen reader — next to other unnamed buttons in the row.
    confirmSpy.mockReturnValue(false)
    render(<DeleteProjectButton projectId="s1" />)

    expect(
      screen.getByRole('button', { name: /delete project/i })
    ).toBeInTheDocument()
  })

  it('warns that the deletion cannot be undone', () => {
    confirmSpy.mockReturnValue(false)
    render(<DeleteProjectButton projectId="s1" />)

    fireEvent.click(screen.getByRole('button'))

    expect(confirmSpy).toHaveBeenCalledWith(
      expect.stringMatching(/cannot be undone/i)
    )
  })

  it('does not trigger the surrounding row when clicked', async () => {
    // It renders inside a clickable project row. Without stopPropagation a
    // delete click would ALSO open the project being deleted.
    confirmSpy.mockReturnValue(false)
    const openRow = jest.fn()

    render(
      // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions
      <div onClick={openRow}>
        <DeleteProjectButton projectId="s1" />
      </div>
    )
    fireEvent.click(screen.getByRole('button'))

    await waitFor(() => expect(confirmSpy).toHaveBeenCalled())
    expect(openRow).not.toHaveBeenCalled()
  })

  it('deletes the project, then sends the artist back to their projects', async () => {
    // Without a slug the redirect throws AFTER the project is already gone —
    // the artist would be left staring at an error on a page for something that
    // no longer exists.
    confirmSpy.mockReturnValue(true)

    render(<DeleteProjectButton projectId="s1" />)
    fireEvent.click(screen.getByRole('button'))

    await waitFor(() => expect(deleted).toEqual(['s1']))
    await waitFor(() =>
      expect(replaceSpy).toHaveBeenCalledWith(
        expect.stringContaining('aura-grove')
      )
    )
  })

  it('deletes NOTHING when the confirmation is dismissed', async () => {
    confirmSpy.mockReturnValue(false)
    render(<DeleteProjectButton projectId="s1" />)

    fireEvent.click(screen.getByRole('button'))

    await waitFor(() => expect(confirmSpy).toHaveBeenCalled())
    expect(deleted).toEqual([])
  })
})
