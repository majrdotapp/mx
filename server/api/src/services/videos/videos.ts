import type { Image as PrismaImage, Video as PrismaVideo } from '@prisma/client'

import { db } from 'src/lib/db'
import type { PrismaTransactionClient } from 'src/lib/db'
import { loaders } from 'src/lib/loaders'
import { signedMediaPath } from 'src/lib/mediaUrl'
import type { CreateImageArgs } from 'src/services/images/images'

export const videos = async ({ postId }) => {
  if (!postId) {
    return null
  }

  return db.video.findMany({
    where: {
      postId,
      deletedAt: null,
    },
    include: {
      poster: true,
    },
  })
}

export const video = async ({ id }) => {
  if (!id) {
    return null
  }

  return db.video.findFirst({
    where: {
      id,
      deletedAt: null,
    },
    orderBy: {
      createdAt: 'desc',
    },
  })
}

export type CreateVideoArgs = {
  path: string
  aspectRatio: number
  duration: number
  poster: CreateImageArgs
  upload?: any
  post?: any
}

export const createVideo = async (
  { path, aspectRatio, duration, poster, upload, post }: CreateVideoArgs,
  tx?: PrismaTransactionClient
) => {
  // Create the poster Image and the Video atomically: if the video.create fails, the poster
  // Image must roll back too. Otherwise a mid-create failure leaves an orphan Image, and the
  // media-encoding reconcile path (applyManifest) — which guards re-creation on the *Video*
  // row — would create a fresh orphan poster on every retry.
  //
  // When a caller already runs inside a transaction (the reconcile path applies the manifest and
  // flips the upload terminal in ONE transaction, so a lost terminal CAS rolls the media back too),
  // reuse it; otherwise open our own.
  const run = async (client: PrismaTransactionClient) => {
    const image = await client.image.create({
      data: {
        path: poster.path,
        aspectRatio: poster.aspectRatio,
        upload: poster.upload,
        post: poster.post,
      },
    })

    return client.video.create({
      data: {
        path,
        aspectRatio,
        duration,
        poster: { connect: { id: image.id } },
        upload,
        post,
      },
    })
  }

  return tx ? run(tx) : db.$transaction(run)
}

// Untyped like Artist and Song: the root here is a Prisma row (sometimes with
// its poster preloaded), and the codegen'd VideoRelationResolvers types it as
// the GraphQL shape, which has no posterImageId FK scalar.
export const Video = {
  // Encoded video is HLS, so video is never moved into the protected namespace: a signature on
  // the playlist does not reach the segment requests the player makes next, so a "protected"
  // video would simply not play. That means this is a pass-through today. It is wired to the same
  // helper anyway so non-HLS video and the eventual signed-cookie path have one seam
  // and not two.
  path: (_obj, { root }: { root: PrismaVideo }) => signedMediaPath(root.path),
  poster: async (
    _obj,
    { root }: { root: PrismaVideo & { poster?: PrismaImage | null } }
  ) => {
    // Batched: feed posts resolve their videos' posters in one findMany
    // instead of one query per video.
    return (
      root.poster ??
      (root.posterImageId ? loaders().image.load(root.posterImageId) : null)
    )
  },
}
