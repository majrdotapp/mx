import React, { createContext, useEffect } from 'react'

import { gql, useLazyQuery, useQuery } from '@apollo/client'
import type { GetArtistQuery } from 'types/graphql'

import { navigate, routes, useLocation, useParams } from '@redwoodjs/router'

import { useAuth } from 'src/auth'

export type Artist = GetArtistQuery['adminGetArtist']['artist']

export type ArtistContextType = {
  artist: Artist
  refreshArtist: () => void
  currentUserRole: string
}

const ArtistContext = createContext<ArtistContextType>(null)

export const GET_ARTIST_QUERY = gql`
  query GetArtistQuery($slug: String) {
    adminGetArtist(slug: $slug) {
      artist {
        id
        createdAt
        name
        slug
        storeUrl
        commerceEnabled
        coverImage {
          id
          path
        }
        coverVideo {
          poster {
            id
            path
          }
        }
        songs {
          id
          title
          slug
          coverImage {
            id
            path
          }
        }
        members {
          id
          email
          phone
        }
        contact {
          id
          firstName
          lastName
          company
          title
          email
          phone
          country
          street
          street2
          city
          state
          zip
        }
      }
      currentUserRole
    }
  }
`

export const ArtistProvider = ({ children }) => {
  const { artistSlug } = useParams()

  const [refreshArtist, { data }] = useLazyQuery(GET_ARTIST_QUERY, {
    variables: { slug: artistSlug },
  })

  const { adminGetArtist } = data || {}

  useEffect(() => {
    if (artistSlug) {
      refreshArtist()
    }
  }, [artistSlug, refreshArtist])

  return (
    <ArtistContext.Provider
      value={{
        artist: adminGetArtist?.artist,
        refreshArtist,
        currentUserRole: adminGetArtist?.currentUserRole,
      }}
    >
      {children}
    </ArtistContext.Provider>
  )
}

const FIRST_ARTIST_QUERY = gql`
  query FirstArtistQuery {
    artists: adminGetArtists {
      id
      slug
    }
  }
`

// Slugless base routes (/profile, /account, /earnings) carry no artistSlug, so
// the page would otherwise sit on a loading skeleton forever. Redirect to the
// first artist's slug route — the behavior the old ArtistSelector provided.
// Opt-in per page (not inside ArtistProvider, which also wraps ProjectsPage,
// and ProjectsPage already self-redirects via ProjectsRail). The current query
// string is preserved so e.g. /account?tab=subscriptions keeps its tab.
export const useRedirectToFirstArtist = (
  makeRoute: (params: { artistSlug: string }) => string
) => {
  const { currentUser } = useAuth()
  const { artistSlug } = useParams()
  const { search } = useLocation()
  const { data, loading } = useQuery(FIRST_ARTIST_QUERY, { skip: !!artistSlug })
  const artists = data?.artists
  const firstSlug: string | undefined = artists?.[0]?.slug

  useEffect(() => {
    if (artistSlug || loading) return
    if (firstSlug) {
      navigate(makeRoute({ artistSlug: firstSlug }) + search, { replace: true })
    } else if (artists && artists.length === 0 && currentUser?.phone) {
      // No artist yet (e.g. a swallowed bootstrap failure) — recover to signup,
      // mirroring the old ArtistsListCell.Empty escape hatch.
      window.location.replace(
        routes.signup({ phone: encodeURIComponent(currentUser.phone) })
      )
    }
  }, [artistSlug, loading, search, firstSlug, artists, currentUser, makeRoute])
}

export const useArtist = () => React.useContext(ArtistContext)

export default ArtistContext
