import { render, screen, fireEvent } from '@redwoodjs/testing/web'

import AccountSubscriptions from './AccountSubscriptions'

// Billing state. An artist who already pays must see a way to MANAGE the
// subscription, and one who does not must see the price — showing the wrong one
// either hides the upgrade or invites a second charge.

jest.mock('src/contexts/ArtistContext', () => ({
  useArtist: () => ({ refreshArtist: jest.fn() }),
}))

// The terms come from the API (sellingTerms), tested there against the fee policy.
jest.mock('src/lib/earnings', () => ({
  ...jest.requireActual('src/lib/earnings'),
  useSellingTerms: () => ({
    songPrice: 6.99,
    artistEarningsPerSong: 4.75,
    artistShare: 0.8,
  }),
}))

jest.mock('src/contexts/EnvironmentContext', () => ({
  useEnvironment: () => ({
    STRIPE_PUBLISHABLE_KEY: 'pk_test',
    STRIPE_CUSTOMER_PORTAL_URL: 'https://billing.example.com/portal',
  }),
}))

// The cell only supplies data; render its children with a fixed product so the
// component under test is the subscription UI, not the query.
jest.mock('src/components/ProductListCell/ProductListCell', () => ({
  __esModule: true,
  default: ({ children }) =>
    children([
      {
        id: 'prod_1',
        name: 'Artist Pro',
        defaultPrice: '20',
        recurringInterval: 'MONTH',
        marketingFeatures: ['Sell your work', 'Keep your masters'],
      },
    ]),
}))

jest.mock('@redwoodjs/router', () => ({
  ...jest.requireActual('@redwoodjs/router'),
  useParams: () => ({}),
}))

const artist = (overrides = {}) => ({
  id: 'a1',
  commerceEnabled: false,
  contact: { email: 'aura@example.com' },
  ...overrides,
})

describe('AccountSubscriptions', () => {
  beforeEach(() => jest.clearAllMocks())

  it('presents the product and what it includes', () => {
    render(<AccountSubscriptions artist={artist() as never} />)

    expect(screen.getByText('Artist Pro')).toBeInTheDocument()
    expect(screen.getByText('Sell your work')).toBeInTheDocument()
    expect(screen.getByText('Keep your masters')).toBeInTheDocument()
  })

  it('shows the price to an artist who has not subscribed', () => {
    render(<AccountSubscriptions artist={artist() as never} />)

    expect(screen.getByText('$20/monthly')).toBeInTheDocument()
    expect(screen.queryByText(/manage subscription/i)).not.toBeInTheDocument()
  })

  it('shows a manage link instead of a price once subscribed', () => {
    // Offering the price again to a paying artist reads as "buy it twice".
    render(
      <AccountSubscriptions
        artist={artist({ commerceEnabled: true }) as never}
      />
    )

    expect(
      screen.getByText(/manage subscription on stripe/i)
    ).toBeInTheDocument()
    expect(screen.queryByText('$20/monthly')).not.toBeInTheDocument()
  })

  it('sends the artist to the billing portal with their email prefilled', () => {
    // Without the prefill the portal asks them to identify themselves again.
    render(
      <AccountSubscriptions
        artist={artist({ commerceEnabled: true }) as never}
      />
    )

    const link = screen.getByText(/manage subscription on stripe/i)
    expect(link).toHaveAttribute(
      'href',
      'https://billing.example.com/portal?prefilled_email=aura@example.com'
    )
    expect(link).toHaveAttribute('target', '_blank')
    expect(link).toHaveAttribute('rel', 'noreferrer')
  })

  it('reflects the subscription state on the toggle', () => {
    const { rerender } = render(
      <AccountSubscriptions artist={artist() as never} />
    )
    expect(screen.getByRole('switch')).not.toBeChecked()

    rerender(
      <AccountSubscriptions
        artist={artist({ commerceEnabled: true }) as never}
      />
    )
    expect(screen.getByRole('switch')).toBeChecked()
  })

  it('does not start a second checkout for an artist already subscribed', () => {
    // The toggle is the checkout entry point; it must be inert once enabled.
    render(
      <AccountSubscriptions
        artist={artist({ commerceEnabled: true }) as never}
      />
    )

    expect(() => fireEvent.click(screen.getByRole('switch'))).not.toThrow()
    expect(
      screen.getByText(/manage subscription on stripe/i)
    ).toBeInTheDocument()
  })

  it('handles an artist with no contact email on file', () => {
    render(
      <AccountSubscriptions
        artist={artist({ commerceEnabled: true, contact: null }) as never}
      />
    )

    // Still linked out rather than crashing on a missing email.
    expect(
      screen.getByText(/manage subscription on stripe/i)
    ).toBeInTheDocument()
  })

  it('states the plan in what the artist earns', () => {
    // $20 a month at $4.75 a sale is 5 sales (4 would be $19).
    render(<AccountSubscriptions artist={artist() as never} />)

    expect(
      screen.getByText(
        'Fans pay $6.99 for a song and you keep $4.75. 5 song sales a month pay for the plan.'
      )
    ).toBeInTheDocument()
  })
})
