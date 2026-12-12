import { PrismaClient } from '@prisma/client'
import {
  artistFollows,
  artistMembers,
  artists,
  audio,
  coverImages,
  entitlements,
  fanProfiles,
  lyricSections,
  postImages,
  posts,
  songs,
  tracks,
  transactions,
  users,
} from 'api/db/seed/demo'

const prisma = new PrismaClient()

// Adds the demo data in api/db/seed/demo.ts. Each row has a fixed key, and
// `skipDuplicates` skips the rows that are already there, so it is safe to run
// again. The order follows the foreign keys.
export default async () => {
  const add = { skipDuplicates: true }

  await prisma.user.createMany({ data: users, ...add })
  await prisma.fanProfile.createMany({ data: fanProfiles, ...add })
  await prisma.image.createMany({ data: coverImages, ...add })
  await prisma.artist.createMany({ data: artists, ...add })
  await prisma.artistMember.createMany({ data: artistMembers, ...add })
  await prisma.song.createMany({ data: songs, ...add })
  await prisma.post.createMany({ data: posts, ...add })
  await prisma.image.createMany({ data: postImages, ...add })
  await prisma.track.createMany({ data: tracks, ...add })
  await prisma.audio.createMany({ data: audio, ...add })
  await prisma.lyricSection.createMany({ data: lyricSections, ...add })
  await prisma.transaction.createMany({ data: transactions, ...add })
  await prisma.entitlement.createMany({ data: entitlements, ...add })
  await prisma.artistFollow.createMany({ data: artistFollows, ...add })

  console.log(
    `Demo data: ${artists.length} artists, ${songs.length} songs, ${posts.length} posts, ${transactions.length} sales.`
  )
}
