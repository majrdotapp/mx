// The seam, not the policy. Three resolvers each hand their own `path` to the same helper; the
// only thing that can go wrong here is one of them reading the wrong field, resolving from the
// wrong root, or being dropped entirely — which would silently un-protect a whole media type.
// What the helper then does with the path is src/lib/mediaUrl.test.ts's job.

jest.mock('src/lib/mediaUrl', () => ({
  signedMediaPath: (path: string) => `signed:${path}`,
}))

import { Audio } from 'src/services/audios/audios'
import { Image } from 'src/services/images/images'
import { Video } from 'src/services/videos/videos'

describe('media path resolvers', () => {
  it('Image.path signs the image path', () => {
    expect(
      Image.path(null, { root: { path: 'protected/a/photo.jpg' } } as never)
    ).toEqual('signed:protected/a/photo.jpg')
  })

  it('Video.path signs the video path, not its poster', () => {
    // Video carries a poster Image; resolving from the wrong one would sign the thumbnail and
    // serve the video itself unsigned.
    expect(
      Video.path(null, {
        root: {
          path: 'public/a/playlist.m3u8',
          poster: { path: 'public/a/poster.jpg' },
        },
      } as never)
    ).toEqual('signed:public/a/playlist.m3u8')
  })

  it('Audio.path signs the audio path', () => {
    expect(
      Audio.path(null, { root: { path: 'protected/a/master.mp3' } } as never)
    ).toEqual('signed:protected/a/master.mp3')
  })
})
