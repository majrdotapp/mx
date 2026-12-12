import type { Prisma } from '@prisma/client'

// defineScenario constrains its type parameter to `{ data: any }` and runs it
// through ts-toolbelt's Compute, which overflows on a union of Prisma CreateArgs.
// The parameter stays structural; the per-model return annotations type-check the
// seeded columns.
type ScenarioArgs = { data: Record<string, unknown> }

// `fan` has a profile; `profileless` deliberately does not, which is the case the
// follow mutations reject. `removed` is soft-deleted so adminGetFanProfile's
// deletedAt filter has something to exclude.
export const standard = defineScenario<ScenarioArgs>({
  user: {
    fan: { data: { phone: '+12125550100' } },
    profileless: { data: {} },
    removed: { data: {} },
  },
  artist: {
    followed: (): Prisma.ArtistCreateArgs => ({
      data: {
        updatedAt: '2023-06-20T21:36:40.920Z',
        name: 'Followed Artist',
        slug: 'followed-artist-fanprofiles',
      },
    }),
  },
  song: {
    followed: (scenario): Prisma.SongCreateArgs => ({
      data: {
        updatedAt: '2023-06-20T21:36:40.920Z',
        title: 'Followed Song',
        slug: 'followed-song-fanprofiles',
        artist: { connect: { id: scenario.artist.followed.id } },
      },
    }),
  },
  fanProfile: {
    fan: (scenario): Prisma.FanProfileCreateArgs => ({
      data: {
        email: 'fan@example.com',
        location: 'Nashville, TN',
        user: { connect: { id: scenario.user.fan.id } },
      },
    }),
    removed: (scenario): Prisma.FanProfileCreateArgs => ({
      data: {
        deletedAt: new Date('2023-07-01T00:00:00.000Z'),
        user: { connect: { id: scenario.user.removed.id } },
      },
    }),
  },
})

export type StandardScenario = typeof standard
