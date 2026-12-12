import prisma from '@prisma/client'
import type { SongContentRelationResolvers } from 'types/graphql'

import { ResolverArgs } from '@redwoodjs/graphql-server'

import { lyrics } from 'src/services/lyrics/lyrics'
import { posts, premiumPosts } from 'src/services/posts/posts'
import { tracks, premiumTracks } from 'src/services/tracks/tracks'

export const preview = async (song: prisma.Song) => {
  if (!song) {
    return null
  }

  return {
    ...song,
    lyrics: [],
    tracks:
      [song.tracks?.find((t) => t.type === 'MASTER')].filter((t) => t) ?? [],
    publishedAt: song.updatedAt,
  }
}

export const content = async (song: prisma.Song) => {
  const updatedAt = song.updatedAt
  const releasedAt = song.releasedAt

  return {
    ...song,
    publishedAt: updatedAt > releasedAt ? updatedAt : releasedAt,
  }
}

export const SongContent: SongContentRelationResolvers = {
  posts: async (obj, { root }: ResolverArgs<ReturnType<typeof song>>) =>
    posts({ songId: root.id }),
  premiumPosts: async (obj, { root }: ResolverArgs<ReturnType<typeof song>>) =>
    premiumPosts({ songId: root.id }),
  tracks: async (obj, { root }: ResolverArgs<ReturnType<typeof song>>) =>
    tracks({ songId: root.id }),
  premiumTracks: async (obj, { root }: ResolverArgs<ReturnType<typeof song>>) =>
    premiumTracks({ songId: root.id }),
  lyrics: async (obj, { root }: ResolverArgs<ReturnType<typeof song>>) =>
    lyrics({ songId: root.id }),
}
