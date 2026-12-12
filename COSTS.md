# What it costs to run MX

This page estimates the monthly cost of a public MX service. It uses the providers that the closed service used, at their list prices. Use it to plan a budget before you launch a fork.

MX on your own computer costs nothing. [`README.md`](README.md), "Get started", shows how to run it.

**CAUTION:** These numbers are estimates, not quotes. Prices change, and your use will not match the assumptions below. Check each provider's pricing page before you plan, and measure your real use after you launch.

## Summary

| Size | Fans who use the app each month | Artists | Cost each month | Cost for each fan each month |
|---|---|---|---|---|
| **One band** | 250 | 1 | about **$80** | $0.32 |
| **Small scene** | 1,000 | 25 | about **$140** | $0.14 |
| **City scene** | 10,000 | 250 | about **$1,100** | $0.11 |
| **Large** | 50,000 | 1,250 | about **$5,100** | $0.10 |

At the **City scene** and **Large** sizes, two items make up most of the cost: media delivery and notifications. "Spend less" below shows how to cut them. With both changes, City scene costs about $370 a month, and Large costs about $1,150.

Prices are the list prices on December 11, 2026, in US dollars, for US regions, with pay-as-you-go billing. The estimates do not include taxes, a domain name, payouts to artists, or your own time.

## Cost by provider

Each value is a monthly cost in US dollars.

| Function | Provider | One band | Small scene | City scene | Large |
|---|---|---|---|---|---|
| Servers: API, web app, worker, encoder, Redis | [Fly.io](https://fly.io/pricing/) | 30 | 85 | 185 | 320 |
| Database and sign-in | [Supabase](https://supabase.com/pricing) Pro | 35 | 35 | 40 | 85 |
| Sign-in codes by SMS | [Twilio](https://www.twilio.com/en-us/sms/pricing/us) | 4 | 9 | 75 | 330 |
| Media storage | [Amazon S3](https://aws.amazon.com/s3/pricing/) | 0 | 3 | 30 | 145 |
| Media delivery to fans | [Amazon CloudFront](https://aws.amazon.com/cloudfront/pricing/) | 0 | 0 | 340 | 1,975 |
| Push and in-app notifications | [Knock](https://knock.app/pricing) | 0 | 0 | 400 | 2,000 |
| Error reports | [Sentry](https://sentry.io/pricing/) | 0 | 0 | 29 | 50 |
| Logs and analytics | [PostHog](https://posthog.com/pricing) | 0 | 0 | 5 | 165 |
| Artist email list | [Resend](https://resend.com/pricing) | 0 | 0 | 0 | 40 |
| iPhone app on the App Store | [Apple Developer Program](https://developer.apple.com/programs/) | 8 | 8 | 8 | 8 |
| **Total** | | **about 80** | **about 140** | **about 1,100** | **about 5,100** |

A 0 means that the use fits in the provider's free allowance.

### What each line includes

- **Fly.io:** The sizes below are starting points. Measure your use, and change them.

  | Machine | One band | Small scene | City scene | Large |
  |---|---|---|---|---|
  | API and web app | 1 × shared-cpu-1x, 1 GB | 2 × shared-cpu-2x, 2 GB | 2 × performance-1x, 2 GB | 4 × performance-1x, 2 GB |
  | Background worker | 1 × shared-cpu-1x, 512 MB | 1 × shared-cpu-1x, 1 GB | 1 × shared-cpu-2x, 2 GB | 2 × shared-cpu-2x, 2 GB |
  | Encoder API | 1 × shared-cpu-1x, 512 MB | 1 × shared-cpu-1x, 512 MB | 1 × shared-cpu-1x, 1 GB | 2 × shared-cpu-1x, 1 GB |
  | Encoder worker (ffmpeg) | 1 × shared-cpu-2x, 2 GB | 1 × performance-1x, 4 GB | 2 × performance-1x, 4 GB | 3 × performance-1x, 4 GB |
  | Redis, with a 1 GB volume | 1 × shared-cpu-1x, 256 MB | 1 × shared-cpu-1x, 512 MB | 1 × shared-cpu-1x, 1 GB | 1 × shared-cpu-2x, 2 GB |

- **Supabase:** One Pro organization ($25) with two projects: sign-in and the MX database. The Pro plan includes 100,000 monthly active users for sign-in. The database moves to a Small instance at City scene and to a Medium instance at Large. For a trial, the Free plan costs $0, but it pauses a project after a week with no use, and it has no backups.
- **Twilio:** One sign-in code for every two monthly fans. Each code costs about $0.013: $0.0083 for the message and about $0.0045 in carrier fees. The line also includes one phone number ($1.15) and the monthly 10DLC campaign fee ($1.50 for low volume, $10 for standard).
- **Amazon S3:** 5 GB for each artist after one year: the uploaded files and the encoded copies.
- **Amazon CloudFront:** 0.5 GB for each monthly fan: about two hours of songs (AAC at 192 kbps) and 20 minutes of video. The first 1 TB each month is free.
- **Knock:** 8 messages for each monthly fan. The Developer plan includes 10,000 messages. The Starter plan costs $250 for 50,000 messages, and $0.005 for each message after that. At Large, ask Knock for a price.
- **Sentry:** The free Developer plan is for one person. The Team plan costs $29.
- **PostHog:** 100 analytics events for each monthly fan, and the server logs. The first 1 million events and 10 GB of logs each month are free.
- **Resend:** One contact for each artist. The free plan includes 1,000 contacts.
- **Apple:** $99 each year. You need it only for the iPhone app.

Two optional services are not in the table. Singular (install attribution) and Google Maps (place search) are off until you set their keys. At these sizes, place search fits in the Google Maps free use.

## One-time costs

| Item | Cost | Notes |
|---|---|---|
| Twilio 10DLC brand registration | $4.50 (low volume) or $46 (standard) | US carriers require it before you can send codes. It can take weeks. Read "Before you launch" in [`README.md`](README.md). |
| Twilio 10DLC campaign vetting | $15 | One time for each campaign. |
| A domain name | about $10 to $20 each year | For the fan site, the artist web app, and the media host. |

## What each sale costs

A song costs $6.99 (`PAID_SONG_PRICE` in `server/api/src/services/songs/songs.ts`). The payment provider takes its fee first. Then the platform keeps its share (`MAJR_PLATFORM_FEE_RATE`, 20%). The artist gets the rest. [`server/api/src/lib/fees.ts`](server/api/src/lib/fees.ts) does this calculation.

| Where the fan buys | Payment fee | Platform share | The artist gets |
|---|---|---|---|
| In the iPhone app (Apple StoreKit) | $1.05 (15%) | $1.19 | $4.75 |
| On the web (Stripe) | $0.50 (2.9% + $0.30) | $1.30 | $5.19 |

- Apple takes 15% only in the [App Store Small Business Program](https://developer.apple.com/app-store/small-business-program/), which is for less than $1 million a year. Above that, Apple takes 30%.
- The platform share pays the monthly cost. At Small scene, about 120 iPhone sales each month pay for the service. At City scene, about 920 sales each month pay for it.
- To change a rate, set it in `server/.env`. The names are in `server/.env.defaults`.

## Spend less

At City scene and above, these changes give the largest savings:

| Change | What it saves | What it costs you |
|---|---|---|
| Keep the media in a store with no delivery fee, such as [Tigris](https://www.tigrisdata.com/pricing) or [Cloudflare R2](https://developers.cloudflare.com/r2/pricing/). | Almost all of the CloudFront line: about $340 at City scene and $1,975 at Large. | A change of settings. MX already uses an S3-compatible store. Read "Use your own providers" in [`README.md`](README.md). |
| Look at a [CloudFront flat-rate plan](https://aws.amazon.com/cloudfront/pricing/). These plans start at $15 a month and have no overage charges. | Most of the CloudFront line. | Check that your use fits the request and data limits of the plan. |
| Send push notifications straight to Apple (APNs), and stop the Knock in-app feed. | The Knock line: about $400 at City scene and $2,000 at Large. | A code change in `server/api/src/lib/knock.ts` and in the iPhone app. Without the feed, the app has no What's New list. |
| Use the Supabase Free plan for a trial. | $35 a month. | No backups, and the project pauses after a week with no use. Do not use it for real fans. |

## How to update this page

To update an estimate, change the assumption in "What each line includes", and then calculate the line again. Keep the date in "Summary" current.
