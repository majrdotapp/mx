import type {
  QueryResolvers,
  MutationResolvers,
  EntitlementRelationResolvers,
} from 'types/graphql'

import { UserInputError } from '@redwoodjs/graphql-server'

import { db } from 'src/lib/db'

export const entitlements: QueryResolvers['entitlements'] = ({
  userId,
  songId,
  trackId,
  postId,
}: {
  userId?: string
  songId?: string
  trackId?: string
  postId?: string
}) => {
  if (!userId && !songId && !trackId && !postId) {
    throw new UserInputError(
      'Either userId, songId, trackId, or postId must be provided'
    )
  }

  return db.entitlement.findMany({
    where: { userId, songId, trackId, postId, deletedAt: null },
  })
}

export const entitlement: QueryResolvers['entitlement'] = async ({ id }) => {
  const record = await db.entitlement.findUnique({
    where: { id },
  })

  if (!record || record.deletedAt) {
    return null
  }

  return record
}

export const createEntitlement: MutationResolvers['createEntitlement'] = ({
  input,
}) => {
  return db.entitlement.create({
    data: input,
  })
}

export const updateEntitlement: MutationResolvers['updateEntitlement'] = ({
  id,
  input,
}) => {
  return db.entitlement.update({
    data: input,
    where: { id },
  })
}

export const deleteEntitlement: MutationResolvers['deleteEntitlement'] = ({
  id,
}) => {
  return db.entitlement.update({
    where: { id },
    data: { deletedAt: new Date() },
  })
}

export const check = async ({
  userId,
  songId,
  trackId,
  postId,
}: {
  userId: string
  songId?: string
  trackId?: string
  postId?: string
}) => {
  if (!userId || !songId) {
    return false
  }

  const result = await db.entitlement.findFirst({
    where: {
      userId,
      songId: songId ?? undefined,
      trackId: trackId ?? undefined,
      postId: postId ?? undefined,
      deletedAt: null,
    },
  })

  return result !== null
}

export const grantEntitlement: MutationResolvers['grantEntitlement'] = async ({
  input,
}: {
  input: {
    userId: string
    songId?: string
    trackId?: string
    postId?: string
  }
}) => {
  // NULL, not undefined. Prisma omits an `undefined` predicate entirely, which
  // would make the lookups below match on only the discriminators that happen to
  // be named — so a song-only grant could match (and revive) a legacy row that
  // also carries a trackId or postId, unlocking content the request never named.
  // Explicit nulls make the match exact.
  const target = {
    songId: input.songId ?? null,
    trackId: input.trackId ?? null,
    postId: input.postId ?? null,
  }

  const named = [target.songId, target.trackId, target.postId].filter(Boolean)

  // An entitlement grants exactly one thing. Refusing both the target-less and
  // the multi-target request keeps that true at the write boundary — the second
  // case is how the malformed multi-discriminator rows got created to begin with.
  if (named.length === 0) {
    throw new UserInputError(
      'Either songId, trackId, or postId must be provided'
    )
  }

  if (named.length > 1) {
    throw new UserInputError(
      'Only one of songId, trackId, or postId may be provided'
    )
  }

  const where = { userId: input.userId, ...target }

  // Prefer a LIVE entitlement over a revoked one. A member can hold both for the
  // same content — that duplicate state is exactly what this resolver used to
  // create — and reviving the revoked row while a live row already exists would
  // leave two active entitlements and double-count access in reporting.
  const live = await db.entitlement.findFirst({
    where: { ...where, deletedAt: null },
  })

  if (live) {
    return live
  }

  // Only now look for something to revive. Scoped to soft-deleted rows so the
  // revive is unambiguous.
  const revoked = await db.entitlement.findFirst({
    where: { ...where, deletedAt: { not: null } },
  })

  if (revoked) {
    return db.entitlement.update({
      where: { id: revoked.id },
      data: { deletedAt: null },
    })
  }

  return db.entitlement.create({
    data: { userId: input.userId, ...target },
  })
}

export const revokeEntitlement: MutationResolvers['revokeEntitlement'] =
  async ({ id }: { id: string }) => {
    const record = await db.entitlement.findFirst({
      where: {
        id,
        deletedAt: null,
      },
    })

    if (!record) {
      throw new UserInputError('Entitlement not found')
    }

    return db.entitlement.update({
      where: { id: record.id },
      data: { deletedAt: new Date() },
    })
  }

export const Entitlement: EntitlementRelationResolvers = {
  // One query on the FK instead of the fluent-relation pair (findUnique on the
  // entitlement + a second query for its relation).
  user: (_obj, { root }) => {
    return db.user.findUnique({ where: { id: root.userId } })
  },
  song: (_obj, { root }) => {
    return root?.songId
      ? db.song.findUnique({ where: { id: root.songId } })
      : null
  },
  transaction: (_obj, { root }) => {
    return root?.transactionId
      ? db.transaction.findUnique({ where: { id: root.transactionId } })
      : null
  },
}
