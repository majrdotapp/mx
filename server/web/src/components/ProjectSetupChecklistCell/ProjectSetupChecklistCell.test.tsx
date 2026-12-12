import { render, screen } from '@redwoodjs/testing/web'

import { useArtist } from 'src/contexts/ArtistContext'

import { Success } from './ProjectSetupChecklistCell'

jest.mock('src/contexts/ArtistContext', () => ({
  useArtist: jest.fn(),
}))

// The terms come from the API (sellingTerms), tested there against the fee
// policy. $3.91 is not the default, so a hard-coded copy would fail here.
jest.mock('src/lib/earnings', () => ({
  ...jest.requireActual('src/lib/earnings'),
  useSellingTerms: () => ({
    songPrice: 6.99,
    artistEarningsPerSong: 3.91,
    artistShare: 0.8,
  }),
}))

const mockUseArtist = useArtist as jest.Mock

// What every new project starts with: one stock placeholder post, no tracks.
const placeholderPost = {
  id: 'p0',
  images: [{ id: 'i0', path: 'defaults/post.webp' }],
  videos: [],
}

const aProject = (overrides = {}) => ({
  id: 's1',
  tier: 'FREE',
  posts: [placeholderPost],
  tracks: [],
  uploads: [],
  ...overrides,
})

const upload = (status: string, contentType: string) => ({
  id: `${status}-${contentType}`,
  status,
  contentType,
})

const artist = (commerceEnabled: boolean) =>
  mockUseArtist.mockReturnValue({
    artist: { slug: 'holdfast', commerceEnabled },
  })

const isDone = (title: string) =>
  screen.getByText(title).classList.contains('line-through')

describe('ProjectSetupChecklist', () => {
  beforeEach(() => jest.clearAllMocks())

  it('does not count the placeholder post as the artist having posted', () => {
    artist(false)

    render(<Success project={aProject()} />)

    expect(isDone('Add your song')).toBe(false)
    expect(isDone('Add behind-the-scenes posts')).toBe(false)
  })

  it('counts media that is still encoding', () => {
    // adminPosts and adminTracks return READY rows only, so a post or track
    // still encoding is visible only as its upload. Without this the artist is
    // told to upload again what is already on its way.
    artist(false)

    render(
      <Success
        project={aProject({
          uploads: [
            upload('PROCESSING', 'video/quicktime'),
            upload('UPLOADED', 'audio/mpeg'),
          ],
        })}
      />
    )

    expect(isDone('Add behind-the-scenes posts')).toBe(true)
    expect(isDone('Add your song')).toBe(true)
  })

  it('does not count an upload that failed or already finished', () => {
    // A finished upload is a READY post or track and is counted there; one
    // left behind by a deleted post must not keep the step done.
    artist(false)

    render(
      <Success
        project={aProject({
          uploads: [
            upload('FAILED', 'image/jpeg'),
            upload('PROCESSED', 'audio/mpeg'),
          ],
        })}
      />
    )

    expect(isDone('Add behind-the-scenes posts')).toBe(false)
    expect(isDone('Add your song')).toBe(false)
  })

  it('ends in selling, stated in what the artist keeps', () => {
    artist(false)

    render(<Success project={aProject()} />)

    expect(screen.getByText('Start selling', { selector: 'p' })).toBeVisible()
    expect(
      screen.getByText(/Fans pay \$6\.99 and you keep \$3\.91 per sale\./)
    ).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Start selling' })).toHaveAttribute(
      'href',
      expect.stringMatching(/holdfast.*subscriptions|subscriptions.*holdfast/)
    )
  })

  it('points an artist who can sell at the Sell switch', () => {
    artist(true)

    render(<Success project={aProject()} />)

    expect(
      screen.getByText('Turn on Sell at the top of this project.')
    ).toBeInTheDocument()
  })

  it('disappears once the project is set up and selling', () => {
    artist(true)

    const { container } = render(
      <Success
        project={aProject({
          tier: 'PAID',
          tracks: [{ id: 't1' }],
          posts: [
            {
              id: 'p1',
              images: [{ id: 'i1', path: 'mx/holdfast/encoded/image/1.webp' }],
              videos: [],
            },
          ],
        })}
      />
    )

    expect(container).toBeEmptyDOMElement()
  })
})
