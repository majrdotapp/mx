import type { Prisma } from '@prisma/client'

// defineScenario constrains its type parameter to `{ data: any }` and runs it
// through ts-toolbelt's Compute, which overflows on a union of Prisma CreateArgs.
// The parameter stays structural; the per-model return annotations type-check the
// seeded columns.
type ScenarioArgs = { data: Record<string, unknown> }

// One post holding a live image and a soft-deleted one. Every read here filters on
// deletedAt, so the removed image is the fixture that proves it.
export const standard = defineScenario<ScenarioArgs>({
  artist: {
    one: (): Prisma.ArtistCreateArgs => ({
      data: {
        updatedAt: '2023-06-20T21:36:40.920Z',
        name: 'Test Artist',
        slug: 'test-artist-images',
      },
    }),
  },
  song: {
    one: (scenario): Prisma.SongCreateArgs => ({
      data: {
        updatedAt: '2023-06-20T21:36:40.920Z',
        title: 'Image Host Song',
        slug: 'image-host-song-images',
        artist: { connect: { id: scenario.artist.one.id } },
      },
    }),
  },
  post: {
    one: (scenario): Prisma.PostCreateArgs => ({
      data: {
        updatedAt: '2023-06-20T21:36:40.920Z',
        title: 'Post with images',
        song: { connect: { id: scenario.song.one.id } },
      },
    }),
    empty: (scenario): Prisma.PostCreateArgs => ({
      data: {
        updatedAt: '2023-06-20T21:36:40.920Z',
        title: 'Post with no images',
        song: { connect: { id: scenario.song.one.id } },
      },
    }),
  },
  image: {
    live: (scenario): Prisma.ImageCreateArgs => ({
      data: {
        updatedAt: '2023-06-20T21:36:40.920Z',
        path: 'live.jpg',
        aspectRatio: 1.5,
        post: { connect: { id: scenario.post.one.id } },
      },
    }),
    removed: (scenario): Prisma.ImageCreateArgs => ({
      data: {
        updatedAt: '2023-06-20T21:36:40.920Z',
        deletedAt: new Date('2023-07-01T00:00:00.000Z'),
        path: 'removed.jpg',
        aspectRatio: 1,
        post: { connect: { id: scenario.post.one.id } },
      },
    }),
  },
})

export type StandardScenario = typeof standard
