import { useState } from 'react'

import { gql, useQuery } from '@apollo/client'

import { Link, routes } from '@redwoodjs/router'
import { MetaTags } from '@redwoodjs/web'

import { useAuth } from 'src/auth'
import DeleteArtistButton from 'src/components/DeleteArtistButton/DeleteArtistButton'
import DeleteUserButton from 'src/components/DeleteUserButton/DeleteUserButton'
import { Input } from 'src/ui/input'
import { Skeleton } from 'src/ui/skeleton'

const ADMIN_ACCOUNTS_QUERY = gql`
  query AdminAccountsQuery {
    artists: adminGetArtists {
      id
      name
      slug
    }
    users: adminGetUsers {
      id
      phone
      roles
      lastSeenAt
    }
  }
`

type AdminArtist = { id: string; name: string; slug: string }
type AdminUser = {
  id: string
  phone?: string
  roles?: string
  lastSeenAt?: string
}

const digitsOf = (value?: string) => (value ?? '').replace(/\D/g, '')

const AdminPage = () => {
  const { currentUser } = useAuth()
  const [search, setSearch] = useState('')
  const { data, loading, error } = useQuery(ADMIN_ACCOUNTS_QUERY)

  const term = search.trim().toLowerCase()
  const termDigits = digitsOf(term)

  const artists: AdminArtist[] = (data?.artists ?? []).filter(
    (artist: AdminArtist) =>
      !term ||
      artist.name.toLowerCase().includes(term) ||
      artist.slug.toLowerCase().includes(term)
  )

  // Phones are stored as E.164 (+15551234567), so compare digits only and let
  // "555-123" or "(555) 123" match.
  const users: AdminUser[] = (data?.users ?? []).filter(
    (user: AdminUser) =>
      !term ||
      user.id.toLowerCase().startsWith(term) ||
      (termDigits && digitsOf(user.phone).includes(termDigits))
  )

  return (
    <>
      <MetaTags title="Admin" description="Admin" />

      <div className="mx-auto w-full max-w-5xl">
        <header className="mb-6">
          <p className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground">
            Admin
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight">
            Accounts
          </h1>
        </header>

        <Input
          type="search"
          aria-label="Search artists and accounts"
          placeholder="Search by artist name, slug, or phone"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="mb-8 max-w-md"
        />

        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error.message}
          </p>
        )}

        {loading ? (
          <div role="status" aria-live="polite" className="space-y-3">
            <span className="sr-only">Loading accounts&hellip;</span>
            {Array.from({ length: 6 }).map((_, index) => (
              <Skeleton
                key={index}
                aria-hidden="true"
                className="h-12 rounded-none"
              />
            ))}
          </div>
        ) : (
          <div className="space-y-10">
            <section aria-labelledby="admin-artists">
              <h2
                id="admin-artists"
                className="mb-3 text-lg font-semibold tracking-tight"
              >
                Artists ({artists.length})
              </h2>
              <ul className="divide-y divide-border border-y border-border">
                {artists.map((artist) => (
                  <li
                    key={artist.id}
                    className="flex items-center justify-between gap-4 py-3"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">
                        {artist.name}
                      </p>
                      <p className="truncate font-mono text-xs text-muted-foreground">
                        {artist.slug}
                      </p>
                    </div>
                    <div className="flex flex-none items-center gap-3">
                      <Link
                        to={routes.projects_artist({ artistSlug: artist.slug })}
                        className="text-sm font-medium text-muted-foreground hover:text-foreground"
                      >
                        Projects
                      </Link>
                      <DeleteArtistButton artist={artist} />
                    </div>
                  </li>
                ))}
              </ul>
            </section>

            <section aria-labelledby="admin-users">
              <h2
                id="admin-users"
                className="mb-3 text-lg font-semibold tracking-tight"
              >
                Accounts ({users.length})
              </h2>
              <ul className="divide-y divide-border border-y border-border">
                {users.map((user) => (
                  <li
                    key={user.id}
                    className="flex items-center justify-between gap-4 py-3"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">
                        {user.phone ?? 'No phone'}
                      </p>
                      <p className="truncate font-mono text-xs text-muted-foreground">
                        {user.roles ?? 'FAN'}
                        {user.lastSeenAt &&
                          ` · last seen ${new Date(
                            user.lastSeenAt
                          ).toLocaleDateString()}`}
                      </p>
                    </div>
                    {/* deleteUser lets you delete yourself, which would lock
                        you out of this page. */}
                    {user.id !== currentUser?.id && (
                      <DeleteUserButton user={user} />
                    )}
                  </li>
                ))}
              </ul>
            </section>
          </div>
        )}
      </div>
    </>
  )
}

export default AdminPage
