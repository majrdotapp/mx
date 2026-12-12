import type { Prisma } from '@prisma/client'

// defineScenario constrains its type parameter to `{ data: any }` and runs it
// through ts-toolbelt's Compute, which overflows on a union of several Prisma
// CreateArgs. The parameter stays structural; the per-model return annotations
// on each entry are what type-check the seeded columns.
type ScenarioArgs = { data: Record<string, unknown> }

// One artist with two songs. `buyer` holds a live entitlement to `owned` and a
// REVOKED (soft-deleted) one to `refunded` — the shape revokeEntitlement leaves
// behind. `stranger` holds nothing. Every read path in the service filters on
// `deletedAt: null`, so the revoked row is the fixture that proves the filter
// is applied rather than assumed.
export const standard = defineScenario<ScenarioArgs>({
  user: {
    buyer: { data: {} },
    stranger: { data: {} },
    // Holds BOTH a live and a revoked entitlement to the same song — the legacy
    // duplicate state the old grantEntitlement produced. Kept on its own user so
    // the buyer-scoped assertions above are unaffected.
    duplicated: { data: {} },
    // Holds a REVOKED entitlement carrying two discriminators at once — the
    // malformed shape the old resolver could write. A song-only grant must not
    // revive it, or the member silently regains the track too.
    multi: { data: {} },
  },
  artist: {
    one: (): Prisma.ArtistCreateArgs => ({
      data: {
        updatedAt: '2023-06-20T21:36:40.920Z',
        name: 'Test Artist',
        slug: 'test-artist-entitlements',
      },
    }),
  },
  song: {
    owned: (scenario): Prisma.SongCreateArgs => ({
      data: {
        updatedAt: '2023-06-20T21:36:40.920Z',
        title: 'Owned Song',
        slug: 'owned-song-entitlements',
        artist: { connect: { id: scenario.artist.one.id } },
      },
    }),
    refunded: (scenario): Prisma.SongCreateArgs => ({
      data: {
        updatedAt: '2023-06-20T21:36:40.920Z',
        title: 'Refunded Song',
        slug: 'refunded-song-entitlements',
        artist: { connect: { id: scenario.artist.one.id } },
      },
    }),
    doubled: (scenario): Prisma.SongCreateArgs => ({
      data: {
        updatedAt: '2023-06-20T21:36:40.920Z',
        title: 'Doubled Song',
        slug: 'doubled-song-entitlements',
        artist: { connect: { id: scenario.artist.one.id } },
      },
    }),
    multi: (scenario): Prisma.SongCreateArgs => ({
      data: {
        updatedAt: '2023-06-20T21:36:40.920Z',
        title: 'Multi Target Song',
        slug: 'multi-target-song-entitlements',
        artist: { connect: { id: scenario.artist.one.id } },
      },
    }),
  },
  track: {
    multi: (scenario): Prisma.TrackCreateArgs => ({
      data: {
        updatedAt: '2023-06-20T21:36:40.920Z',
        title: 'Multi Target Track',
        type: 'MASTER',
        song: { connect: { id: scenario.song.multi.id } },
      },
    }),
  },
  entitlement: {
    live: (scenario): Prisma.EntitlementCreateArgs => ({
      data: {
        user: { connect: { id: scenario.user.buyer.id } },
        song: { connect: { id: scenario.song.owned.id } },
      },
    }),
    revoked: (scenario): Prisma.EntitlementCreateArgs => ({
      data: {
        deletedAt: new Date('2023-07-01T00:00:00.000Z'),
        user: { connect: { id: scenario.user.buyer.id } },
        song: { connect: { id: scenario.song.refunded.id } },
      },
    }),
    // The duplicate pair. Revoked is seeded FIRST so an unordered findFirst is
    // likely to reach it before the live row.
    dupRevoked: (scenario): Prisma.EntitlementCreateArgs => ({
      data: {
        deletedAt: new Date('2023-07-01T00:00:00.000Z'),
        user: { connect: { id: scenario.user.duplicated.id } },
        song: { connect: { id: scenario.song.doubled.id } },
      },
    }),
    dupLive: (scenario): Prisma.EntitlementCreateArgs => ({
      data: {
        user: { connect: { id: scenario.user.duplicated.id } },
        song: { connect: { id: scenario.song.doubled.id } },
      },
    }),
    // Revoked, and carries BOTH a song and a track.
    multiRevoked: (scenario): Prisma.EntitlementCreateArgs => ({
      data: {
        deletedAt: new Date('2023-07-01T00:00:00.000Z'),
        user: { connect: { id: scenario.user.multi.id } },
        song: { connect: { id: scenario.song.multi.id } },
        track: { connect: { id: scenario.track.multi.id } },
      },
    }),
  },
})

export type StandardScenario = typeof standard
