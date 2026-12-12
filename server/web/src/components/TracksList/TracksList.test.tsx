import { render, screen, fireEvent } from '@redwoodjs/testing/web'

import TracksList, { formatTrackType } from './TracksList'

// The track table an artist manages their project from. Two things carry it: a
// row must never render blank when a field is missing — an untitled upload still
// has to be identifiable and clickable — and the price column must show a
// number rather than nothing when no price is set.

const track = (overrides = {}) => ({
  id: 't1',
  sortOrder: 1,
  title: 'Opening',
  filename: 'opening.wav',
  caption: 'first take',
  type: 'MASTER',
  tier: 'FREE',
  price: null,
  ...overrides,
})

const renderList = (props = {}) =>
  render(
    <TracksList
      tracks={[track()]}
      selectedTrack={null}
      onSelect={jest.fn()}
      {...props}
    />
  )

describe('formatTrackType', () => {
  it('names the three types the track picker offers', () => {
    expect(formatTrackType('MASTER')).toEqual('Track')
    expect(formatTrackType('VOICE_MEMO')).toEqual('Voice Memo')
    expect(formatTrackType('COMMENTARY')).toEqual('Lyric Commentary')
  })

  it('names DEMO too, which the schema allows but the picker omits', () => {
    // TrackType includes DEMO and the SDL exposes it, but the TrackForm picker
    // offers only the other three — so a demo track reaching this table from the
    // API or legacy data used to render a BLANK Type cell.
    expect(formatTrackType('DEMO')).toEqual('Demo')
  })

  it('falls back to the raw name for a type it does not know', () => {
    // The next value added to TrackType must degrade to something visible. An
    // unfamiliar label is a prompt to fix it; an empty cell reads as data loss.
    expect(formatTrackType('REMIX')).toEqual('REMIX')
  })

  it('renders nothing rather than "undefined" for a track with no type', () => {
    expect(formatTrackType(undefined)).toEqual('')
    expect(formatTrackType(null)).toEqual('')
  })
})

describe('TracksList', () => {
  it('renders a row per track under the expected columns', () => {
    renderList()

    expect(screen.getByText('File Title')).toBeInTheDocument()
    expect(screen.getByText('Type')).toBeInTheDocument()
    expect(screen.getByText('Price')).toBeInTheDocument()
    expect(screen.getAllByRole('row')).toHaveLength(2) // header + one track
  })

  it('shows the human name for the track type, not the enum', () => {
    renderList({ tracks: [track({ type: 'VOICE_MEMO' })] })

    expect(screen.getByText('Voice Memo')).toBeInTheDocument()
    expect(screen.queryByText('VOICE_MEMO')).not.toBeInTheDocument()
  })

  it('falls back to the filename when a track has no title', () => {
    // A fresh upload has a filename and no title yet. Rendering an empty cell
    // would leave the artist with an unidentifiable row.
    renderList({ tracks: [track({ title: null })] })

    expect(screen.getByText('opening.wav')).toBeInTheDocument()
  })

  it('renders a row even with neither title nor filename', () => {
    renderList({ tracks: [track({ title: null, filename: null })] })

    expect(screen.getAllByRole('row')).toHaveLength(2)
  })

  it('shows 0.00 rather than an empty cell when no price is set', () => {
    renderList({ tracks: [track({ price: null })] })

    expect(screen.getByText('0.00')).toBeInTheDocument()
  })

  it('shows the real price when there is one', () => {
    renderList({ tracks: [track({ price: '4.99' })] })

    expect(screen.getByText('4.99')).toBeInTheDocument()
    expect(screen.queryByText('0.00')).not.toBeInTheDocument()
  })

  it('selects the track that was clicked', () => {
    const onSelect = jest.fn()
    const one = track({ id: 't1', title: 'One' })
    const two = track({ id: 't2', title: 'Two' })
    renderList({ tracks: [one, two], onSelect })

    fireEvent.click(screen.getByText('Two').closest('tr'))

    expect(onSelect).toHaveBeenCalledWith(two)
  })

  it('marks the selected row and leaves the others alone', () => {
    const one = track({ id: 't1', title: 'One' })
    const two = track({ id: 't2', title: 'Two' })
    renderList({ tracks: [one, two], selectedTrack: { id: 't2' } })

    // classList, not a substring match: every row carries `hover:bg-muted`, so
    // `.toContain('bg-muted')` passes on unselected rows too and the assertion
    // would never fail.
    expect(screen.getByText('Two').closest('tr')).toHaveClass('bg-muted')
    expect(screen.getByText('One').closest('tr')).not.toHaveClass('bg-muted')
  })

  it('renders an empty table rather than crashing with no tracks', () => {
    renderList({ tracks: [] })

    expect(screen.getByRole('row')).toBeInTheDocument() // header only
  })
})
