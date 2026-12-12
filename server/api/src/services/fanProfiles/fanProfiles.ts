import type { QueryResolvers, MutationResolvers } from 'types/graphql'

import { ForbiddenError } from '@redwoodjs/graphql-server'
import { context } from '@redwoodjs/graphql-server'

import { db } from 'src/lib/db'
import {
  createContact,
  updateContactRecord,
} from 'src/services/contacts/contacts'

export const requireAuthorization = (id: string) => {
  if (context.currentUser?.id !== id) {
    throw new ForbiddenError("You can't do that")
  }
}

export const fanProfile: QueryResolvers['fanProfile'] = ({ userId }) => {
  requireAuthorization(userId)

  return db.fanProfile.findUnique({
    where: { userId },
  })
}

export const adminGetFanProfile: QueryResolvers['fanProfile'] = ({
  userId,
}) => {
  return db.fanProfile.findFirst({
    where: { userId, deletedAt: null },
  })
}

export const updateFanProfile: MutationResolvers['updateFanProfile'] = async ({
  userId,
  input,
}) => {
  requireAuthorization(userId)
  return adminUpdateFanProfile({ userId, input })
}

export const adminUpdateFanProfile: MutationResolvers['updateFanProfile'] =
  async ({ userId, input }) => {
    const user = await db.user.findUnique({
      where: { id: userId },
      include: { fanProfile: true },
    })

    const contactId = user.fanProfile?.contactId

    let contact

    if (contactId) {
      contact = await updateContactRecord({
        id: contactId,
        input: {
          email: input.email,
          phone: user.phone,
          city: input.location,
          birthday: input.birthday,
        },
      })
    } else {
      contact = await createContact({
        email: input.email,
        phone: user.phone,
        city: input.location,
        birthday: input.birthday,
        type: 'FAN',
      })
    }

    const contactConnect = contact ? { connect: { id: contact.id } } : undefined

    // Link the contact on BOTH the update and create paths. Previously `update`
    // was an empty object, so for an existing profile that had no contact the
    // freshly-created Contact was never linked: `contactId` stayed null, the
    // edited email/location/birthday were effectively lost, and every save
    // leaked another orphan Contact.
    const fanProfile = await db.fanProfile.upsert({
      where: { userId },
      update: { contact: contactConnect },
      create: {
        user: { connect: { id: userId } },
        contact: contactConnect,
      },
    })

    return fanProfile
  }

export const followArtist: MutationResolvers['followArtist'] = async ({
  artistId,
}) => {
  const fanProfile = await db.fanProfile.findFirst({
    where: { userId: context.currentUser?.id },
    select: { id: true },
  })

  if (!fanProfile) {
    throw new Error('Fan profile not found')
  }

  return db.fanProfile.update({
    where: { id: fanProfile.id },
    data: {
      artistsFollowing: {
        upsert: {
          where: {
            artistId_fanProfileId: { artistId, fanProfileId: fanProfile.id },
          },
          create: { artistId, updatedAt: new Date() },
          update: { deletedAt: null, updatedAt: new Date() },
        },
      },
    },
    include: { artistsFollowing: true },
  })
}

export const unfollowArtist: MutationResolvers['unfollowArtist'] = async ({
  artistId,
}) => {
  const fanProfile = await db.fanProfile.findFirst({
    where: { userId: context.currentUser?.id },
    select: { id: true },
  })

  if (!fanProfile) {
    throw new Error('Fan profile not found')
  }

  return db.fanProfile.update({
    where: { id: fanProfile.id },
    data: {
      artistsFollowing: {
        update: {
          where: {
            artistId_fanProfileId: { artistId, fanProfileId: fanProfile.id },
          },
          data: { deletedAt: new Date(), updatedAt: new Date() },
        },
      },
    },
    include: { artistsFollowing: true },
  })
}

export const followSong: MutationResolvers['followSong'] = async ({
  songId,
}) => {
  const fanProfile = await db.fanProfile.findFirst({
    where: { userId: context.currentUser?.id },
    select: { id: true },
  })

  if (!fanProfile) {
    throw new Error('Fan profile not found')
  }

  return db.fanProfile.update({
    where: { id: fanProfile.id },
    data: {
      songsFollowing: {
        upsert: {
          where: {
            songId_fanProfileId: { songId, fanProfileId: fanProfile.id },
          },
          create: { songId, updatedAt: new Date() },
          update: { deletedAt: null, updatedAt: new Date() },
        },
      },
    },
    include: { songsFollowing: true },
  })
}

export const unfollowSong: MutationResolvers['unfollowSong'] = async ({
  songId,
}) => {
  const fanProfile = await db.fanProfile.findFirst({
    where: { userId: context.currentUser?.id },
    select: { id: true },
  })

  if (!fanProfile) {
    throw new Error('Fan profile not found')
  }

  return db.fanProfile.update({
    where: { id: fanProfile.id },
    data: {
      songsFollowing: {
        update: {
          where: {
            songId_fanProfileId: { songId, fanProfileId: fanProfile.id },
          },
          data: { deletedAt: new Date(), updatedAt: new Date() },
        },
      },
    },
    include: { songsFollowing: true },
  })
}
