import type { Prisma, Transaction, Song, User } from '@prisma/client'

import type { ScenarioData } from '@redwoodjs/testing/api'

export const standard = defineScenario<Prisma.TransactionCreateArgs>({
  transaction: {
    one: {
      data: {
        amount: 6.99,
        user: { create: {} },
        status: 'FAILED',
        song: {
          create: {
            title: 'baz',
            slug: 'baz',
            price: 6.99,
            artist: { create: { name: 'bam', slug: 'bam' } },
          },
        },
      },
      include: { song: true, user: true },
    },
    two: {
      data: {
        amount: 0.99,
        user: { create: {} },
        song: {
          create: {
            title: 'bar',
            slug: 'bar',
            price: 0.99,
            artist: { create: { name: 'foo', slug: 'foo' } },
          },
        },
      },
      include: { song: true, user: true },
    },
    // A post priced directly under an artist (postId set, songId null) — the
    // Stripe/Apple Pay rail's content. Used to exercise rail enforcement and the
    // Stripe verification path (songs can't settle through Stripe).
    three: {
      data: {
        amount: 4.99,
        user: { create: {} },
        post: {
          create: {
            price: 4.99,
            artist: { create: { name: 'qux', slug: 'qux' } },
          },
        },
      },
      include: { post: true, user: true },
    },
  },
})

// Both fixtures are created with `include: { song: true, user: true }`, so the
// scenario rows carry those relations at runtime. Reflect that in the type (bare
// Transaction understated it, which is what made `.song`/`.user` accesses error).
export type StandardScenario = ScenarioData<
  Transaction & { song: Song; user: User },
  'transaction'
>
