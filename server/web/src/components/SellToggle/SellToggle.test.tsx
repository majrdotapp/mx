import { render, screen } from '@redwoodjs/testing/web'

import SellToggle from './SellToggle'

// Commerce gating. An artist whose account cannot take payments must be sent to
// subscriptions rather than handed a switch that sells nothing; an artist who
// already pays must get the switch and never see the upsell again.

jest.mock('src/contexts/ArtistContext', () => ({
  useArtist: jest.fn(),
}))

// The terms come from the API (sellingTerms). Pin them here so these tests are
// about the component, and use numbers that differ from the defaults so a
// hard-coded copy would fail.
jest.mock('src/lib/earnings', () => ({
  ...jest.requireActual('src/lib/earnings'),
  useSellingTerms: jest.fn(),
}))

// eslint-disable-next-line @typescript-eslint/no-var-requires
const { useArtist } = require('src/contexts/ArtistContext')
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { useSellingTerms } = require('src/lib/earnings')

const TERMS = { songPrice: 6.99, artistEarningsPerSong: 3.91, artistShare: 0.9 }

const withArtist = (artist: unknown) =>
  (useArtist as jest.Mock).mockReturnValue({ artist })

describe('SellToggle', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    ;(useSellingTerms as jest.Mock).mockReturnValue(TERMS)
  })

  it('shows the Sell switch once commerce is enabled', () => {
    withArtist({ id: 'a1', slug: 'aura-grove', commerceEnabled: true })

    render(<SellToggle kind="project" value={false} onChange={jest.fn()} />)

    expect(screen.getByRole('switch')).toBeInTheDocument()
    expect(screen.queryByText('Start selling')).not.toBeInTheDocument()
  })

  it('offers the upsell instead of a switch when commerce is off', () => {
    // A switch here would be a lie: the artist cannot take payment yet.
    withArtist({ id: 'a1', slug: 'aura-grove', commerceEnabled: false })

    render(<SellToggle kind="project" value={false} onChange={jest.fn()} />)

    expect(screen.getByText('Start selling')).toBeInTheDocument()
    expect(screen.queryByRole('switch')).not.toBeInTheDocument()
  })

  it('points the upsell at the artists own subscriptions tab', () => {
    withArtist({ id: 'a1', slug: 'aura-grove', commerceEnabled: false })

    render(<SellToggle kind="project" value={false} onChange={jest.fn()} />)

    const link = screen.getByText('Start selling').closest('a')
    expect(link).toHaveAttribute(
      'href',
      expect.stringContaining('aura-grove') as unknown as string
    )
    expect(link?.getAttribute('href')).toMatch(/subscriptions/)
  })

  it('falls back to the account subscriptions tab when there is no slug', () => {
    withArtist({ id: 'a1', commerceEnabled: false })

    render(<SellToggle kind="project" value={false} onChange={jest.fn()} />)

    expect(
      screen.getByText('Start selling').closest('a')?.getAttribute('href')
    ).toMatch(/subscriptions/)
  })

  it('treats a missing artist as not-yet-selling rather than crashing', () => {
    // The context resolves to undefined on first paint.
    withArtist(undefined)

    render(<SellToggle kind="project" value={false} onChange={jest.fn()} />)

    expect(screen.getByText('Start selling')).toBeInTheDocument()
  })

  it('pitches a project in what the artist keeps per sale', () => {
    // A project sells at the one StoreKit price, so the upsell can be exact.
    withArtist({ id: 'a1', slug: 'aura-grove', commerceEnabled: false })

    render(<SellToggle kind="project" value={false} onChange={jest.fn()} />)

    expect(
      screen.getByText('Fans pay $6.99. You keep $3.91 per sale.')
    ).toBeInTheDocument()
  })

  it('pitches posts and tracks by their share, since the artist sets the price', () => {
    withArtist({ id: 'a1', slug: 'aura-grove', commerceEnabled: false })

    render(<SellToggle kind="post" value={false} onChange={jest.fn()} />)

    expect(
      screen.getByText(
        'You set the price and keep 90% of each sale after fees.'
      )
    ).toBeInTheDocument()
    expect(screen.queryByText(/\$6\.99/)).not.toBeInTheDocument()
  })

  it('leaves the numbers out until the terms load', () => {
    // Guessing them would promise a payout the report may not honor.
    ;(useSellingTerms as jest.Mock).mockReturnValue(null)
    withArtist({ id: 'a1', slug: 'aura-grove', commerceEnabled: false })

    render(<SellToggle kind="project" value={false} onChange={jest.fn()} />)

    expect(screen.getByText('Start selling')).toBeInTheDocument()
    expect(screen.queryByText(/Fans pay/)).not.toBeInTheDocument()
  })
})
