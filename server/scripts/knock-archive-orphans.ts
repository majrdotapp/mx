import { PrismaClient } from '@prisma/client'

import knock from 'api/src/lib/knock'

/**
 * One-shot cleanup for What's New entries whose post or track has been deleted.
 *
 * `deletePost` and `deleteTrack` archive the Knock message from now on, but
 * anything deleted before that shipped still shows in the app's feed. Run once:
 *
 *   yarn rw exec knock-archive-orphans        # report only
 *   yarn rw exec knock-archive-orphans --args apply
 */

const SOURCE = 'project-updates'
const PAGE_SIZE = 50

/** Only a runaway guard; real feeds are far smaller than this. */
const MAX_PAGES = 200

type FeedMessage = { id: string; data?: Record<string, string | null> }

async function listAllMessages(): Promise<FeedMessage[]> {
  const messages: FeedMessage[] = []
  let after: string | undefined

  // Paginate to the end. A single page would silently leave older orphans.
  // Bounded, and bails when the cursor stops advancing, so a repeating page
  // cannot spin this forever.
  for (let page_ = 0; page_ < MAX_PAGES; page_++) {
    const response = (await knock.messages.list({
      source: SOURCE,
      page_size: PAGE_SIZE,
      after,
    })) as unknown as {
      entries?: FeedMessage[]
      items?: FeedMessage[]
      page_info?: { after?: string | null }
    }

    const page = response.entries ?? response.items ?? []
    messages.push(...page)

    const next = response.page_info?.after
    if (!next || next === after || page.length === 0) return messages
    after = next
  }

  return messages
}

export default async ({ args }) => {
  // Knock is off when KNOCK_API_KEY is empty (see api/src/lib/knock.ts).
  if (!process.env.KNOCK_API_KEY) {
    console.log('KNOCK_API_KEY is empty, so Knock is off. Nothing to do.')
    return
  }

  const apply = args?._?.includes('apply') ?? false
  const db = new PrismaClient()

  const messages = await listAllMessages()
  console.log(`Found ${messages.length} ${SOURCE} messages`)

  const orphans: string[] = []

  for (const message of messages) {
    const postId = message.data?.postId
    const trackId = message.data?.trackId

    // Neither id means the payload predates this shape; leave it alone rather
    // than archiving something this script cannot verify.
    if (!postId && !trackId) continue

    const exists = postId
      ? await db.post.findUnique({
          where: { id: postId },
          select: { id: true },
        })
      : await db.track.findUnique({
          where: { id: trackId },
          select: { id: true },
        })

    if (!exists) orphans.push(message.id)
  }

  console.log(`${orphans.length} messages point at deleted content`)

  if (orphans.length && apply) {
    // batchSetStatus caps at 1000 ids per call.
    for (let i = 0; i < orphans.length; i += 100) {
      await knock.messages.batchSetStatus(orphans.slice(i, i + 100), 'archived')
    }
    console.log(`Archived ${orphans.length} messages`)
  } else if (orphans.length) {
    console.log('Dry run. Re-run with `--args apply` to archive them.')
  }

  await db.$disconnect()
}
