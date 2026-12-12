import { Link, routes } from '@redwoodjs/router'

import Toggle from 'src/components/Toggle'
import { useArtist } from 'src/contexts/ArtistContext'
import type { SellingTerms } from 'src/lib/earnings'
import { dollars, percent, useSellingTerms } from 'src/lib/earnings'

interface SellToggleProps {
  value: boolean
  onChange: (value: boolean) => void
  // What is being sold. A project (song) sells at the one StoreKit price; posts
  // and tracks sell at a price the artist sets.
  kind: 'project' | 'post' | 'track'
}

const pitch = (kind: SellToggleProps['kind'], terms: SellingTerms) =>
  kind === 'project'
    ? `Fans pay ${dollars(terms.songPrice)}. You keep ${dollars(
        terms.artistEarningsPerSong
      )} per sale.`
    : `You set the price and keep ${percent(
        terms.artistShare
      )} of each sale after fees.`

// Every artist sees this where they edit content. With the Sell on MX plan it is
// the Sell switch; without it, it is the way in to the plan, stated in what the
// artist earns.
const SellToggle = ({ value, onChange, kind }: SellToggleProps) => {
  const { artist } = useArtist()
  const terms = useSellingTerms()

  if (artist?.commerceEnabled) {
    return (
      <Toggle value={value} onChange={onChange}>
        Sell
      </Toggle>
    )
  }

  return (
    <div className="flex w-full flex-col gap-1">
      <Link
        className="w-full rounded-md bg-primary px-4 py-2 text-center text-sm font-semibold text-primary-foreground shadow-sm hover:bg-primary/90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        to={
          artist?.slug
            ? routes.account_artist({
                artistSlug: artist.slug,
                tab: 'subscriptions',
              })
            : routes.account({ tab: 'subscriptions' })
        }
      >
        Start selling
      </Link>
      {terms ? (
        <p className="text-xs text-muted-foreground">{pitch(kind, terms)}</p>
      ) : null}
    </div>
  )
}

export default SellToggle
