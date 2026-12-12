import { Artist, Song } from '@prisma/client'
import _ from 'lodash'

import { db } from 'src/lib/db'
import { enqueueThirdPartyJob } from 'src/lib/jobs'
import { logger } from 'src/lib/logger'

const createArtist = async (artist: any) => {
  const data = {
    name: artist.name,
    slug: artist.slug,
    id: artist.id,
    coverImage: artist.coverImage
      ? {
          create: {
            path: artist.coverImage?.mediaURL,
            aspectRatio: artist.coverImage?.aspectRatio,
          },
        }
      : undefined,
    coverVideo: artist.coverVideo
      ? {
          create: {
            path: artist.coverVideo?.mediaURL,
            aspectRatio: artist.coverVideo?.aspectRatio ?? 1,
            duration: artist.coverVideo?.duration,
            poster: {
              create: {
                path: artist.coverVideo?.posterURL,
                aspectRatio: artist.coverVideo?.aspectRatio ?? 1,
              },
            },
          },
        }
      : undefined,
  }

  return await db.artist.upsert({
    where: { id: artist.id },
    create: data,
    update: data,
  })
}

const createSong = async (songData: any, artist: Artist) => {
  const data = {
    id: songData.id,
    title: songData.title,
    slug: songData.slug,
    tier: songData.tier ?? 'FREE',
    price: songData.price ?? (songData.tier === 'PAID' ? '6.99' : undefined),
    coverImage:
      songData.coverMedia?.mediaType === 'image'
        ? {
            create: {
              path: songData.coverMedia?.mediaURL,
              aspectRatio: songData.coverMedia?.aspectRatio ?? 1,
            },
          }
        : undefined,
    coverVideo:
      songData.coverMedia?.mediaType === 'video'
        ? {
            create: {
              path: songData.coverMedia?.mediaURL,
              aspectRatio: songData.coverMedia?.aspectRatio ?? 1,
              duration: songData.coverMedia?.duration,
              poster: {
                create: {
                  path: songData.coverMedia?.posterURL,
                  aspectRatio: songData.coverMedia?.aspectRatio,
                },
              },
            },
          }
        : undefined,
    artist: {
      connect: { id: artist.id },
    },
  }

  return await db.song.upsert({
    where: { id: songData.id },
    create: {
      ...data,
      status: 'DRAFT',
    },
    update: data,
  })
}

const createTrack = async (trackData: any, song: Song) => {
  return await db.track.upsert({
    where: { id: trackData.id },
    create: {
      id: trackData.id,
      title: trackData.title || trackData.filename,
      filename: trackData.filename,
      caption: trackData.caption,
      type: trackData.trackType?.toUpperCase() || 'VOICE_MEMO',
      sortOrder: trackData.sortOrder,
      tier: trackData.tier ?? 'FREE',
      price: trackData.price ?? null,
      audio: {
        create: {
          path: trackData.mediaURL,
          duration: trackData.duration,
        },
      },
      coverImage: {
        connect: {
          id: song.coverImageId,
        },
      },
      song: { connect: { id: song.id } },
      status: 'READY',
    },
    update: {
      id: trackData.id,
      title: trackData.title || trackData.filename,
      caption: trackData.caption,
      type: trackData.trackType?.toUpperCase() || 'VOICE_MEMO',
      sortOrder: trackData.sortOrder,
      tier: trackData.tier ?? 'FREE',
      price: trackData.price ?? null,
      coverImage: {
        connect: {
          id: song.coverImageId,
        },
      },
      song: { connect: { id: song.id } },
      status: 'READY',
    },
  })
}

const createPost = async (assetData: any, song: Song) => {
  return await db.post.upsert({
    where: { id: assetData.id },
    create: {
      id: assetData.id,
      title: assetData.title || '',
      caption: assetData.caption || '',
      takenAt: assetData.date,
      tier: assetData.tier ?? 'FREE',
      price: assetData.price ?? null,
      images:
        assetData.mediaType === 'image'
          ? {
              create: {
                path: assetData.mediaURL,
                aspectRatio: assetData.aspectRatio,
              },
            }
          : undefined,
      videos:
        assetData.mediaType === 'video'
          ? {
              create: {
                path: assetData.mediaURL,
                aspectRatio: assetData.aspectRatio,
                duration: assetData.duration,
                poster: {
                  create: {
                    path: assetData.mediaPreviewURL,
                    aspectRatio: assetData.aspectRatio,
                  },
                },
              },
            }
          : undefined,
      song: {
        connect: {
          id: song.id,
        },
      },
      status: 'READY',
    },
    update: {
      id: assetData.id,
      title: assetData.title || '',
      caption: assetData.caption || '',
      takenAt: assetData.date,
      tier: assetData.tier ?? 'FREE',
      price: assetData.price ?? null,
      status: 'READY',
      song: {
        connect: {
          id: song.id,
        },
      },
    },
  })
}

const createLyrics = async (lyrics: any, assets: any[], song: Song) => {
  let order = 0

  for (const section of lyrics.content) {
    let text = ''
    const sectionLabel = section.attrs?.label
    const commentary: any[] = []

    if (!section.content?.length) {
      continue
    }

    for (const content of section.content) {
      if (content.marks?.length) {
        for (const mark of content.marks) {
          if (mark.type === 'commentary') {
            if (!mark.attrs.text?.length && !mark.attrs.media?.length) {
              continue
            }

            commentary.push({
              start: text.length,
              length: content.text.length,
              text: mark.attrs.text,
              audio: mark.attrs.media
                ?.filter((m) => m.path)
                .map(({ path }) => {
                  const asset = assets.find((asset) => asset.path === path)
                  return {
                    path: asset?.mediaURL,
                    duration: asset?.duration,
                  }
                }),
            })
          }
        }
      }

      if (content.type === 'text') {
        text += content.text
      }
    }

    await db.lyricSection.create({
      data: {
        sortOrder: order++,
        type: sectionLabel?.toUpperCase() || 'VERSE',
        text: `${text}`,
        commentary: {
          create: commentary.map((c) => ({
            start: c.start,
            length: c.length,
            text: c.text,
            audio: {
              // c.audio is undefined for a text-only commentary (no media);
              // default to [] so the import doesn't throw on `.map`.
              create: (c.audio ?? []).map((a) => ({
                audio: {
                  create: {
                    path: a.path,
                    duration: a.duration,
                  },
                },
              })),
            },
          })),
        },
        song: {
          connect: {
            id: song.id,
          },
        },
      },
    })
  }
}

const deleteSongAssets = async (songId: string) => {
  // delete tracks
  await db.track.deleteMany({
    where: {
      songId: songId,
    },
  })

  // delete audio
  await db.audio.deleteMany({
    where: {
      OR: [
        {
          track: {
            songId: songId,
          },
        },
        {
          commentary: {
            some: {
              commentary: {
                section: {
                  songId: songId,
                },
              },
            },
          },
        },
      ],
    },
  })

  // delete images
  await db.image.deleteMany({
    where: {
      OR: [
        {
          songs: {
            some: {
              id: songId,
            },
          },
        },
        {
          post: {
            songId: songId,
          },
        },
        {
          videos: {
            some: {
              post: {
                songId: songId,
              },
            },
          },
        },
      ],
    },
  })

  // delete video
  await db.video.deleteMany({
    where: {
      post: {
        songId: songId,
      },
    },
  })

  await db.post.deleteMany({
    where: {
      songId: songId,
    },
  })

  // The posts and tracks these entries point at are gone. `deleteMany` never
  // reaches the per-post archive, so scope it to the song. Queued (never
  // inline): archiveProjectFeedEvents now throws on Knock failures, and a
  // Knock outage mid-import must not abort between deleting the old assets
  // and recreating the new ones.
  //
  // `before` matters HERE specifically: the re-import recreates the song under
  // the SAME id, so by the time the queued archive runs, fresh publishes for
  // the recreated song can already have live What's New messages carrying this
  // songId. The deletion-time cutoff sweeps only the messages that existed
  // now, never a newer notification.
  await enqueueThirdPartyJob({
    name: 'archiveFeedEvents',
    data: { songId, before: new Date().toISOString() },
  })
}

const deleteLyrics = async (songId: string) => {
  await db.lyricSection.deleteMany({
    where: {
      songId: songId,
    },
  })
}

export const importSong = async ({ input }) => {
  try {
    const artist = await createArtist(input.artist)

    // HACK: only delete existing content if none are premium.
    // becuase losing transaction and entitlement data would be bad
    // Scope the premium check to THIS song. Counting PAID posts/tracks across
    // the whole DB meant that once any song had a single premium asset, the
    // deleteSongAssets cleanup was skipped for every re-import, leaving stale
    // assets behind.
    const premiumCount =
      (await db.post.count({
        where: {
          songId: input.song.id,
          tier: {
            in: ['PAID'],
          },
        },
      })) +
      (await db.track.count({
        where: {
          songId: input.song.id,
          tier: {
            in: ['PAID'],
          },
        },
      }))

    if (premiumCount === 0) {
      await deleteSongAssets(input.song.id)
    }

    const song = await createSong(input.song, input.artist)

    // HACK: for now, lyrics need to be destroyed and recreated
    await deleteLyrics(input.song.id)
    await createLyrics(input.song.lyrics, input.song.assets, song)

    for (const assetData of input.song.assets) {
      if (
        assetData.status === 'encoded' &&
        assetData.mediaType === 'audio' &&
        assetData.trackType !== 'lyric_commentary'
      ) {
        await createTrack(assetData, song)
      } else if (
        assetData.status === 'encoded' &&
        (assetData.mediaType === 'image' || assetData.mediaType === 'video') &&
        assetData.path !== input.artist.media?.path &&
        assetData.path !== input.song.coverMedia?.path &&
        assetData.path !== input.artist.coverImage?.path &&
        assetData.path !== input.artist.coverVideo?.path
      ) {
        await createPost(assetData, song)
      }
    }
    return { artist, song }
  } catch (error) {
    logger.error({ module: 'import-song', error })
  }
}
