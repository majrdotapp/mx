import { NavLink, routes, useParams } from '@redwoodjs/router'
import { MetaTags } from '@redwoodjs/web'

import AccountDetails from 'src/components/AccountDetails/AccountDetails'
import AccountSubscriptions from 'src/components/AccountSubscriptions/AccountSubscriptions'
import { useArtist, useRedirectToFirstArtist } from 'src/contexts/ArtistContext'
import { cn } from 'src/lib/utils'
import { Skeleton } from 'src/ui/skeleton'

const navItemBase =
  'border-b-2 border-transparent px-1 py-2 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground'
const navItemActive = 'border-foreground text-foreground'

const AccountNav = () => {
  const { artistSlug } = useParams()

  return (
    <nav className="flex gap-6 border-b border-border">
      <NavLink
        className={navItemBase}
        activeClassName={cn(navItemBase, navItemActive)}
        activeMatchParams={[{ tab: undefined }]}
        to={
          artistSlug ? routes.account_artist({ artistSlug }) : routes.account()
        }
      >
        Account details
      </NavLink>
      <NavLink
        className={navItemBase}
        activeClassName={cn(navItemBase, navItemActive)}
        activeMatchParams={[{ tab: 'subscriptions' }]}
        to={
          artistSlug
            ? routes.account_artist({ artistSlug, tab: 'subscriptions' })
            : routes.account({ tab: 'subscriptions' })
        }
      >
        Subscriptions
      </NavLink>
    </nav>
  )
}

const ActiveTab = ({ artist, tab }) => {
  switch (tab) {
    case 'subscriptions':
      return <AccountSubscriptions artist={artist} />
    default:
      return <AccountDetails contact={artist.contact} />
  }
}

const AccountPage = ({ tab }) => {
  const { artist } = useArtist()
  useRedirectToFirstArtist(routes.account_artist)

  return (
    <>
      <MetaTags title="Account" description="Account" />

      <div className="mx-auto w-full max-w-4xl">
        <header className="mb-4">
          <p className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground">
            Account
          </p>
        </header>

        <AccountNav />

        <div className="pt-6">
          {artist ? (
            <ActiveTab artist={artist} tab={tab} />
          ) : (
            <Skeleton className="h-96 rounded-none" />
          )}
        </div>
      </div>
    </>
  )
}

export default AccountPage
