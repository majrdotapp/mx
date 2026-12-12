import { PrismaClient } from '@prisma/client'
import knock from 'api/src/lib/knock'

function unique(array: any[]) {
  return array.reduce((acc, current) => {
    const x = acc.find((item) => item.id === current.id)
    if (!x) {
      return acc.concat([current])
    } else {
      return acc
    }
  }, [])
}

async function getSongs(db: PrismaClient) {
  const songs = await db.song.findMany({
    where: {
      deletedAt: null,
      status: 'RELEASED',
    },
    include: {
      coverImage: true,
      artist: {
        include: {
          coverImage: true,
        },
      },
    },
  })
  return songs
}

async function syncProjects(songs: Awaited<ReturnType<typeof getSongs>>) {
  if (process.env.KNOCK_API_KEY) {
    await knock.objects.bulkSet(
      'projects',
      songs.map((song) => ({
        id: song.id,
        name: song.title,
        coverImage: song.coverImage.path,
        artist: {
          id: song.artist.id,
          name: song.artist.name,
          coverImage: song.artist.coverImage.path,
        },
      }))
    )
  }
}

async function syncArtists(songs: Awaited<ReturnType<typeof getSongs>>) {
  if (process.env.KNOCK_API_KEY) {
    await knock.objects.bulkSet(
      'artists',
      songs
        .map((s) => s.artist)
        .map((artist) => ({
          id: artist.id,
          name: artist.name,
          coverImage: artist.coverImage.path,
        }))
    )
  }
}

async function addSubscriptions(songs: Awaited<ReturnType<typeof getSongs>>) {
  for (const song of songs) {
    if (process.env.KNOCK_API_KEY) {
      await knock.objects.addSubscriptions('projects', song.id, {
        recipients: [
          {
            id: song.artist.id,
            collection: 'artists',
          },
          {
            id: 'ios-users',
            collection: 'groups',
          },
        ],
      })
    }
  }

  const artists = unique(
    songs
      .map((s) => s.artist)
      .map((artist) => ({
        id: artist.id,
        name: artist.name,
        coverImage: artist.coverImage.path,
      }))
  )
  for (const artist of artists) {
    if (process.env.KNOCK_API_KEY) {
      await knock.objects.addSubscriptions('artists', artist.id, {
        recipients: [
          {
            id: 'ios-users',
            collection: 'groups',
          },
        ],
      })
    }
  }
}

export default async ({ args }) => {
  const db = new PrismaClient()
  const songs = await getSongs(db)

  // await syncProjects(songs)
  // await syncArtists(songs)
  await addSubscriptions(songs)

  await db.$disconnect()
}
