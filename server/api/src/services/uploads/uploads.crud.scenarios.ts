import type { Prisma } from '@prisma/client'

// defineScenario constrains its type parameter to `{ data: any }` and then runs
// it through ts-toolbelt's Compute. Passing the union of all six Prisma
// CreateArgs used below overflows that (TS2589, "excessively deep"), so the
// parameter stays structural. The per-model return annotations on each entry
// are what actually type-check the seeded columns — which is the check that
// matters here, since the suite this replaced rotted by seeding a `path`
// column that no longer exists.
type ScenarioArgs = { data: Record<string, unknown> }

// One song carrying a post and a track, each with its own upload, plus a third
// upload owned by `owner` and attached to neither. That third record is what the
// delete-authorization cases act on: `deleteUpload` reads the upload's `userId`,
// so ownership has to be real data, not a mock. `stranger` owns nothing.
// Records are created in key order so later `connect`s can reference earlier ids
// through the function form.
export const standard = defineScenario<ScenarioArgs>({
  user: {
    owner: { data: {} },
    stranger: { data: {} },
  },
  artist: {
    one: (): Prisma.ArtistCreateArgs => ({
      data: {
        updatedAt: '2023-06-20T21:36:40.920Z',
        name: 'Test Artist',
        slug: 'test-artist-uploads-crud',
      },
    }),
  },
  song: {
    one: (scenario): Prisma.SongCreateArgs => ({
      data: {
        updatedAt: '2023-06-20T21:36:40.920Z',
        title: 'Upload Host Song',
        slug: 'upload-host-song-uploads-crud',
        artist: { connect: { id: scenario.artist.one.id } },
      },
    }),
  },
  post: {
    one: (scenario): Prisma.PostCreateArgs => ({
      data: {
        updatedAt: '2023-06-20T21:36:40.920Z',
        title: 'Post with an upload',
        song: { connect: { id: scenario.song.one.id } },
      },
    }),
  },
  track: {
    one: (scenario): Prisma.TrackCreateArgs => ({
      data: {
        updatedAt: '2023-06-20T21:36:40.920Z',
        title: 'Track with an upload',
        type: 'MASTER',
        song: { connect: { id: scenario.song.one.id } },
      },
    }),
  },
  upload: {
    onPost: (scenario): Prisma.UploadCreateArgs => ({
      data: {
        filename: 'post-image',
        fileExtension: 'jpg',
        contentType: 'image/jpeg',
        sourcePath: 'incoming/post-image.jpg',
        post: { connect: { id: scenario.post.one.id } },
      },
    }),
    onTrack: (scenario): Prisma.UploadCreateArgs => ({
      data: {
        filename: 'track-audio',
        fileExtension: 'wav',
        contentType: 'audio/wav',
        sourcePath: 'incoming/track-audio.wav',
        track: { connect: { id: scenario.track.one.id } },
      },
    }),
    owned: (scenario): Prisma.UploadCreateArgs => ({
      data: {
        filename: 'loose-upload',
        fileExtension: 'png',
        contentType: 'image/png',
        user: { connect: { id: scenario.user.owner.id } },
      },
    }),
  },
})

export type StandardScenario = typeof standard
