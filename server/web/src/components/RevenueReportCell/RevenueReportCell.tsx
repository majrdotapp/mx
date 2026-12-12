import type {
  FindRevenueReportQuery,
  FindRevenueReportQueryVariables,
} from 'types/graphql'

import type { CellSuccessProps, CellFailureProps } from '@redwoodjs/web'

import StatCard from 'src/components/StatCard/StatCard'
import { Skeleton } from 'src/ui/skeleton'

import RevenueChart from '../RevenueChart/RevenueChart'

export const QUERY = gql`
  query FindRevenueReportQuery($artistId: UUID) {
    revenueReport: revenueReport(artistId: $artistId) {
      createdAt
      artist {
        id
        name
      }

      transactions {
        id
        amount
        createdAt
      }

      releases
      lifetimeUnitSales
      premiumPurchases
      grossRevenue
      lifetimeEarnings
    }
  }
`

const usd = (value: number | string) =>
  new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number(value) || 0)

const count = (value: number | string) =>
  new Intl.NumberFormat('en-US').format(Number(value) || 0)

export const Loading = () => (
  <div role="status" aria-live="polite">
    <span className="sr-only">Loading earnings&hellip;</span>
    <div aria-hidden="true" className="space-y-6">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {Array.from({ length: 4 }).map((_, index) => (
          <Skeleton key={index} className="h-[92px] rounded-none" />
        ))}
      </div>
      <Skeleton className="h-72 rounded-none" />
    </div>
  </div>
)

export const Empty = () => (
  <p className="py-12 text-center text-sm text-muted-foreground">
    No earnings to show yet.
  </p>
)

export const Failure = ({
  error,
}: CellFailureProps<FindRevenueReportQueryVariables>) => (
  <p className="py-12 text-center text-sm text-destructive">
    Couldn&rsquo;t load earnings. {error?.message}
  </p>
)

export const Success = ({
  revenueReport,
}: CellSuccessProps<
  FindRevenueReportQuery,
  FindRevenueReportQueryVariables
>) => {
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <StatCard
          tone="invert"
          label="Lifetime earnings"
          value={usd(revenueReport.lifetimeEarnings)}
        />
        <StatCard
          label="Gross revenue"
          value={usd(revenueReport.grossRevenue)}
        />
        <StatCard
          label="Units sold"
          value={count(revenueReport.lifetimeUnitSales)}
        />
        <StatCard
          label="Premium purchases"
          value={count(revenueReport.premiumPurchases)}
        />
      </div>

      <div className="border border-border p-4">
        <RevenueChart key={revenueReport.artist.id} data={revenueReport} />
      </div>

      <p className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground">
        Data delayed ~5 min &middot; figures are gross sales
      </p>
    </div>
  )
}
