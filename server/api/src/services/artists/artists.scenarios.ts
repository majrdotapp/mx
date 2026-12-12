import type { Prisma } from '@prisma/client'

export const standard = defineScenario<Prisma.ArtistCreateArgs>({
  artist: {
    one: {
      data: {
        updatedAt: '2022-01-30T21:47:44Z',
        name: 'String',
        slug: 'String7852173',
      },
    },
    two: {
      data: {
        updatedAt: '2022-01-30T21:47:44Z',
        name: 'String',
        slug: 'String9993499',
      },
    },
  },
})

export type StandardScenario = typeof standard
