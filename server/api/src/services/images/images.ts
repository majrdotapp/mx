import type { Image as PrismaImage } from '@prisma/client'

import { db } from 'src/lib/db'
import type { PrismaTransactionClient } from 'src/lib/db'
import { signedMediaPath } from 'src/lib/mediaUrl'

export const images = async ({ postId }) => {
  if (!postId) {
    return null
  }

  return db.image.findMany({
    where: {
      postId,
      deletedAt: null,
    },
  })
}

export const image = async ({ id }) => {
  if (!id) {
    return null
  }

  return db.image.findFirst({
    where: {
      id,
      deletedAt: null,
    },
    orderBy: {
      createdAt: 'desc',
    },
  })
}

export type CreateImageArgs = {
  path: string
  aspectRatio: number
  upload?: any
  post?: any
}

export const createImage = async (
  { path, aspectRatio, upload, post }: CreateImageArgs,
  // Reuse the caller's transaction when given one (the reconcile path applies the manifest inside
  // the same transaction as its terminal CAS); otherwise write on the shared client.
  tx?: PrismaTransactionClient
) => {
  const image = await (tx ?? db).image.create({
    data: {
      path,
      aspectRatio,
      upload,
      post,
    },
  })

  return image
}

// Untyped like Video and Track: the root here is a Prisma row, and the codegen'd
// ImageRelationResolvers types it as the GraphQL shape, which has no postId FK scalar.
export const Image = {
  // Signs the path if it is stored in the protected namespace. Whether it is there is decided by
  // the owning post's tier when the object is written or moved, never here — see
  // src/lib/mediaUrl.ts for why that distinction is the entire security model.
  path: (_obj, { root }: { root: PrismaImage }) => signedMediaPath(root.path),
}
