import type { MutationResolvers } from 'types/graphql'

import { ForbiddenError } from '@redwoodjs/graphql-server'
import { context } from '@redwoodjs/graphql-server'

import { db } from 'src/lib/db'
import knock from 'src/lib/knock'

const KNOCK_APNS_CHANNEL_ID = process.env.KNOCK_APNS_CHANNEL_ID
const KNOCK_IOS_USERS_COLLECTION = process.env.KNOCK_IOS_USERS_COLLECTION
const KNOCK_IOS_USERS_OBJECT_ID = process.env.KNOCK_IOS_USERS_OBJECT_ID

export const updateDeviceToken: MutationResolvers['updateDeviceToken'] =
  async ({ token }) => {
    const userId = context.currentUser?.id as string

    if (!userId) {
      throw new ForbiddenError("You can't do that")
    }

    const record = await db.deviceToken.upsert({
      create: {
        userId,
        token,
      },
      update: {
        userId,
        token,
      },
      where: {
        device_token_identifier: {
          userId,
          token,
        },
      },
    })

    const fanProfile = await db.fanProfile.findUnique({
      where: { userId },
    })

    const tokens = await db.deviceToken.findMany({
      where: { userId },
      select: {
        token: true,
      },
    })

    if (process.env.KNOCK_API_KEY) {
      await knock.objects.addSubscriptions(
        KNOCK_IOS_USERS_COLLECTION,
        KNOCK_IOS_USERS_OBJECT_ID,
        {
          recipients: [
            {
              id: userId,
              email: fanProfile?.email,
              phone: fanProfile?.phone,
              location: fanProfile?.location,
              channel_data: {
                [KNOCK_APNS_CHANNEL_ID]: {
                  tokens: tokens.map((t) => t.token),
                },
              },
            },
          ],
        }
      )
    }

    return record
  }
