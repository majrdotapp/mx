import type { Prisma } from '@prisma/client'
import parsePhoneNumber from 'libphonenumber-js'
import type {
  QueryResolvers,
  MutationResolvers,
  UserRelationResolvers,
} from 'types/graphql'

import { ForbiddenError } from '@redwoodjs/graphql-server'

import { db, MAX_UNPAGINATED_TAKE } from 'src/lib/db'
import { entitlements } from 'src/services/entitlements/entitlements'
import { adminGetFanProfile } from 'src/services/fanProfiles/fanProfiles'

export const adminGetUser = async ({ id }) => {
  const users = await db.user.findFirst({
    where: { id, deletedAt: null },
  })

  return users
}

// Admin-only (SDL: @requireAuth(roles: ["ADMIN"])). The only consumer is the
// admin web's UserListCell (AdminDeletePage), which renders a flat list —
// newest-first with a hard ceiling keeps that page working at current scale
// without ever becoming a whole-table dump.
export const adminGetUsers = async () => {
  const users = await db.user.findMany({
    where: { deletedAt: null },
    orderBy: { createdAt: 'desc' },
    take: 1000,
  })

  return users
}

export const adminUpdateUser = async ({
  id,
  input = {},
}: {
  id: string
  input?: Prisma.UserUpdateInput
}) => {
  if (input.phone) {
    input.phone = parsePhoneNumber(input.phone, 'US').number
  }

  const user = await db.user.upsert({
    where: { id },
    update: { ...input },
    create: { id, ...input },
  })

  return user
}

export const deleteUser = async ({ id }) => {
  const isAdmin = context.currentUser?.roles === 'ADMIN'
  const isSelf = context.currentUser?.id === id

  if (!isAdmin && !isSelf) {
    throw new ForbiddenError("You can't do that")
  }

  const user = await db.user.findUnique({ where: { id } })

  if (!user || user.deletedAt) {
    throw new ForbiddenError("You can't do that")
  }

  // Soft-delete to stay consistent with the rest of the app (adminGetUsers
  // filters on deletedAt: null) and to avoid cascading FK deletes.
  await db.user.update({
    where: { id },
    data: { deletedAt: new Date() },
  })

  return true
}

export const me = async () => {
  return context.currentUser
}

export const User: UserRelationResolvers = {
  entitlements: (_obj, { root }) => entitlements({ userId: root.id }), //adminGetFanProfile
  fanProfile: (_obj, { root }) => adminGetFanProfile({ userId: root.id }),
  memberOf: async (_obj, { root }) => {
    if (context.currentUser?.roles === 'ADMIN') {
      // Admins are treated as "member of every artist". Bound it the same way
      // as the v1 artists list so it scales past the current roster without a
      // whole-table read; the member branch is naturally bounded by real
      // memberships.
      return db.artist.findMany({
        where: { deletedAt: { equals: null } },
        orderBy: { updatedAt: 'desc' },
        take: MAX_UNPAGINATED_TAKE,
      })
    } else {
      return db.artist.findMany({
        where: {
          members: { some: { userId: root.id, deletedAt: { equals: null } } },
        },
      })
    }
  },
}
