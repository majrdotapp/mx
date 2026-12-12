import { useState } from 'react'

import { gql, useQuery } from '@apollo/client'
import {
  BarChart3,
  Check,
  ChevronsUpDown,
  ExternalLink,
  FolderOpen,
  LogOut,
  Menu,
  Settings,
  Shield,
  User,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'

import {
  NavLink,
  navigate,
  routes,
  useLocation,
  useParams,
} from '@redwoodjs/router'

import { useAuth } from 'src/auth'
import { useArtist } from 'src/contexts/ArtistContext'
import { SELL_PLAN_NAME } from 'src/lib/earnings'
import { PRODUCT } from 'src/lib/product'
import { cn } from 'src/lib/utils'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from 'src/ui/dropdown-menu'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
  SheetTrigger,
} from 'src/ui/sheet'

type DashboardLayoutProps = {
  children?: React.ReactNode
}

type NavItem = {
  name: string
  icon: LucideIcon
  route: string
  matchParams?: Record<string, unknown>[]
}

const SIDEBAR_ARTISTS_QUERY = gql`
  query SidebarArtistsQuery {
    artists: adminGetArtists {
      id
      name
      slug
    }
  }
`

const sectionRoute: Record<
  string,
  (params: { artistSlug: string; tab?: string }) => string
> = {
  projects: routes.projects_artist,
  earnings: routes.earnings_artist,
  profile: routes.profile_artist,
  account: routes.account_artist,
}

const initials = (name?: string) =>
  (name ?? '')
    .split(' ')
    .map((word) => word[0])
    .filter(Boolean)
    .slice(0, 2)
    .join('')
    .toUpperCase() || '—'

const navLinkBase =
  'flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground'
const navLinkActive =
  'bg-primary text-primary-foreground hover:bg-primary hover:text-primary-foreground'

const DashboardLayout = ({ children }: DashboardLayoutProps) => {
  const { artist, currentUserRole } = useArtist()
  const { logOut, isAuthenticated, hasRole } = useAuth()
  const { artistSlug } = useParams()
  const { pathname, search } = useLocation()
  const [mobileOpen, setMobileOpen] = useState(false)

  const { data } = useQuery(SIDEBAR_ARTISTS_QUERY, { skip: !isAuthenticated })
  const artists: Array<{ id: string; name: string; slug: string }> =
    data?.artists ?? []

  const section = pathname.split('/')[1] || 'projects'
  const switchArtist = (slug: string) => {
    const make = sectionRoute[section] ?? routes.projects_artist
    const tab = new URLSearchParams(search).get('tab')
    navigate(make({ artistSlug: slug, ...(tab ? { tab } : {}) }))
  }

  const commerceItem: NavItem = artist?.commerceEnabled
    ? {
        name: 'Earnings',
        icon: BarChart3,
        route: artistSlug
          ? routes.earnings_artist({ artistSlug })
          : routes.earnings(),
      }
    : {
        name: SELL_PLAN_NAME,
        icon: BarChart3,
        route: artistSlug
          ? routes.account_artist({ artistSlug, tab: 'subscriptions' })
          : routes.account({ tab: 'subscriptions' }),
        matchParams: [{ tab: 'subscriptions' }],
      }

  const navItems: NavItem[] = [
    {
      name: 'Projects',
      icon: FolderOpen,
      route: artistSlug
        ? routes.projects_artist({ artistSlug })
        : routes.projects(),
    },
    // Earnings (or the Sell on MX upsell) belongs to every artist's own dashboard, not just an
    // admin view: the earnings route + query are available to ARTIST users, so gating the nav
    // item to admins leaves normal artists with no sidebar path to their sales page.
    ...(currentUserRole === 'ADMIN' || currentUserRole === 'ARTIST'
      ? [commerceItem]
      : []),
    {
      name: 'Artist Profile',
      icon: User,
      route: artistSlug
        ? routes.profile_artist({ artistSlug })
        : routes.profile(),
    },
    {
      name: 'Account',
      icon: Settings,
      route: artist
        ? routes.account_artist({ artistSlug: artist.slug })
        : routes.account(),
      matchParams: [{ tab: undefined }],
    },
    // hasRole, not currentUserRole: that comes from adminGetArtist, which only
    // loads once an artist is selected, and /admin has no artist in its URL.
    ...(hasRole('ADMIN')
      ? [{ name: 'Admin', icon: Shield, route: routes.admin() }]
      : []),
  ]

  const marketingHref =
    typeof location !== 'undefined'
      ? `${location.protocol}//${location.host.replace(/^artists\./, '')}`
      : 'https://getmx.app'

  const sidebar = (onNavigate?: () => void) => (
    <div className="flex h-full flex-col gap-6 p-4">
      <a
        href={marketingHref}
        className="px-2 text-2xl font-semibold tracking-tight text-foreground"
      >
        {PRODUCT.displayName}
      </a>

      <DropdownMenu>
        <DropdownMenuTrigger
          aria-label="Switch artist"
          className="flex w-full items-center gap-2 rounded-md border border-input px-2 py-2 text-left transition-colors hover:bg-accent focus:outline-none focus-visible:ring-1 focus-visible:ring-ring"
        >
          <span className="flex h-7 w-7 flex-none items-center justify-center bg-primary text-[10px] font-semibold text-primary-foreground">
            {initials(artist?.name)}
          </span>
          <span className="min-w-0 flex-1 truncate text-sm font-medium">
            {artist?.name ?? 'Select artist'}
          </span>
          <ChevronsUpDown className="h-4 w-4 flex-none text-muted-foreground" />
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="start"
          className="max-h-[var(--radix-dropdown-menu-content-available-height)] w-56 overflow-y-auto"
        >
          <DropdownMenuLabel className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground">
            Artists
          </DropdownMenuLabel>
          <DropdownMenuSeparator />
          {artists.map((option) => (
            <DropdownMenuItem
              key={option.id}
              onClick={() => {
                switchArtist(option.slug)
                onNavigate?.()
              }}
              className="gap-2"
            >
              <Check
                className={cn(
                  'h-4 w-4',
                  option.slug === artist?.slug ? 'opacity-100' : 'opacity-0'
                )}
              />
              <span className="truncate">{option.name}</span>
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>

      <nav className="flex flex-col gap-1">
        {navItems.map((item) => (
          <NavLink
            key={item.name}
            to={item.route}
            onClick={onNavigate}
            className={navLinkBase}
            activeClassName={cn(navLinkBase, navLinkActive)}
            activeMatchParams={item.matchParams}
          >
            <item.icon className="h-4 w-4 flex-none" />
            {item.name}
          </NavLink>
        ))}
      </nav>

      <div className="mt-auto flex flex-col gap-1 border-t border-border pt-4">
        <a
          href="https://getmx.app/support#artists-create-account"
          target="_blank"
          rel="noreferrer"
          className={navLinkBase}
        >
          <ExternalLink className="h-4 w-4 flex-none" />
          Getting started
        </a>
        <a href={`mailto:${PRODUCT.supportEmail}`} className={navLinkBase}>
          <User className="h-4 w-4 flex-none" />
          Email support
        </a>
        <button
          onClick={logOut}
          className={cn(navLinkBase, 'w-full text-left')}
        >
          <LogOut className="h-4 w-4 flex-none" />
          Sign out
        </button>
      </div>
    </div>
  )

  return (
    <div className="flex min-h-screen bg-background text-foreground">
      <aside className="sticky top-0 hidden h-screen w-60 flex-none border-r border-border lg:block">
        {sidebar()}
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center justify-between border-b border-border px-4 py-3 lg:hidden">
          <a
            href={marketingHref}
            className="text-xl font-semibold tracking-tight"
          >
            {PRODUCT.displayName}
          </a>
          <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
            <SheetTrigger
              aria-label="Open menu"
              className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-input"
            >
              <Menu className="h-5 w-5" />
            </SheetTrigger>
            <SheetContent side="left" className="w-72 p-0">
              <SheetTitle className="sr-only">Navigation</SheetTitle>
              <SheetDescription className="sr-only">
                Switch artist and move between dashboard sections.
              </SheetDescription>
              {sidebar(() => setMobileOpen(false))}
            </SheetContent>
          </Sheet>
        </header>

        <main className="flex-1 px-4 py-6 sm:px-6 lg:px-10">{children}</main>
      </div>
    </div>
  )
}

export default DashboardLayout
