import type { Prisma } from '@prisma/client'

// The graph these tests read: a user (the actor), an artist + song (the payload's identity
// fields), FREE and PAID posts with media, and a PAID track. Created in key order so later
// `connect`s can reference earlier ids via the function form.
//
// defineScenario constrains its type parameter to `{ data: any }` and runs it through ts-toolbelt's
// Compute, which overflows on a union of Prisma CreateArgs. The parameter stays structural, as in
// images.scenarios; the per-model return annotations type-check the seeded columns.
type ScenarioArgs = { data: Record<string, unknown> }

export const standard = defineScenario<ScenarioArgs>({
  user: {
    one: () => ({ data: {} }),
  },
  artist: {
    one: (): Prisma.ArtistCreateArgs => ({
      data: {
        updatedAt: '2023-06-20T21:36:40.920Z',
        name: 'Feed Artist',
        slug: 'feed-artist-notify',
      },
    }),
  },
  song: {
    one: (scenario): Prisma.SongCreateArgs => ({
      data: {
        updatedAt: '2023-06-20T21:36:40.920Z',
        title: 'Feed Song',
        slug: 'feed-song-notify',
        artist: { connect: { id: scenario.artist.one.id } },
      },
    }),
  },
  post: {
    one: (scenario): Prisma.PostCreateArgs => ({
      data: {
        updatedAt: '2023-06-20T21:36:40.920Z',
        title: 'Fresh post',
        caption: 'hot off the press',
        status: 'READY',
        tier: 'FREE',
        song: { connect: { id: scenario.song.one.id } },
        user: { connect: { id: scenario.user.one.id } },
      },
    }),
    // A second FREE post, so `post.one` can stay media-free — notifyProjectFeedEvent's test
    // asserts a null previewImage on it, and hanging an image there would rewrite its premise.
    freeWithMedia: (scenario): Prisma.PostCreateArgs => ({
      data: {
        updatedAt: '2023-06-20T21:36:40.920Z',
        title: 'Free post with media',
        caption: 'free and visible',
        status: 'READY',
        tier: 'FREE',
        song: { connect: { id: scenario.song.one.id } },
        user: { connect: { id: scenario.user.one.id } },
      },
    }),
    // The paywall fixture. `Artist.feed` is @skipAuth and reaches Post directly, so this post's
    // media is what an anonymous caller must not be handed.
    paid: (scenario): Prisma.PostCreateArgs => ({
      data: {
        updatedAt: '2023-06-20T21:36:40.920Z',
        title: 'Paid post',
        caption: 'behind the paywall',
        status: 'READY',
        tier: 'PAID',
        price: '4.99',
        song: { connect: { id: scenario.song.one.id } },
        user: { connect: { id: scenario.user.one.id } },
      },
    }),
  },
  image: {
    onPaidPost: (scenario): Prisma.ImageCreateArgs => ({
      data: {
        updatedAt: '2023-06-20T21:36:40.920Z',
        path: 'paid/photo.jpg',
        aspectRatio: 1,
        post: { connect: { id: scenario.post.paid.id } },
      },
    }),
    poster: (): Prisma.ImageCreateArgs => ({
      data: {
        updatedAt: '2023-06-20T21:36:40.920Z',
        path: 'paid/poster.jpg',
        aspectRatio: 1.77,
      },
    }),
    onFreePost: (scenario): Prisma.ImageCreateArgs => ({
      data: {
        updatedAt: '2023-06-20T21:36:40.920Z',
        path: 'free/photo.jpg',
        aspectRatio: 1,
        post: { connect: { id: scenario.post.freeWithMedia.id } },
      },
    }),
  },
  video: {
    onPaidPost: (scenario): Prisma.VideoCreateArgs => ({
      data: {
        updatedAt: '2023-06-20T21:36:40.920Z',
        path: 'paid/playlist.m3u8',
        aspectRatio: 1.77,
        duration: 30,
        poster: { connect: { id: scenario.image.poster.id } },
        post: { connect: { id: scenario.post.paid.id } },
      },
    }),
  },
  track: {
    paid: (scenario): Prisma.TrackCreateArgs => ({
      data: {
        updatedAt: '2023-06-20T21:36:40.920Z',
        title: 'Paid master',
        type: 'MASTER',
        status: 'READY',
        tier: 'PAID',
        price: '4.99',
        song: { connect: { id: scenario.song.one.id } },
        user: { connect: { id: scenario.user.one.id } },
      },
    }),
  },
})

export type StandardScenario = typeof standard
