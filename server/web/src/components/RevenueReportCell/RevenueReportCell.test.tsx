import { render, screen } from '@redwoodjs/testing/web'

import { Loading, Empty, Failure, Success } from './RevenueReportCell'
import { standard } from './RevenueReportCell.mock'

// This cell is where an artist reads what they have earned, so the assertions
// are about the NUMBERS reaching the screen in a readable form — not merely that
// the component mounts. A silent formatting regression here misreports income.

const successProps = () =>
  ({ revenueReport: standard().revenueReport } as never)

describe('RevenueReportCell Success', () => {
  it('formats money as USD with cents', () => {
    render(<Success {...successProps()} />)

    // lifetimeEarnings 48210 and grossRevenue 61540 in the mock.
    expect(screen.getByText('$48,210.00')).toBeInTheDocument()
    expect(screen.getByText('$61,540.00')).toBeInTheDocument()
  })

  it('formats counts with thousands separators and no currency', () => {
    render(<Success {...successProps()} />)

    expect(screen.getByText('4,128')).toBeInTheDocument()
    expect(screen.getByText('312')).toBeInTheDocument()
  })

  it('labels every figure so a number is never shown bare', () => {
    render(<Success {...successProps()} />)

    expect(screen.getByText('Lifetime earnings')).toBeInTheDocument()
    expect(screen.getByText('Gross revenue')).toBeInTheDocument()
    expect(screen.getByText('Units sold')).toBeInTheDocument()
    expect(screen.getByText('Premium purchases')).toBeInTheDocument()
  })

  it('says the figures are delayed and gross', () => {
    // The artist is reading income. Dropping this caveat would make a delayed,
    // pre-fee number look like settled take-home pay.
    render(<Success {...successProps()} />)

    expect(screen.getByText(/data delayed/i)).toBeInTheDocument()
    expect(screen.getByText(/gross sales/i)).toBeInTheDocument()
  })

  it('renders $0.00 rather than NaN when a figure is missing', () => {
    // The formatters coerce with `Number(value) || 0`. An artist with no sales
    // yet, or a partial payload, must see a zero — never "$NaN".
    const report = standard().revenueReport
    render(
      <Success
        {...({
          revenueReport: {
            ...report,
            lifetimeEarnings: null,
            grossRevenue: undefined,
            lifetimeUnitSales: null,
            premiumPurchases: null,
          },
        } as never)}
      />
    )

    expect(screen.getAllByText('$0.00')).toHaveLength(2)
    expect(screen.getAllByText('0')).toHaveLength(2)
    expect(screen.queryByText(/NaN/)).not.toBeInTheDocument()
  })
})

describe('RevenueReportCell states', () => {
  it('announces loading to assistive tech', () => {
    render(<Loading />)

    const status = screen.getByRole('status')
    expect(status).toHaveAttribute('aria-live', 'polite')
    expect(screen.getByText(/loading earnings/i)).toBeInTheDocument()
  })

  it('explains an empty report instead of showing a blank panel', () => {
    render(<Empty />)

    expect(screen.getByText('No earnings to show yet.')).toBeInTheDocument()
  })

  it('surfaces the underlying reason on failure', () => {
    render(
      <Failure error={new Error('upstream exploded')} {...({} as never)} />
    )

    expect(screen.getByText(/couldn.t load earnings/i)).toBeInTheDocument()
    expect(screen.getByText(/upstream exploded/)).toBeInTheDocument()
  })
})
