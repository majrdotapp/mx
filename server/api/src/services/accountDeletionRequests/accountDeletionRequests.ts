import type { MutationResolvers } from 'types/graphql'

import { ForbiddenError } from '@redwoodjs/graphql-server'

import { db } from 'src/lib/db'

export const requireAuthorization = (id: string) => {
  if (context.currentUser?.id !== id) {
    throw new ForbiddenError("You can't do that")
  }
}

export const createAccountDeletionRequest: MutationResolvers['createAccountDeletionRequest'] =
  () => {
    if (
      !context.currentUser?.id ||
      typeof context.currentUser?.id !== 'string'
    ) {
      throw new ForbiddenError("You can't do that")
    }

    return db.accountDeletionRequest.create({
      data: {
        userId: context.currentUser?.id,
      },
    })
  }
