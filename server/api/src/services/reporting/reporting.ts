import Decimal from 'decimal.js'
import type { QueryResolvers } from 'types/graphql'

import { context, ForbiddenError } from '@redwoodjs/graphql-server'

import { hasRole } from 'src/lib/auth'
import { db } from 'src/lib/db'
import { artistEarnings } from 'src/lib/fees'
import { logger } from 'src/lib/logger'

export const revenueReport: QueryResolvers['revenueReport'] = async ({
  artistId,
}) => {
  artistId = artistId ?? context.currentUser?.memberOf?.[0]?.id

  // An ARTIST with an empty memberOf (e.g. the swallowed-bootstrap-failure
  // state ArtistContext handles) resolves no artistId. Bail out cleanly rather
  // than calling `.toLowerCase()` on undefined below, which 500s.
  if (!artistId) {
    throw new ForbiddenError("You can't do that")
  }

  const hasPermission =
    hasRole('ADMIN') ||
    (hasRole('ARTIST') &&
      context.currentUser?.memberOf?.some(
        ({ id }) => id === artistId.toLowerCase()
      ))

  if (!hasPermission) {
    throw new ForbiddenError("You can't do that")
  }

  const artist = await db.artist.findUnique({
    where: { id: artistId },
    include: {
      songs: {
        where: {
          status: 'RELEASED',
        },
        include: {
          tracks: {
            where: {
              transactions: {
                some: {},
              },
            },
            include: {
              transactions: {
                where: { status: 'SUCCESS' },
                orderBy: { createdAt: 'asc' },
              },
            },
          },
          posts: {
            where: {
              transactions: {
                some: {},
              },
            },
            include: {
              transactions: {
                where: { status: 'SUCCESS' },
                orderBy: { createdAt: 'asc' },
              },
            },
          },
          transactions: {
            where: { status: 'SUCCESS' },
            orderBy: { createdAt: 'asc' },
          }, // TODO: Add date range filter
        },
      },
      // Standalone posts (songId null) never appear under artist.songs.posts, so
      // include them here too. Scope to songId: null so a post backed by a song
      // is only ever counted through the song rollup — which honors the RELEASED
      // filter — rather than being pulled in here even when its song is a draft.
      posts: {
        where: {
          songId: null,
          transactions: {
            some: {},
          },
        },
        include: {
          transactions: {
            where: { status: 'SUCCESS' },
            orderBy: { createdAt: 'asc' },
          },
        },
      },
    },
  })

  if (!artist) {
    throw new Error('Artist not found')
  }

  if (!artist.commerceEnabled) {
    throw new ForbiddenError('Commerce is not enabled for this artist')
  }

  // Song-scoped sales: the song itself, its tracks, and posts nested under it.
  const songScopedTransactions = artist.songs.flatMap((song) => [
    ...song.transactions,
    ...song.tracks.flatMap((track) => track.transactions),
    ...song.posts.flatMap((post) => post.transactions),
  ])

  // Standalone posts (songId null) never reach the song-scoped rollup above.
  const artistScopedPostTransactions = artist.posts.flatMap(
    (post) => post.transactions
  )

  // Key by transaction id so each sale is counted once. The songId: null filter
  // above makes the two lists disjoint for well-formed data; this also protects
  // against any legacy row that carries more than one content id.
  const transactionsById = new Map(
    [...songScopedTransactions, ...artistScopedPostTransactions].map((t) => [
      t.id,
      t,
    ])
  )
  const transactions = [...transactionsById.values()]

  // SDL types releases as [DateTime!]! (non-null elements). A song can be
  // RELEASED with a null releasedAt, so drop nulls — otherwise a single null
  // fails the whole query on a non-null-list violation.
  const releases = artist.songs
    .map((song) => song.releasedAt)
    .filter((d): d is Date => d != null)

  const grossRevenue = transactions
    .map((t) => t.amount)
    .reduce((acc, amount) => acc.add(amount), new Decimal(0))
    .toFixed(2)

  // Earnings are computed per transaction so each row applies its own rail's
  // processing fee (Apple's StoreKit commission vs. the real Stripe fee) before
  // MAJR's platform cut. Fee rates are centralized in src/lib/fees.ts (env-
  // configurable, no hardcoded percentages here); legacy rows with a null rail
  // are treated as StoreKit — matching how every pre-Stripe purchase settled, so
  // this reproduces the prior gross×0.85×0.80 result to the cent for those rows.
  // Sum unrounded Decimals and round once at the end.
  const lifetimeEarnings = transactions
    .reduce(
      (acc, t) =>
        acc.add(
          artistEarnings({
            amount: t.amount,
            paymentRail: t.paymentRail,
            stripeFeeCents: t.stripeFeeCents,
          })
        ),
      new Decimal(0)
    )
    .toFixed(2)

  return {
    createdAt: new Date(),
    artist,
    transactions,
    releases,
    lifetimeUnitSales: transactions.filter((t) => t.songId).length,
    premiumPurchases: transactions.filter((t) => t.trackId || t.postId).length,
    grossRevenue,
    lifetimeEarnings,
  }
}

export const RevenueReport = {}
