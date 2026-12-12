import { useEffect } from 'react'

import { routes, navigate } from '@redwoodjs/router'
import { MetaTags } from '@redwoodjs/web'

import RevenueReportCell from 'src/components/RevenueReportCell/RevenueReportCell'
import { useArtist, useRedirectToFirstArtist } from 'src/contexts/ArtistContext'
import { Skeleton } from 'src/ui/skeleton'

const RevenuePage = () => {
  const { artist } = useArtist()
  useRedirectToFirstArtist(routes.earnings_artist)

  useEffect(() => {
    if (artist?.commerceEnabled === false) {
      navigate(
        routes.account_artist({
          artistSlug: artist.slug,
          tab: 'subscriptions',
        }),
        { replace: true }
      )
    }
  }, [artist])

  return (
    <>
      <MetaTags title="Earnings" description="Earnings" />

      <div className="mx-auto w-full max-w-5xl">
        <header className="mb-6">
          <p className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground">
            Earnings
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight">
            {artist?.name ?? <Skeleton className="h-8 w-48" />}
          </h1>
        </header>

        {artist ? (
          <RevenueReportCell artistId={artist.id} />
        ) : (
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
        )}
      </div>
    </>
  )
}

export default RevenuePage
