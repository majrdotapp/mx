import type { Prisma } from '@prisma/client'

export type PostsScenarioType =
  | Prisma.PostCreateArgs
  | Prisma.UserCreateArgs
  | Prisma.SongCreateArgs
  | Prisma.ArtistCreateArgs
  | Prisma.EntitlementCreateArgs

// One song with a FREE and a PAID post. `owner` holds a SONG-level entitlement
// (songId set, postId null) — the shape `completeTransaction` creates on a song
// purchase. `stranger` owns nothing. `revoked` had a song entitlement that was
// soft-deleted (deletedAt set), as `revokeEntitlement` does. Records are created
// in key order so later `connect`s can reference earlier ids via the function form.
export const standard = defineScenario<PostsScenarioType>({
  user: {
    owner: { data: {} },
    stranger: { data: {} },
    revoked: { data: {} },
  },
  artist: {
    one: (): Prisma.ArtistCreateArgs => ({
      data: {
        updatedAt: '2023-06-20T21:36:40.920Z',
        name: 'Test Artist',
        slug: 'test-artist-postsv2',
      },
    }),
  },
  song: {
    one: (scenario): Prisma.SongCreateArgs => ({
      data: {
        updatedAt: '2023-06-20T21:36:40.920Z',
        title: 'Owned Song',
        slug: 'owned-song-postsv2',
        artist: { connect: { id: scenario.artist.one.id } },
      },
    }),
  },
  post: {
    free: (scenario): Prisma.PostCreateArgs => ({
      data: {
        updatedAt: '2023-06-20T21:36:40.920Z',
        title: 'Free post',
        status: 'READY',
        tier: 'FREE',
        song: { connect: { id: scenario.song.one.id } },
      },
    }),
    paid: (scenario): Prisma.PostCreateArgs => ({
      data: {
        updatedAt: '2023-06-20T21:36:40.920Z',
        title: 'Paid post',
        status: 'READY',
        tier: 'PAID',
        price: 5,
        song: { connect: { id: scenario.song.one.id } },
      },
    }),
  },
  entitlement: {
    // owner bought the SONG (song-level entitlement, no postId)
    ownerSong: (scenario): Prisma.EntitlementCreateArgs => ({
      data: {
        user: { connect: { id: scenario.user.owner.id } },
        song: { connect: { id: scenario.song.one.id } },
      },
    }),
    // revoked: same song entitlement but soft-deleted (refund/revoke)
    revokedSong: (scenario): Prisma.EntitlementCreateArgs => ({
      data: {
        deletedAt: new Date('2023-07-01T00:00:00.000Z'),
        user: { connect: { id: scenario.user.revoked.id } },
        song: { connect: { id: scenario.song.one.id } },
      },
    }),
  },
})

export type StandardScenario = typeof standard
