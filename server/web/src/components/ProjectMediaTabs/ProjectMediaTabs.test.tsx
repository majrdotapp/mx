import { render, screen, fireEvent } from '@redwoodjs/testing/web'

import ProjectMediaTabs from './ProjectMediaTabs'

// The tab strip for a project's media. The ids are a contract with whatever
// stores the active tab (the search param, via useSearchParams) — emitting a
// LABEL instead of an id would round-trip through the URL and never match.

describe('ProjectMediaTabs', () => {
  it('offers the three media sections', () => {
    render(<ProjectMediaTabs activeTabId="posts" onChange={jest.fn()} />)

    expect(screen.getByText('Pics & Vids')).toBeInTheDocument()
    expect(screen.getByText('Audio')).toBeInTheDocument()
    expect(screen.getByText('Notes')).toBeInTheDocument()
  })

  it('emits the tab ID, not its label', () => {
    // 'tracks', not 'Audio'. The label is display copy and has already drifted
    // from the id once — "Pics & Vids" for 'posts'.
    const onChange = jest.fn()
    render(<ProjectMediaTabs activeTabId="posts" onChange={onChange} />)

    fireEvent.click(screen.getByText('Audio'))

    expect(onChange).toHaveBeenCalledWith('tracks')
  })

  it('marks only the active tab as current', () => {
    render(<ProjectMediaTabs activeTabId="tracks" onChange={jest.fn()} />)

    const current = screen
      .getAllByRole('button')
      .filter((b) => b.getAttribute('aria-current') === 'page')

    expect(current).toHaveLength(1)
    expect(current[0]).toHaveTextContent('Audio')
  })

  it('marks nothing when the active tab is unrecognized', () => {
    // A stale or hand-edited URL param must not crash or mark every tab.
    render(<ProjectMediaTabs activeTabId="lyrics" onChange={jest.fn()} />)

    expect(
      screen
        .getAllByRole('button')
        .filter((b) => b.getAttribute('aria-current') === 'page')
    ).toHaveLength(0)
    expect(screen.getAllByRole('button')).toHaveLength(3)
  })

  it('survives being rendered without a change handler', () => {
    // onChange is optional-chained in the component; clicking must not throw.
    render(<ProjectMediaTabs activeTabId="posts" onChange={undefined} />)

    expect(() => fireEvent.click(screen.getByText('Notes'))).not.toThrow()
  })

  it('labels the strip for assistive tech', () => {
    render(<ProjectMediaTabs activeTabId="posts" onChange={jest.fn()} />)

    expect(screen.getByRole('navigation')).toHaveAttribute('aria-label', 'Tabs')
  })
})
