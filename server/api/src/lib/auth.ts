import type { User } from '@prisma/client'

import { AuthenticationError, ForbiddenError } from '@redwoodjs/graphql-server'

import { db } from 'src/lib/db'
import { ensureIdentityUser } from 'src/lib/identityUser'
import { setUser } from 'src/lib/sentry'

// How stale lastSeenAt may get before getCurrentUser writes it again. The only
// reader is the admin users view (users.sdl.ts), so minute-level precision is
// plenty; raising this further just trades admin freshness for fewer writes.
const LAST_SEEN_WRITE_INTERVAL_MS = 15 * 60 * 1000

/**
 * getCurrentUser returns the user information together with
 * an optional collection of roles used by requireAuth() to check
 * if the user is authenticated or has role-based access
 *
 * @param decoded - The decoded access token containing user info and JWT claims like `sub`. Note could be null.
 * @param { token, SupportedAuthTypes type } - The access token itself as well as the auth provider type
 * @param { APIGatewayEvent event, Context context } - An object which contains information from the invoker
 * such as headers and cookies, and the context information about the invocation such as IP Address
 *
 * !! BEWARE !! Anything returned from this function will be available to the
 * client--it becomes the content of `currentUser` on the web side (as well as
 * `context.currentUser` on the api side). You should carefully add additional
 * fields to the return object only once you've decided they are safe to be seen
 * if someone were to open the Web Inspector in their browser.
 *
 * @see https://github.com/redwoodjs/redwood/tree/main/packages/auth for examples
 *
 * @returns User
 */
export const getCurrentUser = async (
  decoded,
  /* eslint-disable-next-line no-unused-vars, @typescript-eslint/no-unused-vars */
  { token, type },
  /* eslint-disable-next-line no-unused-vars, @typescript-eslint/no-unused-vars */
  { event, context }
): Promise<
  User & {
    memberOf: any
  } & {
    entitlements: {
      songs: Set<string>
      posts: Set<string>
      tracks: Set<string>
    }
  }
> => {
  if (!decoded) {
    return null
  }

  // Shared-identity callers may be authenticating for the first time: ensure
  // the majr row exists (verified-phone FAN provisioning) before
  // the update below, which throws on a missing row. Scoped to the identity
  // provider so any future auth type never provisions implicitly.
  if (type === 'identity') {
    const ensured = await ensureIdentityUser(decoded)
    if (!ensured) {
      return null
    }
  }

  const user = await db.user.findUnique({
    where: { id: decoded.sub },
    include: {
      entitlements: {
        select: {
          songId: true,
          postId: true,
          trackId: true,
        },
        where: {
          deletedAt: null,
        },
      },
      memberOf: {
        where: {
          deletedAt: null,
          // The membership row is not the only thing that can go away. Content
          // deletion is a soft delete, so an artist can be archived with its
          // memberships intact; without this the member keeps a `memberOf`
          // entry naming an artist no read path will return, and every
          // ownership check built on memberOf silently disagrees with what the
          // member can actually see.
          artist: {
            deletedAt: null,
          },
        },
        include: {
          artist: {
            select: {
              id: true,
            },
          },
        },
      },
    },
  })

  if (!user || user.deletedAt) {
    // A soft-deleted account must not authenticate. Without this the row is
    // merely hidden from admin queries but still receives context.currentUser
    // and passes @requireAuth on every subsequent request.
    return null
  }

  // Presence bookkeeping, throttled. This used to be an unconditional
  // db.user.update on EVERY authenticated request — a row-locking write that
  // serialized a user's concurrent queries and generated WAL for no reader:
  // the only consumer of lastSeenAt is the admin users view, where
  // 15-minute granularity is indistinguishable from exact. Only write when
  // the stored value is stale. updateMany (not update) so a concurrent
  // refresh or a just-deleted row matches zero rows instead of throwing, and
  // the awaited call keeps error visibility without adding a write to the
  // hot path — it fires at most once per user per interval.
  const now = new Date()
  const staleBefore = new Date(now.getTime() - LAST_SEEN_WRITE_INTERVAL_MS)
  if (!user.lastSeenAt || user.lastSeenAt < staleBefore) {
    await db.user.updateMany({
      where: {
        id: user.id,
        OR: [{ lastSeenAt: null }, { lastSeenAt: { lt: staleBefore } }],
      },
      data: { lastSeenAt: now },
    })
    user.lastSeenAt = now
  }

  if (user?.memberOf?.length) {
    user.memberOf = user.memberOf.map((membership) => membership.artist)
  }

  user.entitlements = user.entitlements.reduce(
    (a, { songId, postId, trackId }) => {
      return {
        ...a,
        songs: songId ? a.songs.add(songId) : a.songs,
        posts: postId ? a.posts.add(postId) : a.posts,
        tracks: trackId ? a.tracks.add(trackId) : a.tracks,
      }
    },
    {
      songs: new Set(),
      posts: new Set(),
      tracks: new Set(),
    }
  )

  setUser(user)
  return user
}

/**
 * The user is authenticated if there is a currentUser in the context
 *
 * @returns {boolean} - If the currentUser is authenticated
 */
export const isAuthenticated = (): boolean => {
  return !!context.currentUser
}

/**
 * When checking role membership, roles can be a single value, a list, or none.
 * You can use Prisma enums too (if you're using them for roles), just import your enum type from `@prisma/client`
 */
type AllowedRoles = string | string[] | undefined

/**
 * Checks if the currentUser is authenticated (and assigned one of the given roles)
 *
 * @param roles: {@link AllowedRoles} - Checks if the currentUser is assigned one of these roles
 *
 * @returns {boolean} - Returns true if the currentUser is logged in and assigned one of the given roles,
 * or when no roles are provided to check against. Otherwise returns false.
 */
export const hasRole = (roles: AllowedRoles): boolean => {
  if (!isAuthenticated()) {
    return false
  }

  const currentUserRoles = context.currentUser?.roles

  if (typeof roles === 'string') {
    if (typeof currentUserRoles === 'string') {
      // roles to check is a string, currentUser.roles is a string
      return currentUserRoles === roles
    } else if (Array.isArray(currentUserRoles)) {
      // roles to check is a string, currentUser.roles is an array
      return currentUserRoles?.some((allowedRole) => roles === allowedRole)
    }
  }

  if (Array.isArray(roles)) {
    if (Array.isArray(currentUserRoles)) {
      // roles to check is an array, currentUser.roles is an array
      return currentUserRoles?.some((allowedRole) =>
        roles.includes(allowedRole)
      )
    } else if (typeof currentUserRoles === 'string') {
      // roles to check is an array, currentUser.roles is a string
      return roles.some((allowedRole) => currentUserRoles === allowedRole)
    }
  }

  // roles not found
  return false
}

/**
 * Use requireAuth in your services to check that a user is logged in,
 * whether or not they are assigned a role, and optionally raise an
 * error if they're not.
 *
 * @param roles?: {@link AllowedRoles} - When checking role membership, these roles grant access.
 *
 * @returns - If the currentUser is authenticated (and assigned one of the given roles)
 *
 * @throws {@link AuthenticationError} - If the currentUser is not authenticated
 * @throws {@link ForbiddenError} - If the currentUser is not allowed due to role permissions
 *
 * @see https://github.com/redwoodjs/redwood/tree/main/packages/auth for examples
 */
export const requireAuth = ({ roles }: { roles?: AllowedRoles } = {}) => {
  if (!isAuthenticated()) {
    throw new AuthenticationError('You must be signed in to do that.')
  }

  if (roles && !hasRole(roles)) {
    throw new ForbiddenError("You don't have access to do that.")
  }
}
