import type { Prisma } from '@prisma/client'

// The parameter stays structural (as in images.scenarios.ts); the per-model
// return annotations type-check the seeded columns.
type ScenarioArgs = { data: Record<string, unknown> }

// discoverPosts. `eligible` posts sit at fixed shuffle keys so the walk order
// is known: 0.1, 0.3, 0.5, 0.7, 0.9. Every other post breaks exactly ONE
// eligibility rule and must never appear. Each post carries an image, as a
// READY post does.
const image = { create: { path: 'images/discover.jpg' } }

const discoverPost =
  (
    title: string,
    shuffleKey: number,
    songKey: string,
    extra: Record<string, unknown> = {}
  ) =>
  (scenario): Prisma.PostCreateArgs => ({
    data: {
      title,
      shuffleKey,
      status: 'READY',
      tier: 'FREE',
      song: { connect: { id: scenario.song[songKey].id } },
      images: image,
      ...extra,
    } as Prisma.PostCreateInput,
  })

export const discover = defineScenario<ScenarioArgs>({
  artist: {
    live: {
      data: { name: 'Discover Artist', slug: 'discover-live-artist' },
    },
    gone: {
      data: {
        name: 'Deleted Artist',
        slug: 'discover-deleted-artist',
        deletedAt: new Date('2026-01-01T00:00:00.000Z'),
      },
    },
  },
  song: {
    released: (scenario): Prisma.SongCreateArgs => ({
      data: {
        title: 'Released Song',
        slug: 'discover-released-song',
        releasedAt: new Date('2026-01-01T00:00:00.000Z'),
        artist: { connect: { id: scenario.artist.live.id } },
      },
    }),
    draft: (scenario): Prisma.SongCreateArgs => ({
      data: {
        title: 'Draft Song',
        slug: 'discover-draft-song',
        status: 'DRAFT',
        releasedAt: new Date('2026-01-01T00:00:00.000Z'),
        artist: { connect: { id: scenario.artist.live.id } },
      },
    }),
    deleted: (scenario): Prisma.SongCreateArgs => ({
      data: {
        title: 'Deleted Song',
        slug: 'discover-deleted-song',
        releasedAt: new Date('2026-01-01T00:00:00.000Z'),
        deletedAt: new Date('2026-02-01T00:00:00.000Z'),
        artist: { connect: { id: scenario.artist.live.id } },
      },
    }),
    undated: (scenario): Prisma.SongCreateArgs => ({
      data: {
        title: 'Undated Song',
        slug: 'discover-undated-song',
        artist: { connect: { id: scenario.artist.live.id } },
      },
    }),
    orphaned: (scenario): Prisma.SongCreateArgs => ({
      data: {
        title: 'Song Of Deleted Artist',
        slug: 'discover-orphaned-song',
        releasedAt: new Date('2026-01-01T00:00:00.000Z'),
        artist: { connect: { id: scenario.artist.gone.id } },
      },
    }),
  },
  post: {
    a: discoverPost('eligible 0.1', 0.1, 'released'),
    b: discoverPost('eligible 0.3', 0.3, 'released'),
    c: discoverPost('eligible 0.5', 0.5, 'released'),
    d: discoverPost('eligible 0.7', 0.7, 'released'),
    e: discoverPost('eligible 0.9', 0.9, 'released'),

    pending: discoverPost('excluded: pending', 0.11, 'released', {
      status: 'PENDING',
    }),
    deleted: discoverPost('excluded: deleted', 0.12, 'released', {
      deletedAt: new Date('2026-02-01T00:00:00.000Z'),
    }),
    paid: discoverPost('excluded: paid', 0.13, 'released', {
      tier: 'PAID',
      price: 5,
    }),
    draftSong: discoverPost('excluded: draft song', 0.14, 'draft'),
    deletedSong: discoverPost('excluded: deleted song', 0.15, 'deleted'),
    undatedSong: discoverPost('excluded: undated song', 0.16, 'undated'),
    deletedArtist: discoverPost('excluded: deleted artist', 0.17, 'orphaned'),
    noSong: (scenario): Prisma.PostCreateArgs => ({
      data: {
        title: 'excluded: no song',
        shuffleKey: 0.2,
        status: 'READY',
        tier: 'FREE',
        artist: { connect: { id: scenario.artist.live.id } },
        images: image,
      },
    }),
  },
})

// The records a test receives. Written out: defineScenario's inferred type
// does not expose the model keys.
type Row = { id: string; title: string }
export type DiscoverScenario = {
  artist: Record<'live' | 'gone', Row>
  song: Record<'released' | 'draft' | 'deleted' | 'undated' | 'orphaned', Row>
  post: Record<string, Row>
}
