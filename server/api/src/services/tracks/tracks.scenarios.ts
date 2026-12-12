// Minimal artist → song chain so a Track can be created (Track.song is required). The
// refreshStatus tests attach their own uploads to a track they create. Typed loosely
// (defineScenario inference on the deep Prisma create args otherwise trips TS2589).
export const standard = defineScenario({
  // createProjectFeedEvent needs an actor, and refreshStatus runs from the
  // encoding callback where there is no current user — so the Track carries one.
  user: {
    one: { data: {} },
  },
  artist: {
    one: {
      data: {
        updatedAt: '2023-06-20T21:36:40.920Z',
        name: 'Test Artist',
        slug: 'test-artist-tracks-refresh',
      },
    },
  },
  song: {
    one: (scenario) => ({
      data: {
        updatedAt: '2023-06-20T21:36:40.920Z',
        title: 'Track Refresh Song',
        slug: 'track-refresh-song',
        artist: { connect: { id: scenario.artist.one.id } },
      },
    }),
  },
})

export type StandardScenario = typeof standard
