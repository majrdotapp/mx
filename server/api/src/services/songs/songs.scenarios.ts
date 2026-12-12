import type { Prisma } from '@prisma/client'

export type SongStandardType = Prisma.SongCreateArgs | Prisma.UserCreateArgs

export const standard = defineScenario<SongStandardType>({
  user: {
    one: {
      data: {},
    },
    two: {
      data: {},
    },
  },
  artist: {
    one: (): Prisma.ArtistCreateArgs => ({
      data: {
        name: 'one',
        slug: 'one',
      },
    }),
    two: (): Prisma.ArtistCreateArgs => ({
      data: {
        name: 'two',
        slug: 'two',
      },
    }),
  },
  song: {
    // A paid song with three lyric sections. Posts and tracks are created as
    // their own records (below) so tests can reference their ids when building
    // entitlement sets.
    one: (scenario): Prisma.SongCreateArgs => ({
      data: {
        updatedAt: '2022-01-31T02:34:24Z',
        title: 'Song 1',
        slug: 'song-1',
        tier: 'PAID',
        price: 6.99,
        artist: {
          connect: { id: scenario.artist.one.id },
        },
        lyrics: {
          create: [
            { type: 'VERSE', text: 'Lyrics 1', sortOrder: 0 },
            { type: 'CHORUS', text: 'Lyrics 2', sortOrder: 1 },
            { type: 'VERSE', text: 'Lyrics 3', sortOrder: 2 },
          ],
        },
      },
    }),
    two: (scenario): Prisma.SongCreateArgs => ({
      data: {
        updatedAt: '2022-01-31T02:34:24Z',
        title: 'Song 2',
        slug: 'song-2',
        tier: 'PAID',
        price: 6.99,
        artist: {
          connect: { id: scenario.artist.two.id },
        },
      },
    }),
  },
  // One free + two paid posts on song one. `posts()` only surfaces READY posts,
  // and only paid ones to entitled users — so unauthorized callers see 1, and an
  // entitled user sees all 3.
  post: {
    free: (scenario): Prisma.PostCreateArgs => ({
      data: {
        title: 'Post 1',
        tier: 'FREE',
        status: 'READY',
        song: { connect: { id: scenario.song.one.id } },
      },
    }),
    paidA: (scenario): Prisma.PostCreateArgs => ({
      data: {
        title: 'Post 2',
        tier: 'PAID',
        status: 'READY',
        song: { connect: { id: scenario.song.one.id } },
      },
    }),
    paidB: (scenario): Prisma.PostCreateArgs => ({
      data: {
        title: 'Post 3',
        tier: 'PAID',
        status: 'READY',
        song: { connect: { id: scenario.song.one.id } },
      },
    }),
  },
  // Three paid tracks on song one. `tracks()` only surfaces READY tracks that
  // have audio, and only paid ones to entitled users — so unauthorized callers
  // see 0, and an entitled user sees all 3.
  track: {
    one: (scenario): Prisma.TrackCreateArgs => ({
      data: {
        title: 'Track 1',
        type: 'MASTER',
        tier: 'PAID',
        status: 'READY',
        sortOrder: 0,
        song: { connect: { id: scenario.song.one.id } },
        audio: { create: { path: 'tracks/1', duration: 1 } },
      },
    }),
    two: (scenario): Prisma.TrackCreateArgs => ({
      data: {
        title: 'Track 2',
        type: 'MASTER',
        tier: 'PAID',
        status: 'READY',
        sortOrder: 1,
        song: { connect: { id: scenario.song.one.id } },
        audio: { create: { path: 'tracks/2', duration: 1 } },
      },
    }),
    three: (scenario): Prisma.TrackCreateArgs => ({
      data: {
        title: 'Track 3',
        type: 'MASTER',
        tier: 'PAID',
        status: 'READY',
        sortOrder: 2,
        song: { connect: { id: scenario.song.one.id } },
        audio: { create: { path: 'tracks/3', duration: 1 } },
      },
    }),
  },
  entitlement: {
    one: (scenario): Prisma.EntitlementCreateArgs => ({
      data: {
        user: { connect: { id: scenario.user.one.id } },
        song: { connect: { id: scenario.song.one.id } },
      },
    }),
    two: (scenario): Prisma.EntitlementCreateArgs => ({
      data: {
        user: { connect: { id: scenario.user.two.id } },
        song: { connect: { id: scenario.song.two.id } },
      },
    }),
  },
})

export type StandardScenario = typeof standard
