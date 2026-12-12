import type { Audio as PrismaAudio } from '@prisma/client'

import { signedMediaPath } from 'src/lib/mediaUrl'

// Audio has no queries or mutations of its own — it is only ever reached through Track.audio and
// lyric commentary — so this file exists for the one resolver below. Untyped like Image, Video and
// Track: the root is a Prisma row, and the codegen'd AudioRelationResolvers types it as the
// GraphQL shape, which has no trackId FK scalar.
export const Audio = {
  // The one that matters most. A track's master audio IS the paid product; every other signed
  // asset here is a picture of it.
  path: (_obj, { root }: { root: PrismaAudio }) => signedMediaPath(root.path),
}
