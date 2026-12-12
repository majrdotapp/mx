import type {
  QueryResolvers,
  LyricSectionRelationResolvers,
} from 'types/graphql'

import { ResolverArgs } from '@redwoodjs/graphql-server'
import { ForbiddenError } from '@redwoodjs/graphql-server'

import { db, prisma } from 'src/lib/db'
import { loaders } from 'src/lib/loaders'

const commentary = async ({ sectionId }) => {
  // Batched per request: every section requested while a response resolves is
  // fetched in one findMany instead of one query per section. The query (and
  // the junction-table flattening) lives in src/lib/loaders.ts.
  return loaders().commentaryBySection.load(sectionId)
}

export const lyrics: QueryResolvers['lyricSection'] = async ({ songId }) => {
  // Reached only as a field (Song.lyrics, SongContent.lyrics). Song.lyrics is
  // @requireAuth, and lyrics are deliberately not paywalled: songs.test.ts pins it.

  const lyricSections = await db.lyricSection.findMany({
    where: {
      songId,
    },
    orderBy: {
      sortOrder: 'asc',
    },
  })

  return lyricSections
}

export const LyricSection: LyricSectionRelationResolvers = {
  commentary: (_obj, { root }) => commentary({ sectionId: root.id }),
}

const createLyricSections = (songId: string, lyricsDocument: any) => {
  let order = 0

  const sections = []

  for (const section of lyricsDocument.content) {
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
            if (!mark.attrs.text?.length && !mark.attrs.tracks?.length) {
              continue
            }

            commentary.push({
              start: text.length,
              length: content.text.length,
              text: mark.attrs.text,
              audio: mark.attrs.tracks
                ?.filter((t) => t.audioId)
                .map(({ audioId }) => {
                  return {
                    id: audioId,
                  }
                }),
            })
          }
        }
      }

      if (content.type === 'text') {
        text += content.text
      }

      if (content.type === 'hardBreak') {
        text += '\n'
      }
    }

    sections.push({
      sortOrder: order++,
      type: sectionLabel?.toUpperCase() || 'VERSE',
      text: `${text}`,
      commentary: {
        create: commentary.map((c) => ({
          start: c.start,
          length: c.length,
          text: c.text,
          audio: {
            create: c.audio.map((a) => ({
              audio: {
                connect: {
                  id: a.id,
                },
              },
            })),
          },
        })),
      },
    })
  }

  return sections
}

export const updateLyrics = async ({ songId, input }) => {
  const s = await db.song.findUnique({
    where: { id: songId },
    select: { artist: { select: { id: true } } },
  })

  const hasPermission =
    context.currentUser?.roles === 'ADMIN' ||
    context.currentUser?.memberOf.some(
      ({ id }) => id === s?.artist?.id?.toLowerCase()
    )

  if (!hasPermission) {
    throw new ForbiddenError("You can't do that")
  }

  const sections = createLyricSections(songId, input)

  return db.$transaction(
    async (tx) => {
      await tx.lyricSection.deleteMany({
        where: {
          songId: songId,
        },
      })

      const song = await tx.song.update({
        where: { id: songId },
        data: {
          lyrics: {
            create: sections,
          },
          lyricsDocument: input,
        },
      })

      return song
    },
    {
      isolationLevel: 'serializable',
    }
  )
}
