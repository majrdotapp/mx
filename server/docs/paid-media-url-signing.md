# Signing paid media

**Status: the read side is done and inert. The storage side is not built.** Nothing is signed
today and nothing will be until objects physically move into a protected namespace.

## The problem

Encoded media is served from `MEDIA_BASE_URL` with no signature. The API returns a bare storage
path (`Image.path`, `Video.path`, `Audio.path`) and the clients join it to that base — iOS
`URL+mediaPath.swift`, web `web/src/lib/env.ts`. So the only thing between a paid track and the
open internet is the resolver declining to *name* it: §3 of `paywall-and-entitlements.md` filters
the read lanes by entitlement, and that filter is the whole paywall.

Keys are UUID-prefixed, so nobody can enumerate them. The exposure is narrower than "anyone can
take it": a buyer who has the URL — from a proxy, a network tab, a shared link — can hand it to
anyone, forever, and no entitlement check ever runs again.

## The rule the first attempt got wrong

The first design served a paid object as `protected/<key>?…Signature=…`: a `protected/*` cache
behavior checked the signature, then a CloudFront Function stripped the prefix so S3 saw `<key>`.
The default behavior was left open and already mapped `<key>` to that same object. So anyone
holding a legitimate signed URL could drop the prefix and the query string and fetch the paid
object unsigned.

The general form is worth remembering, because it rules out a whole family of tempting designs:

> **If an unauthenticated cache behavior can turn any URL into a given object, that object is
> public.** An edge rewrite does not add protection; it adds a second, unprotected name for the
> same bytes.

Protection is a property of **where the object lives**, never of the URL used to ask for it. The
same reasoning rules out origin-path tricks, per-object metadata, and anything else that leaves the
open behavior able to reach the bytes.

## The model

Two namespaces, disjoint **in storage**, served by different cache behaviors:

| namespace | behavior | contents |
|---|---|---|
| `public/<key>` | default, open, no signature | cover art, free post and track media, all HLS |
| `protected/<key>` | restricted, trusted key group | paid post and track images and audio |

No rewrite between them. `protected/foo` resolves to an object that physically lives at
`protected/foo`, and the open behavior cannot reach it because there is nothing at the bare key to
reach. The database `path` column holds the real storage path, prefix included, which is what makes
`visibilityOf(path)` a property check rather than a naming convention.

**Two conditions, and neither is sufficient alone.** Disjoint namespaces stop the open CloudFront
behavior reaching a protected object. They do nothing about the bucket's own endpoint: while the
origin is publicly readable, a buyer lifts the key out of a signed `protected/<key>` URL and
fetches the object straight from S3, unsigned, forever — the same aliasing failure one layer down.
So the origin must **also** be private: origin access control plus a bucket policy refusing direct
reads, with both behaviors reading through CloudFront. Namespaces without a private origin is a
paywall with the back door open; a private origin without namespaces is the
all-signed-or-all-unsigned problem above.

**`api/src/lib/mediaVisibility.ts` owns the mapping, and is the only place that does.** Product
state (`tier !== 'FREE'`) becomes an access class (`PUBLIC | PROTECTED`) becomes a namespace, once.
Everything downstream — encoder placement, the tier-change mover, the signing decision — reads from
there rather than re-deriving "is this paid?". A second copy of that rule is how a future tier ends
up stored on the wrong side of the boundary while every individual check still looks correct.

**`api/src/lib/mediaUrl.ts` asks one question:** is this path already in the protected namespace? If
so it appends a CloudFront signature. It never adds, removes or rewrites a prefix, so it cannot
manufacture a URL that promises protection the storage does not provide.

Wired into three resolvers and nowhere else: `Image.path`, `Video.path`, `Audio.path`.

### Two properties of the returned value

**It is a RELATIVE path, not an absolute URL.** Both clients build `${MEDIA_BASE_URL}/${path}`, so
returning `https://media.example.com/…` would give iOS `https://media.example.com/https://media.example.com/…`
and break every image and player. Signing against the same base means the URL the client rebuilds
is byte-for-byte the URL the signature covers — no client change needed.

**The expiry snaps to a 6-hour boundary, not `now + 6h`.** A signature computed from `now` differs
on every request, so every request would be a fresh URL — and Kingfisher keys its image cache on
the URL, as does any HTTP cache in between. Bucketing makes the signed path deterministic per key
and window: at most four distinct URLs per object per day. (CloudFront's own cache is not the
reason — it excludes the signature parameters from its cache key.) The cost is that a URL lives
6–12 hours rather than exactly 6. Against indefinite resharing that is the right trade; it is not a
defence against a leak in the next hour, and nothing here replaces the entitlement filter that
decides whether the path is returned at all.

## Getting there

The order matters more than usual here: **merging deploys straight to production**
(`AGENTS.md` §Merge = Deploy), so there is no environment in between to catch a half-applied
sequence. Every step below is inert or invisible on its own; the protection only exists once
step 5 is in place, and nothing is written into the protected namespace before then.

Steps 2 and 3 are prerequisites an earlier draft left out. The position of 4 and 5 is the other
thing an earlier draft got wrong: they sat *after* placement, which would have meant new paid
uploads living under `protected/` with no signing keys and no restricted behavior — served
unsigned by the open default behavior for the whole interval. Keys and behavior come first
precisely because they cost nothing until there is something to protect.

1. **Ship the read side.** Done. No stored path carries the protected prefix, so every path falls
   through untouched and nothing changes. **The data is the activation gate** — a stronger one than
   an env flag, because no configuration mistake can turn signing on for objects that are still
   public.
2. **Make the origin private.** Origin access control on the distribution, plus a bucket policy
   refusing public and direct reads, so the only route to the bytes is through CloudFront. Both
   behaviors read the same bucket, so public media keeps working exactly as it does today.

   Without this the rest is decorative: a buyer lifts the key out of a signed `protected/<key>`
   URL, fetches it from the S3 endpoint, and shares that unsigned URL indefinitely.

   Check first that nothing fetches the bucket directly. `MEDIA_BASE_URL` is the distribution on
   every client, but a script or service pointed at the S3 endpoint would start failing.
3. **Land the client's 403 refetch.**
   A signed path lives 6–12 hours. An app or a tab left open across that boundary holds URLs that
   have expired, and neither client does anything on a media 403 today — so an entitled member sees
   a broken image or a dead player with no way back. That is a worse experience than the leak it
   replaces, and it lands on paying customers specifically. It must ship **before** anything is
   served through an expiring signature.
4. **Set the signing keys** on the **api** app, over stdin, never argv. Inert on arrival: nothing is
   stored under `protected/` yet, so nothing is signed.

   ```sh
   echo -n 'Key id: ' && read -r KEY_ID
   printf 'CLOUDFRONT_URL_SIGNING_KEY_ID=%s\n' "$KEY_ID" | fly secrets import -a API_APP_NAME
   printf 'CLOUDFRONT_URL_SIGNING_PRIVATE_KEY=%s\n' "$(cat private_key.pem)" \
     | fly secrets import -a API_APP_NAME
   ```

   Replace `API_APP_NAME` with the real app (`fly apps list`) — angle-bracket placeholders are
   shell redirection and will not paste cleanly. A key on the command line is captured by shell
   history, `ps` and terminal transcripts, which is why the value only ever travels on stdin.
5. **Add the restricted cache behavior**: path pattern `protected/*`, same S3 origin, **restrict
   viewer access** on with the key group as trusted signer, and **no prefix-stripping function**.
   Also inert on arrival — the pattern matches nothing until step 6 writes the first object.

   Confirm `MEDIA_BASE_URL` on the api app matches what the clients use: iOS
   `Configuration/Prod.xcconfig` and web `web/src/lib/env.ts` both resolve to
   `https://media.majr.app`. A one-character difference signs a different resource and produces a
   403 nobody can explain.

   With 4 and 5 done, the first object ever written under `protected/` is protected the moment it
   lands. There is no window.
6. **Placement at encode time.** `media-encoder` writes to the namespace it is told, or majr copies
   after encode and stores the final path. Derived from `visibilityFor`, never from the caller.
   This is the step that starts creating protected objects, which is why everything that protects
   them precedes it.
7. **The tier-change mover**, on the ThirdParty queue. The invariant is that the database never
   points anywhere before the destination object exists:
   - FREE → PAID: copy to `protected/`, update path and tier as close to transactionally as two
     stores allow, then delete the public object.
   - PAID → FREE: the reverse.
   - The delete is asynchronous and idempotent, and *every* `Image`/`Video`/`Audio` row under the
     post or track needs its path rewritten, not just one.
8. **Migrate**, paid content first; that is the content with the exposure. Then verify against a
   real purchase. Four checks, and the last two are the ones people skip:

   | request | expected | a wrong answer means |
   |---|---|---|
   | `Audio.path` as the buyer | `protected/…?…Signature=…` | placement or signing did not take |
   | that URL minus the query string | 403 | the key group is not attached to the behavior |
   | the bare key, no prefix | 404 | the object was copied, not moved; the old public name lives |
   | the object from the **S3 endpoint** | 403 | step 2 was skipped; CloudFront is bypassable |

   Then check cover art and a free track still load, and a video still plays.


## Failure behaviour

| condition | result |
|---|---|
| path not in the protected namespace | returned unchanged, no work done |
| protected path, signing unconfigured | returned unsigned → 403, plus an error log |
| signer throws (bad PEM, SDK change) | returned unsigned → 403, plus Sentry and an error log |

Both failure rows **fail closed** and neither throws. `path` is a non-null `String!`, so throwing
would fail the whole GraphQL query — one bad key would blank an entire feed for every user rather
than degrade one asset.

## Not covered

**HLS video.** The encoder returns `<id>/playlist.m3u8` and the player then fetches the segments it
names. A signature on the playlist does not reach those requests, so a protected video would 403
halfway through and simply not play. Video is therefore never placed in the protected namespace —
`visibilityFor` says so explicitly. CloudFront signed **cookies** are the answer, scoped per video
and minted behind the same entitlement check.

That ticket also carries the client's 403 refetch, which is **not** optional and **not** deferred:
step 3 above gates the migration on it. Deferring the cookie work is a choice about how much is
protected; deferring the refetch would break playback for members who have paid.

**Notifications.** A Knock message is a permanent record and is never re-read from our database, so
a media path that goes into one is handed out for as long as the message exists. It must never hold
a path that could later become private, nor an expiring signed URL. Paid posts now send no preview
at all; the better shape is persisting a media id and resolving a URL at
render time.

## What was removed

`lib/s3.ts` carried `getCloudFrontSignedUrl`, `getSignedUrl` and `getDownloadLink`, all with zero
callers. The CloudFront one built its URL under `S3_MEDIA_BUCKET_PRIVATE`, but served media lives in
the public media bucket, so every URL it produced pointed at an object that was not there. They are
deleted rather than fixed in place: a signer with no callers is exactly what the next person copies.
`getS3SignedUrl` stays — still the right primitive for a private-bucket download, and not wrong
about which bucket it is presigning against.
