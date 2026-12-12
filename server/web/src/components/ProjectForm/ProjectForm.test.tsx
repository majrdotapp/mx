import { render, screen } from '@redwoodjs/testing/web'

import { useArtist } from 'src/contexts/ArtistContext'

import ProjectForm from './ProjectForm'

jest.mock('src/contexts/ArtistContext', () => ({
  useArtist: jest.fn(),
}))

jest.mock('src/lib/earnings', () => ({
  ...jest.requireActual('src/lib/earnings'),
  useSellingTerms: () => ({
    songPrice: 6.99,
    artistEarningsPerSong: 4.75,
    artistShare: 0.8,
  }),
}))

const mockUseArtist = useArtist as jest.Mock

const aProject = (overrides = {}) => ({
  id: 'e6a5f780-88e3-4bd9-bab3-43d53fd7d829',
  title: 'Real Life',
  slug: 'real-life',
  tier: 'FREE',
  price: null,
  status: 'RELEASED',
  coverImage: { id: 'an-image', path: 'mx/an-artist/encoded/image/cover.webp' },
  ...overrides,
})

describe('ProjectForm', () => {
  beforeEach(() => {
    mockUseArtist.mockReturnValue({
      artist: { slug: 'holdfast', commerceEnabled: false },
      currentUserRole: 'ARTIST',
    })
  })

  it('renders a project that has a cover image', () => {
    render(<ProjectForm project={aProject()} />)

    expect(screen.getByText('Real Life')).toBeInTheDocument()
  })

  it('renders a project with no cover image (regression)', () => {
    // `coverImage: Image` is nullable in the SDL and `cover_image_id` is nullable
    // in the database, so a project can genuinely have none. Reading `.path` off
    // null threw during render, and ProjectForm sits at the top of every project
    // page — so the artist lost the whole page to the fatal error boundary.
    expect(() =>
      render(<ProjectForm project={aProject({ coverImage: null })} />)
    ).not.toThrow()

    expect(screen.getByText('Real Life')).toBeInTheDocument()
  })

  it('offers selling to an artist, not only to admins', () => {
    // Sell used to render for ADMIN only, so an artist editing their own
    // project never saw that it could be sold.
    render(<ProjectForm project={aProject()} />)

    expect(screen.getByText('Start selling')).toBeInTheDocument()
  })

  it('gives an artist who can sell the Sell switch', () => {
    mockUseArtist.mockReturnValue({
      artist: { slug: 'holdfast', commerceEnabled: true },
      currentUserRole: 'ARTIST',
    })

    render(<ProjectForm project={aProject({ tier: 'PAID', price: '6.99' })} />)

    expect(screen.getByText('Sell')).toBeInTheDocument()
    expect(screen.queryByText('Start selling')).not.toBeInTheDocument()
  })
})
