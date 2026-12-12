import knock from 'src/lib/knock'

const PAGE_SIZE = 50

/** 50 pages of 50 is far past any real song; the cap only stops a runaway. */
const MAX_PAGES = 50

/**
 * Archives the Knock in-app messages for content that has been deleted.
 *
 * The `project_feed_event` rows cascade away with the post, track or song, but
 * the Knock messages do not: they live in Knock's feed store. Without this the
 * What's New feed keeps advertising content that no longer exists, and tapping
 * it deep links into a gallery that cannot show it.
 *
 * Scope it by whichever id owns the deletion. `songId` covers the bulk paths —
 * deleting a song cascades its posts and tracks, and a re-import wipes them
 * with `deleteMany`, so neither ever reaches the per-post call.
 *
 * Archived rather than deleted because the app already excludes archived
 * entries (`archived: .exclude`), and archiving is reversible.
 *
 * Runs on the worker (ThirdParty queue), never inline in the delete mutation —
 * a song with many posts used to hold the artist's delete hostage to up to 50
 * sequential Knock pages, and a Knock outage stalled deletes entirely. Errors
 * now PROPAGATE so BullMQ retries and the worker's failed-handler reports;
 * re-runs are safe because archiving an already-archived message is a no-op.
 */
export const archiveProjectFeedEvents = async ({
  postId,
  trackId,
  songId,
  before,
}: {
  postId?: string
  trackId?: string
  songId?: string
  /**
   * Only archive messages inserted at or before this instant (ISO string).
   *
   * Needed because this runs LATER than the delete that enqueued it, and a
   * song re-import reuses the same song id: by the time the job runs, fresh
   * publishes for the recreated song can already have live What's New
   * messages carrying that songId. The enqueue site passes its deletion-time
   * timestamp so only the messages that existed then are swept, never a newer
   * notification. (Plain deletes don't need it — a deleted post/track/song id
   * is never reused — but any caller may pass it.)
   */
  before?: string
}) => {
  if (!process.env.KNOCK_API_KEY) return

  // Matches the `data` payload `createProjectFeedEvent` sends to
  // `workflows.trigger`, which spreads the event row — so these are the same
  // keys the app filters its feed on.
  const triggerData = postId
    ? { postId }
    : trackId
    ? { trackId }
    : songId
    ? { songId }
    : null

  if (!triggerData) return

  const cutoff = before ? new Date(before) : null

  const ids: string[] = []
  let after: string | undefined

  // Paginate. A song accumulates one message per post and track, so a single
  // page would leave the rest of them stranded in the feed.
  //
  // Bounded, and bails when the cursor stops advancing, so a pathological
  // response can't spin the job forever.
  for (let page_ = 0; page_ < MAX_PAGES; page_++) {
    const response = (await knock.messages.list({
      source: 'project-updates',
      page_size: PAGE_SIZE,
      after,
      // The API takes this as a JSON-encoded string; the SDK's type says
      // object, so it never encodes it for us.
      trigger_data: JSON.stringify(triggerData) as unknown as Record<
        string,
        unknown
      >,
    })) as unknown as {
      entries?: { id: string; inserted_at?: string }[]
      items?: { id: string; inserted_at?: string }[]
      page_info?: { after?: string | null }
    }

    // The endpoint returns `entries`; the SDK types it as `items`. Read both
    // so a type-level fix in a future SDK release doesn't silently no-op it.
    const page = response.entries ?? response.items ?? []
    ids.push(
      ...page
        // Cutoff filter (see `before`). A message with no readable inserted_at
        // is archived anyway: failing toward cleanup matches the no-cutoff
        // behavior, and the field only goes missing if the API shape changes.
        .filter(
          (message) =>
            !cutoff ||
            !message.inserted_at ||
            new Date(message.inserted_at) <= cutoff
        )
        .map((message) => message.id)
        .filter(Boolean)
    )

    const next = response.page_info?.after
    if (!next || next === after || page.length === 0) break
    after = next
  }

  if (!ids.length) return

  // batchSetStatus caps at 1000 ids per call.
  for (let i = 0; i < ids.length; i += 100) {
    await knock.messages.batchSetStatus(ids.slice(i, i + 100), 'archived')
  }
}
