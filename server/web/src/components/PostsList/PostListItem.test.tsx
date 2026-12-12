import { render, screen, fireEvent } from '@redwoodjs/testing/web'

import PostListItem from './PostListItem'

// A post's media grid. Images and videos are flattened into ONE tile list — a
// video contributes its poster frame — so the count and the source of each tile
// are the things worth pinning. The cover action is image-only: a video poster
// is a derived frame, not a file that can stand in as the project cover.

const post = (overrides = {}) => ({
  id: 'p1',
  images: [
    { id: 'img1', path: 'a.webp' },
    { id: 'img2', path: 'b.webp' },
  ],
  videos: [{ id: 'vid1', poster: { id: 'poster1', path: 'v.webp' } }],
  ...overrides,
})

const renderItem = (props = {}) =>
  render(
    <ul>
      <PostListItem
        artistSlug="aura-grove"
        projectId="s1"
        post={post()}
        selectedPost={null}
        onSelect={jest.fn()}
        {...props}
      />
    </ul>
  )

describe('PostListItem', () => {
  it('renders one tile per image and per video', () => {
    const { container } = renderItem()

    expect(container.querySelectorAll('li')).toHaveLength(3)
  })

  it('renders a video from its poster frame, not the video file', () => {
    const { container } = renderItem()
    const sources = Array.from(container.querySelectorAll('object')).map((o) =>
      o.getAttribute('data')
    )

    expect(sources.some((s) => s?.endsWith('v.webp'))).toBe(true)
    expect(sources.filter(Boolean)).toHaveLength(3)
  })

  it('offers the cover action for images only', () => {
    // Two images, one video — so two "Set Cover" affordances, not three.
    renderItem()

    expect(screen.getAllByText('Set Cover')).toHaveLength(2)
  })

  it('offers the profile action for every tile', () => {
    renderItem()

    expect(screen.getAllByText('Set Profile')).toHaveLength(3)
  })

  it('selects the whole post from any of its tiles', () => {
    // Queried by element rather than by role+name: the tile buttons wrap an
    // <object> and carry no accessible name, so there is nothing to select them
    // by. Worth fixing separately — a screen reader announces a row of
    // identical unnamed buttons.
    const onSelect = jest.fn()
    const p = post()
    const { container } = renderItem({ post: p, onSelect })

    const tiles = container.querySelectorAll('li > button')
    expect(tiles).toHaveLength(3)

    fireEvent.click(tiles[2])
    expect(onSelect).toHaveBeenCalledWith(p)
  })

  it('marks the tiles of the selected post', () => {
    const p = post()
    const { container } = renderItem({ post: p, selectedPost: { id: 'p1' } })

    for (const li of Array.from(container.querySelectorAll('li'))) {
      expect(li.className).toContain('border-primary')
    }
  })

  it('leaves the tiles unmarked when another post is selected', () => {
    const { container } = renderItem({ selectedPost: { id: 'other' } })

    for (const li of Array.from(container.querySelectorAll('li'))) {
      expect(li.className).toContain('border-transparent')
    }
  })

  it('renders nothing for a post with no media', () => {
    const { container } = renderItem({
      post: post({ images: [], videos: [] }),
    })

    expect(container.querySelectorAll('li')).toHaveLength(0)
  })
})
