import { db } from 'src/lib/db'

export const publishSong = async ({ id, publishedAt }) => {
  const song = await db.song.update({
    where: { id },
    data: {
      releasedAt: publishedAt,
      status: 'RELEASED',
      updatedAt: new Date(),
    },
  })

  await db.artist.update({
    where: { id: song.artistId },
    data: {
      updatedAt: new Date(),
    },
  })

  return song
}
