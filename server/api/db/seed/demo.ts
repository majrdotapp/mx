// The demo data for a local copy of MX. scripts/seed.ts loads it.
//
// Everything here is fictional: the artists, songs, lyrics, fans, and sales.
// The pictures and sounds are in docker/minio/app/majr/demo/.
// scripts/demo-media.sh makes all of them except the three artist photos. Each id is fixed, so the seed is the same
// on each computer and safe to run again.
//
// The demo artist account uses the test phone number +1 201 555 0123 (code
// 123456). identity/supabase/seed.sql makes its sign-in identity with the
// same id as DEMO_USER_ID, so a sign-in on the web or the iPhone opens this
// account.

const id = (prefix: string, n: number) =>
  `${prefix}000000-0000-4000-8000-${String(n).padStart(12, '0')}`

export const DEMO_USER_ID = id('10', 1)

const created = new Date('2026-01-05T17:00:00Z')
const stamp = { createdAt: created, updatedAt: created }

const media = (file: string) => `demo/${file}`

// People. The first one is the demo artist account. The others are fans.
const fans = [
  ['maya@example.com', 'Portland, OR', '1996-04-12'],
  ['leo@example.com', 'Austin, TX', '1991-09-30'],
  ['ines@example.com', 'Chicago, IL', '2001-01-18'],
  ['sam@example.com', 'Brooklyn, NY', '1988-11-02'],
  ['priya@example.com', 'Seattle, WA', '1994-07-21'],
  ['omar@example.com', 'Atlanta, GA', '1999-03-05'],
  ['grace@example.com', 'Denver, CO', '1985-12-14'],
  ['tomas@example.com', 'Minneapolis, MN', '2003-06-27'],
] as const

export const users = [
  { id: DEMO_USER_ID, phone: '+12015550123', roles: 'ARTIST' as const },
  ...fans.map((_, n) => ({
    id: id('10', n + 2),
    phone: `+120155501${50 + n}`,
    roles: 'FAN' as const,
  })),
].map((user) => ({ ...user, ...stamp, lastSeenAt: created }))

export const fanProfiles = [
  { userId: users[0].id, phone: users[0].phone },
  ...fans.map(([email, location, birthday], n) => ({
    userId: users[n + 1].id,
    phone: users[n + 1].phone,
    email,
    location,
    birthday: new Date(birthday),
  })),
].map((profile, n) => ({ id: id('b0', n + 1), ...profile, ...stamp }))

// Images that belong to no post: artist pictures and song covers.
const coverImage = (n: number, file: string) => ({
  id: id('50', n),
  path: media(file),
  aspectRatio: 1,
  ...stamp,
})

export const coverImages = [
  coverImage(1, 'harbor-lights.webp'),
  coverImage(2, 'neon-orchard.webp'),
  coverImage(3, 'quiet-hours.webp'),
  coverImage(11, 'slow-tide.webp'),
  coverImage(12, 'lantern-hours.webp'),
  coverImage(13, 'night-market.webp'),
  coverImage(14, 'paper-boats.webp'),
]

export const artists = [
  {
    id: id('20', 1),
    name: 'Harbor Lights',
    slug: 'harbor-lights',
    coverImageId: id('50', 1),
    // The demo account sells "Lantern Hours", so its sales report has data.
    commerceEnabled: true,
  },
  {
    id: id('20', 2),
    name: 'Neon Orchard',
    slug: 'neon-orchard',
    coverImageId: id('50', 2),
  },
  {
    id: id('20', 3),
    name: 'The Quiet Hours',
    slug: 'the-quiet-hours',
    coverImageId: id('50', 3),
  },
].map((artist) => ({ ...artist, ...stamp }))

export const artistMembers = [{ artistId: artists[0].id, userId: DEMO_USER_ID }]

// Songs. Each one is RELEASED with a release date, so the fan feed shows it.
export const songs = [
  {
    id: id('30', 1),
    title: 'Slow Tide',
    slug: 'slow-tide',
    artistId: artists[0].id,
    coverImageId: id('50', 11),
    releasedAt: new Date('2026-03-06T08:00:00Z'),
    tier: 'FREE' as const,
  },
  {
    id: id('30', 2),
    title: 'Lantern Hours',
    slug: 'lantern-hours',
    artistId: artists[0].id,
    coverImageId: id('50', 12),
    releasedAt: new Date('2026-05-15T08:00:00Z'),
    tier: 'PAID' as const,
    price: 6.99,
  },
  {
    id: id('30', 3),
    title: 'Night Market',
    slug: 'night-market',
    artistId: artists[1].id,
    coverImageId: id('50', 13),
    releasedAt: new Date('2026-04-10T08:00:00Z'),
    tier: 'FREE' as const,
  },
  {
    id: id('30', 4),
    title: 'Paper Boats',
    slug: 'paper-boats',
    artistId: artists[2].id,
    coverImageId: id('50', 14),
    releasedAt: new Date('2026-02-20T08:00:00Z'),
    tier: 'FREE' as const,
  },
].map((song) => ({ ...song, ...stamp, status: 'RELEASED' as const }))

// Free posts, each with one portrait image. The paid song has a free post too,
// so fans find it in the feed. The last value is the date the photo was taken:
// the Dial in the iPhone app places each post on its wheel by this date.
const postRows = [
  [
    1,
    songs[0],
    'post-harbor-1.webp',
    'First light on the water. Slow Tide is out now.',
    '2026-03-06T14:12:00Z',
  ],
  [
    2,
    songs[0],
    'post-harbor-2.webp',
    'We recorded the vocal in one take, with the windows open.',
    '2025-11-14T21:40:00Z',
  ],
  [
    3,
    songs[1],
    'post-harbor-3.webp',
    'Lantern Hours: the full song and the demo, only here.',
    '2026-05-15T19:05:00Z',
  ],
  [
    4,
    songs[2],
    'post-neon-1.webp',
    'Night Market started as a voice memo on a bus home.',
    '2025-09-21T23:18:00Z',
  ],
  [
    5,
    songs[2],
    'post-neon-2.webp',
    'Thank you for 1,000 plays this week.',
    '2026-04-17T16:30:00Z',
  ],
  [
    6,
    songs[3],
    'post-quiet-1.webp',
    'Paper Boats is about the summer we did not leave town.',
    '2025-07-12T18:45:00Z',
  ],
  [
    7,
    songs[3],
    'post-quiet-2.webp',
    'Rehearsal, Tuesday night.',
    '2026-01-21T04:10:00Z',
  ],
] as const

export const posts = postRows.map(([n, song, , caption, takenAt]) => ({
  id: id('40', n),
  songId: song.id,
  artistId: song.artistId,
  userId: song.artistId === artists[0].id ? DEMO_USER_ID : null,
  title: '',
  caption,
  takenAt: new Date(takenAt),
  tier: 'FREE' as const,
  origin: 'ARTIST' as const,
  status: 'READY' as const,
  ...stamp,
}))

export const postImages = postRows.map(([n, , file]) => ({
  id: id('50', 100 + n),
  path: media(file),
  aspectRatio: 0.8,
  postId: id('40', n),
  ...stamp,
}))

// One master track for each song, with 30 seconds of audio.
export const tracks = songs.map((song, n) => ({
  id: id('60', n + 1),
  title: song.title,
  filename: `${song.slug}.wav`,
  type: 'MASTER' as const,
  sortOrder: 0,
  status: 'READY' as const,
  tier: song.tier,
  price: song.tier === 'PAID' ? 6.99 : null,
  coverImageId: song.coverImageId,
  songId: song.id,
  ...stamp,
}))

export const audio = songs.map((song, n) => ({
  id: id('70', n + 1),
  path: media(`${song.slug}.m4a`),
  duration: 30,
  trackId: tracks[n].id,
  ...stamp,
}))

const lyricRows = [
  [
    songs[0],
    'VERSE',
    'Rope on the cleat and salt on my sleeve\nThe harbor is quiet, the boats never leave',
  ],
  [songs[0], 'CHORUS', 'Slow tide, slow tide\nCarry me home on the other side'],
  [
    songs[0],
    'VERSE',
    'Gulls on the wire and a light in the bay\nI said I would go, but I wanted to stay',
  ],
  [
    songs[3],
    'VERSE',
    'We folded the paper and wrote down our names\nWe set them to sail in the storm drain',
  ],
  [
    songs[3],
    'CHORUS',
    'Paper boats, paper boats\nNobody knows how far it goes',
  ],
] as const

export const lyricSections = lyricRows.map(([song, type, text], n) => ({
  id: id('80', n + 1),
  songId: song.id,
  type,
  text,
  sortOrder: n,
  ...stamp,
}))

// Seven fans bought "Lantern Hours". The sale dates count back from the day
// of the seed, so the earnings chart for the last 31 days shows them.
const daysAgo = (days: number) => {
  const date = new Date()
  date.setUTCHours(15, 0, 0, 0)
  date.setUTCDate(date.getUTCDate() - days)
  return date
}

const sales = [
  [1, 'STOREKIT', 26],
  [2, 'STRIPE', 21],
  [3, 'STOREKIT', 17],
  [4, 'STOREKIT', 12],
  [5, 'STRIPE', 8],
  [6, 'STOREKIT', 4],
  [7, 'STOREKIT', 1],
] as const

export const transactions = sales.map(([n, paymentRail, days]) => ({
  id: id('90', n),
  userId: users[n].id,
  songId: songs[1].id,
  amount: 6.99,
  status: 'SUCCESS' as const,
  paymentRail,
  // Stripe's card fee on $6.99: 2.9% plus 30 cents.
  stripeFeeCents: paymentRail === 'STRIPE' ? 50 : null,
  createdAt: daysAgo(days),
  updatedAt: daysAgo(days),
}))

export const entitlements = transactions.map((sale, n) => ({
  id: id('a0', n + 1),
  userId: sale.userId,
  songId: sale.songId,
  transactionId: sale.id,
  createdAt: sale.createdAt,
  updatedAt: sale.createdAt,
}))

export const artistFollows = [
  ...fanProfiles.slice(1).map((profile) => [artists[0], profile] as const),
  [artists[1], fanProfiles[1]],
  [artists[1], fanProfiles[4]],
  [artists[1], fanProfiles[6]],
  [artists[2], fanProfiles[2]],
  [artists[2], fanProfiles[5]],
].map(([artist, profile]) => ({
  artistId: artist.id,
  fanProfileId: profile.id,
  ...stamp,
}))
