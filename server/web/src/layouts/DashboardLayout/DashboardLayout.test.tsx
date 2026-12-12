import { render, screen } from '@redwoodjs/testing/web'

import { useArtist } from 'src/contexts/ArtistContext'

import DashboardLayout from './DashboardLayout'

//   Improve this test with help from the Redwood Testing Doc:
//   https://redwoodjs.com/docs/testing#testing-pages-layouts

jest.mock('src/contexts/ArtistContext', () => ({
  useArtist: jest.fn(),
}))

const mockUseArtist = useArtist as jest.Mock

describe('DashboardLayout', () => {
  beforeEach(() => {
    mockUseArtist.mockReturnValue({
      artist: { slug: 'an-artist', commerceEnabled: false },
      currentUserRole: 'ARTIST',
    })
  })

  it('renders successfully', () => {
    expect(() => render(<DashboardLayout />)).not.toThrow()
  })

  it('shows the commerce nav item to ARTIST users (Finding #5 regression)', () => {
    // Before the fix the item was gated to currentUserRole === 'ADMIN', so a normal artist had
    // no sidebar path to their sales/earnings page.
    render(<DashboardLayout />)
    expect(screen.getByText('Sell on MX')).toBeInTheDocument()
  })

  it('shows Earnings once commerce is enabled for an ARTIST', () => {
    mockUseArtist.mockReturnValue({
      artist: { slug: 'an-artist', commerceEnabled: true },
      currentUserRole: 'ARTIST',
    })
    render(<DashboardLayout />)
    expect(screen.getByText('Earnings')).toBeInTheDocument()
  })

  it('shows the Admin link to ADMIN users only', async () => {
    mockCurrentUser({ id: 'usr1', roles: 'ADMIN' })
    render(<DashboardLayout />)
    expect(await screen.findByText('Admin')).toBeInTheDocument()
  })

  it('hides the Admin link from ARTIST users', async () => {
    mockCurrentUser({ id: 'usr1', roles: 'ARTIST' })
    render(<DashboardLayout />)
    await screen.findByText('Projects')
    expect(screen.queryByText('Admin')).not.toBeInTheDocument()
  })
})
