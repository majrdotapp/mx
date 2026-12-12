# MX endpoints

This file lists every address in MX: the web app pages, the API, the GraphQL operations, the local services, the media encoder, and the iPhone app links.

All addresses are for a local run. Start MX first: follow "Get started" in [`README.md`](README.md). A deployment uses its own domains.

## Contents

1. [Web app pages](#web-app-pages)
2. [API endpoints](#api-endpoints)
3. [GraphQL operations](#graphql-operations)
4. [Local services](#local-services)
5. [Media encoder endpoints](#media-encoder-endpoints)
6. [iPhone app links](#iphone-app-links)

## Web app pages

The artist web app runs at http://localhost:3000. The routes are in [`server/web/src/Routes.tsx`](server/web/src/Routes.tsx).

| Page | Local URL | Who can open it | What it does |
|---|---|---|---|
| Home | http://localhost:3000/ | Anyone | Sends you to the projects page. |
| Sign in | http://localhost:3000/login | Anyone | Sends a code to a phone number. Locally, use `2015550123` and the code `123456`. |
| Sign up | http://localhost:3000/signup | Anyone | Makes a new artist account. |
| Terms of Use | http://localhost:3000/terms/tou | Anyone | Shows the MX Terms of Use. |
| Projects | http://localhost:3000/projects | Signed in | The artist dashboard. Make projects, upload songs and media, write posts, and turn on **Release**. |
| Earnings | http://localhost:3000/earnings | Signed in | Sales and earnings. Before the artist can sell, this address opens **Sell on MX**, and the sidebar shows **Sell on MX** in place of **Earnings**. |
| Sell on MX | http://localhost:3000/account?tab=subscriptions | Signed in | Shows the artist plans. An artist buys a plan to sell. The plans come from Stripe, so without Stripe keys the list is empty (see "Use your own providers" in the README). |
| Artist profile | http://localhost:3000/profile | Signed in | The artist's profile photo or video, website, email, and phone number. |
| Account | http://localhost:3000/account | Signed in | Two tabs: **Account details** (the artist's name and address) and **Subscriptions** (**Sell on MX**). |
| Admin | http://localhost:3000/admin | Admin only | Lists all artists and accounts. Open an artist's projects, or delete an artist or an account. The sidebar shows an **Admin** link to admins. Other users go back to the projects page. |

The app adds the artist slug to each signed-in address. For example, http://localhost:3000/projects opens http://localhost:3000/projects/harbor-lights for the demo artist "Harbor Lights". An account that manages more than one artist selects the artist with the slug. A project page adds the project slug: `/projects/{artistSlug}/{projectSlug}`.

If you are not signed in, a signed-in page sends you to `/login`.

## API endpoints

The API runs at http://localhost:3001. Each endpoint is a function in [`server/api/src/functions/`](server/api/src/functions/).

| Endpoint | Method | Who calls it | How it checks the caller | What it does |
|---|---|---|---|---|
| http://localhost:3001/graphql | POST | The web app and the iPhone app | The sign-in token (see below) | All app data. See [GraphQL operations](#graphql-operations). |
| http://localhost:3001/health | GET | A health check from the host | None | Returns `200` when the API process runs. It does not check the database. |
| http://localhost:3001/env | GET | The web app | None. Its CORS header lets only the web app's domain (`APP_DOMAIN`) read it in a browser. | Returns the public Stripe settings for the web app. |
| http://localhost:3001/filedrop | POST | MinIO, for each new upload | A token signed with `API_KEY_SIGNING_SECRET` | Sends the new upload to the media encoder. |
| http://localhost:3001/encodingCallback | POST | The media encoder | An HMAC signature with `MEDIA_ENCODING_CALLBACK_SECRET` | Saves the encoded media and marks the upload as done. |
| http://localhost:3001/stripe-webhooks | POST | Stripe | The Stripe signature, with `STRIPE_WEBHOOK_SECRET` | Records payments, refunds, disputes, artist plans, and product changes. |
| http://localhost:3001/appStoreNotifications | POST | Apple | Apple's signature on the message | Records App Store refunds and revocations. |

## GraphQL operations

All app data goes through one endpoint: `POST http://localhost:3001/graphql`. The schema is in the `*.sdl.ts` files in [`server/api/src/graphql/`](server/api/src/graphql/). The code for each operation is in [`server/api/src/services/`](server/api/src/services/), in the folder with the same name.

### Call the API

The easiest way to try an operation is the GraphQL Playground. While `yarn dev` runs, open http://localhost:3001/graphql in a browser. Write an operation on the left, then click the run button. The Playground runs only in development.

An operation for "Anyone" needs no sign-in. For example, this command lists the artists. After the seed step, it returns the three demo artists:

```bash
curl -s http://localhost:3001/graphql \
  -H 'content-type: application/json' \
  -d '{"query":"{ artists(limit: 5) { name slug } }"}'
```

Other operations need a sign-in token. Send these two headers. In the Playground, put them in the **Headers** tab as JSON.

```
authorization: Bearer <access token>
auth-provider: identity
```

To get a local access token, sign in at http://localhost:3000. Then, in the browser's developer tools, open Local Storage for `localhost:3000`. The `majr-identity-auth` item holds the session, and its `access_token` value is the token. The token stops working after one hour.

### Who can call an operation

| Value | What it means |
|---|---|
| Anyone | No sign-in. |
| Signed in | Any signed-in user. The service code can also check that the user owns the data. |
| Artist or admin | A user with the ARTIST role or the ADMIN role. The service code also checks that the artist account manages the artist or song. |
| Admin | Only a user with the ADMIN role. |

### Accounts and fans

| Operation | Type | Who can call it | What it does | Schema |
|---|---|---|---|---|
| `me` | query | Signed in | Gets the signed-in user. | [`users.sdl.ts`](server/api/src/graphql/users.sdl.ts) |
| `adminGetUsers` | query | Admin | Lists all users. | [`users.sdl.ts`](server/api/src/graphql/users.sdl.ts) |
| `adminGetUser` | query | Admin | Gets one user. | [`users.sdl.ts`](server/api/src/graphql/users.sdl.ts) |
| `deleteUser` | mutation | Signed in | Deletes an account. A user can delete only their own account. An admin can delete any account. | [`users.sdl.ts`](server/api/src/graphql/users.sdl.ts) |
| `createAccountDeletionRequest` | mutation | Signed in | Asks to delete the caller's account. | [`accountDeletionRequests.sdl.ts`](server/api/src/graphql/accountDeletionRequests.sdl.ts) |
| `fanProfile` | query | Signed in | Gets the caller's fan profile. | [`fanProfiles.sdl.ts`](server/api/src/graphql/fanProfiles.sdl.ts) |
| `updateFanProfile` | mutation | Signed in | Changes the caller's email, birthday, or city. | [`fanProfiles.sdl.ts`](server/api/src/graphql/fanProfiles.sdl.ts) |
| `followArtist` | mutation | Signed in | Follows an artist. | [`fanProfiles.sdl.ts`](server/api/src/graphql/fanProfiles.sdl.ts) |
| `unfollowArtist` | mutation | Signed in | Removes an artist from the artists that the caller follows. | [`fanProfiles.sdl.ts`](server/api/src/graphql/fanProfiles.sdl.ts) |
| `followSong` | mutation | Signed in | Follows a song. | [`fanProfiles.sdl.ts`](server/api/src/graphql/fanProfiles.sdl.ts) |
| `unfollowSong` | mutation | Signed in | Removes a song from the songs that the caller follows. | [`fanProfiles.sdl.ts`](server/api/src/graphql/fanProfiles.sdl.ts) |

### Artists

| Operation | Type | Who can call it | What it does | Schema |
|---|---|---|---|---|
| `completeArtistSignup` | mutation | Signed in | Makes the signed-in account an artist, and creates its artist. | [`artistSignup.sdl.ts`](server/api/src/graphql/artistSignup.sdl.ts) |
| `createArtist` | mutation | Admin | Makes an artist. | [`artists.sdl.ts`](server/api/src/graphql/artists.sdl.ts) |
| `updateArtist` | mutation | Artist or admin | Changes an artist's details. | [`artists.sdl.ts`](server/api/src/graphql/artists.sdl.ts) |
| `deleteArtist` | mutation | Admin | Deletes an artist. | [`artists.sdl.ts`](server/api/src/graphql/artists.sdl.ts) |
| `setProfileMedia` | mutation | Artist or admin | Sets the artist's profile photo or video. | [`artists.sdl.ts`](server/api/src/graphql/artists.sdl.ts) |
| `artists` | query | Anyone | Lists artists. | [`artists.sdl.ts`](server/api/src/graphql/artists.sdl.ts) |
| `artistsV2` | query | Anyone | Lists artists, one page at a time. | [`artists.sdl.ts`](server/api/src/graphql/artists.sdl.ts) |
| `adminGetArtists` | query | Artist or admin | Lists the artists that the caller manages. An admin gets all artists. | [`artists.sdl.ts`](server/api/src/graphql/artists.sdl.ts) |
| `adminGetArtist` | query | Artist or admin | Gets one artist that the caller manages, with its dashboard fields. | [`artists.sdl.ts`](server/api/src/graphql/artists.sdl.ts) |
| `artist` | query | Anyone | Gets one artist by ID or by slug. | [`artists.sdl.ts`](server/api/src/graphql/artists.sdl.ts) |
| `updateContact` | mutation | Signed in | Changes an artist's contact details. | [`contacts.sdl.ts`](server/api/src/graphql/contacts.sdl.ts) |

### Songs, posts, and media

| Operation | Type | Who can call it | What it does | Schema |
|---|---|---|---|---|
| `song` | query | Anyone | Gets one song (project) by ID, or by artist slug and song slug. | [`songs.sdl.ts`](server/api/src/graphql/songs.sdl.ts) |
| `songs` | query | Anyone | Lists songs (projects) by ID, or by artist slug and song slug. | [`songs.sdl.ts`](server/api/src/graphql/songs.sdl.ts) |
| `adminGetSong` | query | Artist or admin | Gets one song with its dashboard fields. | [`songs.sdl.ts`](server/api/src/graphql/songs.sdl.ts) |
| `adminGetSongs` | query | Admin | Lists all songs. | [`songs.sdl.ts`](server/api/src/graphql/songs.sdl.ts) |
| `importSong` | mutation | Admin | Makes an artist and a song, with its posts and media, from one JSON object. | [`songs.sdl.ts`](server/api/src/graphql/songs.sdl.ts) |
| `createSong` | mutation | Artist or admin | Makes a new project (song). It also makes the project's first post. | [`songs.sdl.ts`](server/api/src/graphql/songs.sdl.ts) |
| `updateSong` | mutation | Artist or admin | Changes a song. This includes the **Release** switch. | [`songs.sdl.ts`](server/api/src/graphql/songs.sdl.ts) |
| `deleteSong` | mutation | Artist or admin | Deletes a song. | [`songs.sdl.ts`](server/api/src/graphql/songs.sdl.ts) |
| `setCoverMedia` | mutation | Artist or admin | Sets the song's cover photo or video. | [`songs.sdl.ts`](server/api/src/graphql/songs.sdl.ts) |
| `publishSong` | mutation | Admin | Puts a song in the iPhone feed: it sets the release date. README Step 8, item 8 does the same with SQL. | [`songs.sdl.ts`](server/api/src/graphql/songs.sdl.ts) |
| `updateLyrics` | mutation | Artist or admin | Changes a song's lyrics. | [`lyrics.sdl.ts`](server/api/src/graphql/lyrics.sdl.ts) |
| `createTrack` | mutation | Artist or admin | Adds an audio track to a song. | [`tracks.sdl.ts`](server/api/src/graphql/tracks.sdl.ts) |
| `updateTrack` | mutation | Artist or admin | Changes an audio track. | [`tracks.sdl.ts`](server/api/src/graphql/tracks.sdl.ts) |
| `deleteTrack` | mutation | Artist or admin | Deletes an audio track. | [`tracks.sdl.ts`](server/api/src/graphql/tracks.sdl.ts) |
| `discoverPosts` | query | Anyone | Gets the iPhone feed: released, free posts in a random order, one page at a time. Send the same `seed` (0 to 1) for each page. | [`posts.sdl.ts`](server/api/src/graphql/posts.sdl.ts) |
| `createPost` | mutation | Signed in | Adds a post to a song. The caller must belong to the song's artist. | [`posts.sdl.ts`](server/api/src/graphql/posts.sdl.ts) |
| `updatePost` | mutation | Artist or admin | Changes a post. | [`posts.sdl.ts`](server/api/src/graphql/posts.sdl.ts) |
| `deletePost` | mutation | Artist or admin | Deletes a post. | [`posts.sdl.ts`](server/api/src/graphql/posts.sdl.ts) |
| `createUploads` | mutation | Artist or admin | Makes upload records. Each one has an `uploadUrl` to send the file to. | [`uploads.sdl.ts`](server/api/src/graphql/uploads.sdl.ts) |
| `deleteUpload` | mutation | Signed in | Deletes an upload. | [`uploads.sdl.ts`](server/api/src/graphql/uploads.sdl.ts) |

### Feed, search, and app checks

| Operation | Type | Who can call it | What it does | Schema |
|---|---|---|---|---|
| `search` | query | Anyone | Finds songs that have a release date, by song title or artist name. A new song appears in the results within one minute. | [`search.sdl.ts`](server/api/src/graphql/search.sdl.ts) |
| `clientVersionPolicy` | query | Anyone | Tells an app version whether it must update. | [`clientVersionPolicy.sdl.ts`](server/api/src/graphql/clientVersionPolicy.sdl.ts) |
| `supportedClients` | query | Anyone | Returns an empty list. Old app versions still call it. | [`supportedClients.sdl.ts`](server/api/src/graphql/supportedClients.sdl.ts) |
| `updateDeviceToken` | mutation | Signed in | Saves the iPhone's push token, so that the user can get notifications. | [`deviceTokens.sdl.ts`](server/api/src/graphql/deviceTokens.sdl.ts) |

### Sales and earnings

| Operation | Type | Who can call it | What it does | Schema |
|---|---|---|---|---|
| `products` | query | Signed in | Lists the artist plans that are for sale (from Stripe). | [`products.sdl.ts`](server/api/src/graphql/products.sdl.ts) |
| `product` | query | Signed in | Gets one artist plan. | [`products.sdl.ts`](server/api/src/graphql/products.sdl.ts) |
| `sellingTerms` | query | Artist or admin | Gets the price of a paid song, and what the artist earns from each sale. | [`products.sdl.ts`](server/api/src/graphql/products.sdl.ts) |
| `createCheckoutSession` | mutation | Signed in | Starts a Stripe checkout for an artist plan (**Sell on MX**). | [`checkouts.sdl.ts`](server/api/src/graphql/checkouts.sdl.ts) |
| `completeCheckoutSession` | mutation | Signed in | Finishes a Stripe checkout, and lets the artist sell. | [`checkouts.sdl.ts`](server/api/src/graphql/checkouts.sdl.ts) |
| `checkoutSession` | query | Signed in | Gets the status of a Stripe checkout. | [`checkouts.sdl.ts`](server/api/src/graphql/checkouts.sdl.ts) |
| `adminGetTransactions` | query | Admin | Lists all purchases. | [`transactions.sdl.ts`](server/api/src/graphql/transactions.sdl.ts) |
| `transaction` | query | Signed in | Gets one purchase. | [`transactions.sdl.ts`](server/api/src/graphql/transactions.sdl.ts) |
| `createTransaction` | mutation | Signed in | Starts a fan's purchase of paid content. | [`transactions.sdl.ts`](server/api/src/graphql/transactions.sdl.ts) |
| `createTransactionPaymentIntent` | mutation | Signed in | Makes the Stripe payment for a purchase. | [`transactions.sdl.ts`](server/api/src/graphql/transactions.sdl.ts) |
| `completeTransaction` | mutation | Signed in | Finishes a purchase. The API checks the payment, then gives the fan access. | [`transactions.sdl.ts`](server/api/src/graphql/transactions.sdl.ts) |
| `revenueReport` | query | Artist or admin | Gets an artist's sales and earnings. | [`reporting.sdl.ts`](server/api/src/graphql/reporting.sdl.ts) |
| `entitlements` | query | Admin | Lists which users own which paid content. | [`entitlements.sdl.ts`](server/api/src/graphql/entitlements.sdl.ts) |
| `entitlement` | query | Admin | Gets one ownership record. | [`entitlements.sdl.ts`](server/api/src/graphql/entitlements.sdl.ts) |
| `grantEntitlement` | mutation | Admin | Gives a user access to paid content. | [`entitlements.sdl.ts`](server/api/src/graphql/entitlements.sdl.ts) |
| `revokeEntitlement` | mutation | Admin | Takes back a user's access to paid content. | [`entitlements.sdl.ts`](server/api/src/graphql/entitlements.sdl.ts) |

## Local services

Docker and the Supabase CLI run these services. The passwords below are local values from `server/docker-compose.yml` and `server/.env.defaults`. Never use them on a server that other people can reach.

| Service | Local address | What it is | How to open it |
|---|---|---|---|
| Sign-in (Supabase Auth) | http://127.0.0.1:54321/auth/v1 | Sends and checks phone codes, and signs the access tokens. | The apps call it. Its settings are in `identity/supabase/config.toml`. |
| Sign-in database | `127.0.0.1:54322` | The Postgres database of the sign-in service. | `npx supabase@2.118.0 status --workdir ../identity` (in `server/`) shows the connection string. |
| MX database | `localhost:5432`, database `majr` | Postgres with all MX data. | In `server/`: `docker compose exec appdb psql -U postgres -d majr` |
| Redis | `localhost:6379` | The job queue for the worker and the encoder. | In `server/`: `docker compose exec redis redis-cli` |
| File storage (MinIO) | http://localhost:9000 | S3-compatible storage. Public files are at `http://localhost:9000/public/<path>`. | The apps and the encoder use it. |
| File storage console | http://localhost:9001 | A web page to see the buckets and files. | User `minio-root-user`, password `minio-root-password`. |
| Media encoder | http://127.0.0.1:8080 | Converts uploads to streaming media. | See the next section. |
| Key map | No address on your computer | Tells the encoder which API key to accept. | Only the encoder calls it. |

## Media encoder endpoints

The media encoder runs at http://127.0.0.1:8080. The full contract is in [`media-encoder/README.md`](media-encoder/README.md). The `/v1` and `/mcp` endpoints need `Authorization: Bearer <key>`. Locally, the key is `MEDIA_ENCODING_SERVICE_TOKEN` in `server/.env`.

| Endpoint | Method | What it does |
|---|---|---|
| `/` | GET | Describes the service. |
| `/healthz` | GET | Returns `{"status":"ok"}`. No key. |
| `/llms.txt` | GET | A short guide for AI agents. |
| `/openapi.json` | GET | The API description in OpenAPI format. |
| `/v1/uploads` | POST | Gives a temporary upload URL, for a caller with no storage of its own. Locally, MX does not use it. |
| `/v1/encode` | POST | Starts an encode job. MX calls it from `/filedrop`. |
| `/v1/jobs/{jobId}` | GET | Gets the status and the result of a job. |
| `/mcp` | POST | The same operations for AI agents, over the Model Context Protocol. A GET answers 405. |

## iPhone app links

The iPhone app opens these web links. The routes are in [`ios/Packages/mx/Sources/Routing/Routing.swift`](ios/Packages/mx/Sources/Routing/Routing.swift). The domain `getmx.app` belonged to the closed service. A fork must change it in `ios/project.yml` (`applinks:`) and on its own website.

| Link | Opens |
|---|---|
| `https://getmx.app` | The feed |
| `https://getmx.app/{artistSlug}` | An artist |
| `https://getmx.app/{artistSlug}/{songSlug}` | A song |
| `https://getmx.app/{artistSlug}/{songSlug}/posts/{postId}` | A post |
| `https://getmx.app/{artistSlug}/{songSlug}/tracks/{trackId}` | A track |
