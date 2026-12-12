# Paywall & entitlements

**Status:** Describes how MX decides who can see and buy premium song content,
across web and iOS. Verified against the code on 2026-06-12. File/line refs may
drift — treat the code as canonical.

**Customer-facing framing:** this logic is the promise to two people at once — a
**member** sees and keeps exactly what they paid for (nothing less, nothing
leaked for free), and an **artist** can edit their work freely but can't
accidentally (or via a disabled account) sell something the platform isn't
ready to sell. Every rule below is in service of one of those two.

---

## 1. The model

**Tiers.** `OfferTier` is `FREE | PROMOTIONAL | PAID` (default `FREE`) on `Song`,
`Post`, and `Track`. `Post`/`Track` also carry `price Decimal?(10,2)`.

> ⚠️ **`PROMOTIONAL` behaves differently per lane — document it per-lane, don't
> assume one rule.** The **write gate** (`updatePost`/`updateTrack`/`updateSong`)
> treats it as non-`FREE`, so it requires the **artist's `commerceEnabled`** (an
> authorization check, _not_ a purchaser entitlement). The read path **`postsV2`**
> requires a purchaser **entitlement** for it. The **premium read lanes**
> (`premiumPosts`/`premiumTracks`) filter strictly `tier === 'PAID'` and so
> **deliberately do not surface `PROMOTIONAL` at all**. That per-lane split is the
> current, intended-as-coded behavior.

**Entitlements.** Owning content is recorded as `Entitlement` rows. Each row
points at _one_ of `songId` / `postId` / `trackId`. On every request,
`getCurrentUser` (`api/src/lib/auth.ts:85`) folds the signed-in user's
(non-deleted) entitlements into **three Sets** on `context.currentUser`:

```ts
context.currentUser.entitlements = {
  songs: Set<string>, // songIds the user owns
  posts: Set<string>, // postIds the user owns
  tracks: Set<string>, // trackIds the user owns
}
```

**The key nuance — song purchases are song-level.** Buying a song grants a
single song-level entitlement (`songId` set), **not** a per-post/per-track
entitlement for every item under it. So a correct "can this user see item X?"
check is:

> `ownsTheParentSong` **OR** `ownsItemX directly`

i.e. `entitlements.songs.has(songId) || entitlements.{posts,tracks}.has(itemId)`.
Missing the `ownsSong` half silently locks song-buyers out of the content they
paid for; missing the per-item half locks out à-la-carte buyers. Both halves are
required.

---

## 2. The public vs authenticated surface (SDL directives)

The paywall starts in the SDL (`api/src/graphql/songs.sdl.ts`,
`songContent.sdl.ts`). The `Song` type mixes public and gated fields:

| Field                           | Directive                                 | Who can call                         |
| ------------------------------- | ----------------------------------------- | ------------------------------------ |
| `song(...)` (Query)             | `@skipAuth`                               | anyone (public song page)            |
| `preview: SongContent`          | `@skipAuth`                               | anyone — the public preview envelope |
| `posts`, `tracks`, `lyrics`     | `@requireAuth`                            | any signed-in user                   |
| `postsV2(first, after)`         | `@skipAuth`                               | **anyone, incl. anonymous**          |
| `premiumPosts`, `premiumTracks` | `@requireAuth`                            | any signed-in user                   |
| `entitlements`                  | `@requireAuth(roles: ["ADMIN"])`          | admins                               |
| `adminPosts`, `adminTracks`     | `@requireAuth(roles: ["ADMIN","ARTIST"])` | owning artist / admin                |

### ⚠️ The bug class this guards against

**`@requireAuth` means "is logged in," not "is entitled."** A directive alone
cannot enforce the paywall — any signed-in, non-purchasing user passes
`@requireAuth`. And `postsV2` is `@skipAuth`, so anonymous callers reach the
resolver directly. Therefore **the entitlement decision must live in the
resolver, not the directive.** This is exactly the gap that the resolver check closes.

---

## 3. Read paths (what content a caller gets back)

All in `api/src/services/posts/posts.ts` and `…/tracks/tracks.ts`.

**`posts` / `tracks`** — returns FREE plus items the current user owns:

```ts
posts.filter(
  (p) => p.tier === 'FREE' || currentUser?.entitlements.posts.has(p.id)
)
```

These back both the `@requireAuth` `Song.posts`/`tracks` **and** the anonymous
preview path (`Song.preview @skipAuth` → `SongContent.posts`/`tracks`, which have
no auth directive). They must **not** assume authentication — the optional
`currentUser?.` is exactly what keeps anonymous previews to FREE content.

**`premiumPosts` / `premiumTracks`** — the paid lane; entitlement-gated with the
`ownsSong` rule from §1. The filter is strictly `tier === 'PAID'`, so
`PROMOTIONAL` items are **intentionally excluded from the premium lane** as
currently coded — neither gated nor shown here (this is deliberate per-lane
behavior, see §1):

```ts
const ownsSong = !!currentUser?.entitlements.songs.has(songId)
posts.filter(
  (p) =>
    // NOTE: strictly PAID — PROMOTIONAL items are excluded from this lane
    p.tier === 'PAID' &&
    (ownsSong || !!currentUser?.entitlements.posts.has(p.id))
)
```

Without this filter, `@requireAuth` would hand paid audio/posts to any logged-in
user via the public `@skipAuth` song preview.

**`ProjectFeedEvent.post` / `.track`** (reached from `Artist.feed`, which is `@skipAuth`) — the one
route to a Post that does **not** go through the filters above: it reads by primary key. The iOS
feed selects `post { images { path } videos { path } }`, so until this was fixed every paid post's
media was readable by an anonymous caller with the artist's slug. It now returns the post with
empty `images`/`videos` — and the track with a null `audio` — unless `ownsSong || ownsItem`. The
event, caption and tier still show; only the thing being sold is withheld.

The same rule reaches the notification payload: `notifyProjectFeedEvent` used to persist the
post's first image path as `previewImage`, so a post's media travelled into a Knock record that
lives indefinitely — never re-read from our database, and only *hidden* by archiving, not revoked.
No post media goes in there now, for any tier. FREE is not a safe exception: `updatePost` lets an
artist flip a post to PAID afterwards, by which time the path has already shipped to every
follower. The rule is about what a path might **become**. The client falls back to the song cover,
which is public.

**`postsV2`** — public/paginated, so it gates **inside** the Prisma query and
must handle the anonymous case explicitly. **Current behavior** unlocks a paid
post only when the user owns it **directly** (post-level entitlement):

```ts
const currentUserId = context.currentUser?.id
where: {
  songId, status: 'READY',
  OR: [
    { tier: 'FREE' },
    // Only add the filter when authenticated. `userId: undefined` makes Prisma
    // DROP the filter and match every purchased post → paywall bypass.
    ...(currentUserId
      ? [{ entitlements: { some: { userId: currentUserId } } }]
      : []),
  ],
}
```

Anonymous → FREE only; signed-in → FREE + directly-owned posts.

> ⚠️ **Known gap — fix in progress (separate PR, not yet shipped on this path):**
> a song purchase creates a _song-level_ entitlement (no per-post rows), so a
> member who bought the **song** sees only its FREE posts through this paginated
> path — even though `premiumPosts` honors `ownsSong`. The fix adds a song branch
> to the `OR`:
>
> ```ts
> {
>   song: {
>     entitlements: {
>       some: {
>         userId: currentUserId
>       }
>     }
>   }
> } // bought the song
> ```

---

## 4. Write path — the commerce gate (`updatePost` / `updateTrack`)

An artist has `commerceEnabled` (boolean). The gate lives in the **update
mutations**, but the two implementations differ:

- **`updatePost`/`updateTrack`** (below) compare the request against the
  **stored** record and fire only on a _real_ change onto a paid configuration —
  so benign edits (title-only, unchanged-`PAID` full-form resubmits) are allowed.
- **`updateSong`** (`songs.ts`) uses a **naive** `input.tier !== 'FREE' &&
!commerceEnabled` check with no compare-against-stored. ⚠️ For a
  commerce-disabled artist it **over-blocks**: a title-only edit that omits `tier`,
  or a full-form resubmit carrying an unchanged `PAID` tier, still trips the gate
  and is rejected. It does not have the same request-versus-record check — a known inconsistency.

> ⚠️ **The create mutations are NOT gated.** `createTrack` checks upload
> ownership; `createPost` checks artist membership **only on the
> `songId`/`songSlug` branch** (the `artistId`-only path is unchecked, and the
> upload `updateMany` isn't asserted to have matched a row). Both then persist
> `input.tier`/`input.price` as-is, so a commerce-disabled artist can still
> _create_ paid/PROMOTIONAL content. If the create flows (incl. the iOS Share
> Extension) need the same protection, the gate must be extended — treat this as
> a current gap.

This is subtle because **clients resubmit the whole record.** `web` `PostForm`/
`TrackForm` autosave the entire form on every `onBlur`, and the iOS app posts
similarly — so an unchanged `tier: 'PAID'` and `price` ride along even on a
title-only edit. Naive checks (`input.tier !== 'FREE'`, or "any present paid
field") therefore wrongly block metadata edits.

The gate compares the **request against the stored record** and fires
only on a _real_ change that lands on a paid configuration:

```ts
// selects stored tier + price
const resultingTier = input.tier ?? p?.tier
const tierChanged = input.tier != null && input.tier !== p?.tier
const priceChanged =
  input.price !== undefined &&
  (input.price == null
    ? p?.price != null
    : p?.price == null || Number(input.price) !== Number(p.price))

if (
  resultingTier !== 'FREE' &&
  (tierChanged || priceChanged) &&
  !owningArtist?.commerceEnabled
) {
  throw new ForbiddenError('Commerce is not enabled for this artist')
}
```

Behaviour matrix (commerce **disabled**):

| Edit                                                            | Result     |
| --------------------------------------------------------------- | ---------- |
| Title/caption only (full form resubmits unchanged PAID + price) | ✅ allowed |
| Title/caption on a FREE item                                    | ✅ allowed |
| FREE → PAID                                                     | 🚫 blocked |
| Price changed on a PAID item                                    | 🚫 blocked |
| Price cleared (`null`) on a PAID item                           | 🚫 blocked |
| PAID → FREE (removing commerce)                                 | ✅ allowed |

When commerce is **enabled**, the gate never fires.

### Owner resolution

A post belongs to either a song's artist (song-backed) or a direct artist
(artist-only post, `songId` null). Permission/commerce checks use
`owningArtist = p?.song?.artist ?? p?.artist` — prefer the song's artist for
song-backed posts, fall back to the direct artist for artist-only posts.

### Tier/price coercion invariant

After the gate, both resolvers normalize **on `input.tier`**: `tier === 'FREE'` ⇒
`price = null`; `tier === 'PAID'` with `price === null` ⇒ downgrade to `FREE`. The
_intent_ is that a PAID item always has a non-null price (so `createTransaction`
can write it into the non-null `Transaction.amount`). ⚠️ **This isn't fully
enforced:** when commerce is _enabled_ the gate doesn't fire, and normalization
keys on `input.tier === 'PAID'` — so a request sending `price: null` while
**omitting `tier`** skips both and can leave an existing PAID item priced null.
Hardening the gate/normalization for that case is a separate follow-up.

---

## 5. Purchase paths — StoreKit, Apple Pay (Stripe), and Stripe checkout

**`completeTransaction`** (`api/src/services/transactions/transactions.ts`) has
**two verification rails** — it picks by which proof the client sends and **fails
closed if neither verifies**. Plus a separate Web/Stripe checkout flow. Don't
conflate them:

- **iOS / StoreKit (IAP) — songs (fixed price tiers):** `input.jws`, the
  Apple-signed StoreKit transaction, is verified via `verifyAppStoreTransaction`
  (`api/src/lib/appStore.ts`, built on `@apple/app-store-server-library`): the
  signature must chain to Apple's roots, the bundle id must match, the transaction
  must not be revoked, the signed `appAccountToken` must equal the transaction id,
  the trusted `productId` must map to the transaction's price tier
  (`APPSTORE_PRODUCT_AMOUNTS` — keyed by productId, so it is currency-agnostic and
  works for non-US storefronts), and Sandbox transactions are accepted only for
  users in `APPSTORE_SANDBOX_ALLOWED_USER_IDS`. **Fails closed**: verification
  returns null (nothing granted) until the deploy sets `APPSTORE_ENVIRONMENT` /
  `APPLE_ROOT_CERTS_DIR` / (production) `APPLE_APP_APPLE_ID` **and** the iOS client
  sends `Transaction.jwsRepresentation` as `input.jws`. The legacy
  `input.appStoreTransaction` blob is stored for audit only, never trusted for
  authorization. (History: this replaced a forgeable correlation-only check where
  any signed-in user could mint an entitlement for free.)
  Every one of these fail-closed paths now **says so at error level and raises a
  Sentry event**, naming the variable at fault: an unusable
  `APPSTORE_PRODUCT_AMOUNTS`, a `productId` Apple sold that the map has no price
  for, or a verifier the deploy never configured. Each stops all song revenue
  while looking to the buyer like an ordinary declined purchase, and each used to
  leave only a `logger.warn` behind. `APPSTORE_PRODUCT_AMOUNTS` is additionally
  checked when the GraphQL handler is built, so a bad value is found by whoever
  set it rather than by the first person who tries to buy something.
- **iOS / Apple Pay via Stripe — tracks & posts (arbitrary artist-set prices):**
  StoreKit IAP can't express arbitrary prices, so tracks/posts settle through
  Stripe. `createTransactionPaymentIntent` creates a Stripe **PaymentIntent** for
  the transaction's amount (computed **server-side**, never from the client),
  stamped with `metadata.transactionId`, and returns `{ id, clientSecret }`; the
  client confirms the payment with the secret via the Stripe iOS SDK, then calls
  `completeTransaction` with the id as `input.stripePaymentIntentId`. Completion (`api/src/lib/stripe.ts`) retrieves the
  PaymentIntent and requires `status === 'succeeded'`, `metadata.transactionId`
  equal to this transaction, and a matching amount/currency before granting — so a
  client can't complete with an unpaid, mis-bound, or cheaper intent. **Fails
  closed** if the intent doesn't verify.

  Completion has two paths and one grant. The client calls `completeTransaction`
  as soon as Stripe confirms — that's the **fast path**, and it's what gets the
  buyer their content immediately. Stripe's `payment_intent.succeeded` webhook
  (`api/src/functions/stripe-webhooks`) calls `reconcileStripePayment` — that's
  the **durability path**, and it's why a charge that lands is always granted even
  if the client's call is lost, the app is killed, or the device never comes back
  online. Both run the same verification and the same `claimAndGrant`, so there is
  no second definition of what makes a purchase real, and whichever arrives second
  is inert. The iOS client stores nothing: entitlement recovery does not depend on
  that process surviving or remembering anything. (History: the pre-Stripe Apple Pay path
  threw away the PKPayment token — so it never actually charged — and completed via
  a _faked_ `appAccountToken`, the same bypass.)

- **Web / Stripe Checkout:** `api/src/services/checkouts/checkouts.ts` (Stripe
  Checkout sessions — `stripe.checkout.sessions.create`/`retrieve`). Web
  subscription / billing / reconciliation lives here, **not** in the transaction
  mutations.

The StoreKit transaction flow, server-reconciled:

**`createTransaction`** creates a `PENDING` transaction for the item and **dedupes**:
a second buy attempt for the same `(userId, item, PENDING)` reuses the existing
pending row — but only while its snapshotted `amount` still equals the item's
current price. A transaction's amount is **immutable** once created, so if the item
was repriced the stale row is left untouched and a fresh transaction (new id, new
PaymentIntent) is created at the current price; nothing is repriced in place. The
`createTransactionPaymentIntent` mutation independently reloads the current price
and refuses on a mismatch, so a stale row can't be paid at the old amount even by
calling that mutation directly.

**`completeTransaction`** is **idempotent**: after authorization,
`status === 'SUCCESS'` returns the existing transaction unchanged; any
non-`PENDING` status is rejected. Only a `PENDING` transaction can transition to
complete.

### Why idempotency is load-bearing on iOS (not theoretical)

The iPhone app's `Store.swift` calls the backend `completeTransaction` from **two**
places for the same purchase:

1. the direct `purchase()` success path, and
2. a `listenForTransactions()` task looping `StoreKit.Transaction.updates`, which
   StoreKit re-delivers — including **replaying unfinished transactions on app
   relaunch**.

So `completeTransaction` _will_ be invoked more than once for a single purchase
in normal operation. The status guard + `createTransaction` dedupe prevent
double-completion / double-grant **for sequential retries**. It is now also
**concurrency-safe**: completion claims the `PENDING → SUCCESS` transition with a
conditional `updateMany` (status predicate) inside a `db.$transaction` and
creates the entitlement in the same transaction, so two completions racing while
the row is still `PENDING` can't both grant. (StoreKit ties the purchase to the
backend transaction via `appAccountToken = appTransaction.id`.)

**Concurrent first purchase — closed by the database.** Completion is
concurrency-safe (above), but _opening_ the charge is not: `createTransaction`'s
find-or-create and the already-owned check in `createTransactionPaymentIntent`
are reads, so two first-purchase requests for the same item can race past them
and each open a PaymentIntent. This was an accepted launch risk; it is now
closed where a read cannot close it.

Three **partial unique indexes** (migration
`20260904120000_entitlement_live_unique`) allow exactly one _live_ entitlement
per `(user, song|track|post)`. They are partial on `deleted_at IS NULL` because
revocation is a soft delete — a refunded buyer must be able to purchase again,
which a total unique index would forbid forever. Prisma cannot express that, so
they live in SQL and **must not** be re-added as `@@unique` on the model.

`claimAndGrant` converts the constraint violation into `DuplicateEntitlementError`,
which rolls the claim back untouched; `refundAndFail` then marks the
losing transaction `FAILED` (so it never counts as a sale) and refunds the card
on the Stripe rail with a transaction-keyed idempotency key. The worst outcome of
the race is one entitlement, one net charge, and a logged incident.

### Refunds — reconciled out of band

Neither purchase proof can see a refund coming. A StoreKit JWS's
`revocationDate` only reflects what Apple knew when it signed, and a Stripe
PaymentIntent stays `succeeded` forever after a refund. A refund only ever
arrives as an event, so two endpoints listen for one and both call
`reconcileRefund` — the single place that applies it:

| Rail     | Endpoint                                                              | Events                                                                             |
| -------- | --------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| StoreKit | `functions/appStoreNotifications` (App Store Server Notifications V2) | `REFUND`, `REVOKE`                                                                 |
| Stripe   | `functions/stripe-webhooks`                                           | `charge.refunded` (full refunds only), `charge.dispute.closed` with `status: lost` |

`reconcileRefund` marks the transaction `REFUNDED` — `revenueReport` counts
`SUCCESS` only, so the artist is no longer paid for it — and soft-deletes the
entitlement, which both preserves the audit trail and leaves the buyer free to
purchase again.

Setup: register `https://<your API host>/appStoreNotifications` in App Store Connect
(App Information → App Store Server Notifications) for production and sandbox.
Apple's signature is the authentication — there is no shared secret. Verification
uses the same env as the purchase path (`APPSTORE_ENVIRONMENT`,
`APPLE_ROOT_CERTS_DIR`, `APPLE_APP_APPLE_ID`) and fails closed without it. On the
Stripe side, subscribe the endpoint to `charge.refunded` and
`charge.dispute.closed`.

Not yet handled: partial refunds (the buyer keeps access, which is intended) and
`REFUND_REVERSED` (Apple undid a refund — today the buyer has to purchase again).

---

## 6. How iOS consumes this — the server filter _is_ the paywall

The iPhone app's `SongContentQuery.swift` requests `posts`, `tracks`, `premiumPosts`,
and `premiumTracks` and renders **exactly what the server returns** — there is no
client-side entitlement check. Verified against the iOS repo. Two direct
consequences:

- The §3 resolver filters _are_ the iOS paywall. A gap there is a content leak on
  iOS, not just web.
- iOS does no local gating to "save us" — the server must be correct on its own.

Likewise the §4 commerce gate and §5 purchase logic govern the iOS Share
Extension (`createTrack`/`createPost`) and StoreKit purchase flow respectively.

---

## 7. Invariants & gotchas (quick reference)

- Entitlement checks need **both** `ownsSong` and per-item — never just one.
- `@requireAuth` ≠ entitled. Gate premium reads in the resolver.
- `postsV2` is `@skipAuth`: anonymous must get FREE only; never let
  `userId: undefined` reach a Prisma `some` filter.
- A `PAID` item must have a non-null `price` (transaction amount is non-null).
- The commerce gate compares to the **stored** record because clients resubmit
  full form data; don't reintroduce "any present paid field = blocked."
- `completeTransaction` must stay idempotent — iOS StoreKit calls it twice.
- Owner of a post = `song.artist ?? artist` (song-backed vs artist-only).
