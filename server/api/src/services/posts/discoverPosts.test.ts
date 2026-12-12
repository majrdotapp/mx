import { randomUUID } from 'node:crypto'

import { execute, parse, validate } from 'graphql'
import {
  JSONDefinition,
  JSONResolver,
  UUIDDefinition,
  UUIDResolver,
} from 'graphql-scalars'

import {
  makeDirectivesForPlugin,
  makeMergedSchema,
} from '@redwoodjs/graphql-server'

import directives from 'src/directives/**/*.{js,ts}'
import sdls from 'src/graphql/**/*.sdl.{js,ts}'
import services from 'src/services/**/*.{js,ts}'

import { db, requestDbStats } from 'src/lib/db'
import { createLoaders } from 'src/lib/loaders'
import { DecimalDefinition, DecimalResolver } from 'src/scalars/DecimalScalar'

import type { DiscoverScenario } from './discoverPosts.scenarios'
import { discoverPosts } from './posts'

// Network seams the services glob pulls in.
jest.mock('src/lib/knock', () => ({
  __esModule: true,
  default: { workflows: { trigger: jest.fn() } },
}))
jest.mock('src/lib/jobs', () => ({
  enqueueThirdPartyJob: jest.fn(async () => true),
}))

const ELIGIBLE = ['a', 'b', 'c', 'd', 'e'] as const
const EXCLUDED = [
  'pending',
  'deleted',
  'paid',
  'draftSong',
  'deletedSong',
  'undatedSong',
  'deletedArtist',
  'noSong',
] as const

// Follow endCursor until hasNextPage is false. The cap only stops a broken
// cursor from looping the test forever.
const walk = async (seed: number, first?: number) => {
  const pages = []
  let after: string | null = null
  for (let i = 0; i < 200; i++) {
    const page = await discoverPosts({ seed, after, first })
    pages.push(page)
    if (!page.pageInfo.hasNextPage) break
    after = page.pageInfo.endCursor
  }
  return pages
}

const idsOf = (pages: Awaited<ReturnType<typeof walk>>) =>
  pages.flatMap((p) => p.edges.map((e) => e.node.id))

const titlesIn = (scenario: DiscoverScenario, ids: string[]): string[] => {
  const posts = Object.values(scenario.post) as { id: string; title: string }[]
  const byId = new Map(posts.map((p) => [p.id, p.title]))
  return ids.filter((id) => byId.has(id)).map((id) => byId.get(id))
}

describe('discoverPosts eligibility', () => {
  scenario(
    'discover',
    'returns every eligible post and none of the excluded ones',
    async (scenario: DiscoverScenario) => {
      const ids = idsOf(await walk(0, 50))

      for (const key of ELIGIBLE) {
        expect(ids).toContain(scenario.post[key].id)
      }
      for (const key of EXCLUDED) {
        // One assertion per rule, so a failure names the rule that leaked.
        expect({ [key]: ids.includes(scenario.post[key].id) }).toEqual({
          [key]: false,
        })
      }
    }
  )
})

describe('discoverPosts cursor', () => {
  scenario(
    'discover',
    'pages chain from the seed, wrap past 1.0, and stop before the seed',
    async (scenario: DiscoverScenario) => {
      const pages = await walk(0.6, 2)
      const ids = idsOf(pages)

      // No post twice in one walk.
      expect(new Set(ids).size).toBe(ids.length)
      // Starts at the seed, wraps to 0, and ends just before the seed.
      expect(titlesIn(scenario, ids)).toEqual([
        'eligible 0.7',
        'eligible 0.9',
        'eligible 0.1',
        'eligible 0.3',
        'eligible 0.5',
      ])
      expect(pages.at(-1).pageInfo.hasNextPage).toBe(false)
      expect(pages.every((p) => p.edges.length <= 2)).toBe(true)
    }
  )

  scenario(
    'discover',
    'wraps in the middle of a page',
    async (scenario: DiscoverScenario) => {
      const [page] = await walk(0.6, 3)
      expect(titlesIn(scenario, idsOf([page]))).toEqual([
        'eligible 0.7',
        'eligible 0.9',
        'eligible 0.1',
      ])
      expect(page.pageInfo.hasNextPage).toBe(true)
    }
  )

  scenario(
    'discover',
    'one seed is one stable order; another seed starts elsewhere',
    async (scenario: DiscoverScenario) => {
      const once = titlesIn(scenario, idsOf(await walk(0.4, 2)))
      const again = titlesIn(scenario, idsOf(await walk(0.4, 2)))
      expect(again).toEqual(once)
      expect(once[0]).toBe('eligible 0.5')

      const other = titlesIn(scenario, idsOf(await walk(0.0, 2)))
      expect(other[0]).toBe('eligible 0.1')
    }
  )

  scenario(
    'discover',
    'defaults to 10 per page and caps at 50',
    async (scenario: DiscoverScenario) => {
      // 60 more eligible posts, so both limits have rows to cut.
      const posts = Array.from({ length: 60 }, () => ({
        id: randomUUID(),
        status: 'READY' as const,
        tier: 'FREE' as const,
        songId: scenario.song.released.id,
      }))
      await db.post.createMany({ data: posts })
      await db.image.createMany({
        data: posts.map((p) => ({ path: 'images/x.jpg', postId: p.id })),
      })

      expect((await discoverPosts({ seed: 0.5 })).edges).toHaveLength(10)
      expect(
        (await discoverPosts({ seed: 0.5, first: 1000 })).edges
      ).toHaveLength(50)
      expect((await discoverPosts({ seed: 0.5, first: 0 })).edges).toHaveLength(
        1
      )
    }
  )

  scenario(
    'discover',
    'does not repeat the cursor post when its key comes back a hair low',
    async (scenario: DiscoverScenario) => {
      // Production: about 1 in 9 cursor keys came back an ulp below the stored
      // key, and the cursor's own post opened the next page again. This is
      // that cursor: post c is stored at 0.5, and the cursor says one ulp less.
      const justBelow = 0.49999999999999994
      expect(justBelow).toBeLessThan(0.5)
      const after = Buffer.from(
        JSON.stringify({ k: justBelow, id: scenario.post.c.id, w: false })
      ).toString('base64')

      const page = await discoverPosts({ seed: 0.4, first: 2, after })
      expect(titlesIn(scenario, idsOf([page]))).toEqual([
        'eligible 0.7',
        'eligible 0.9',
      ])
    }
  )

  scenario('discover', 'rejects a seed outside [0, 1)', async () => {
    for (const seed of [-0.1, 1, 1.5, NaN]) {
      await expect(discoverPosts({ seed })).rejects.toThrow('seed must be')
    }
  })

  scenario('discover', 'rejects a cursor it did not make', async () => {
    for (const after of [
      'not-a-cursor',
      Buffer.from('{}').toString('base64'),
    ]) {
      await expect(discoverPosts({ seed: 0.5, after })).rejects.toThrow(
        'Invalid cursor'
      )
    }
  })
})

// The query the iOS Discover feed sends. Executed against
// the merged schema the GraphQL handler builds (same sdls, services and
// scalars as src/functions/graphql.ts), so a renamed field or a lost resolver
// fails here before it fails on a phone. The handler itself cannot run under
// jest: Redwood's test setup stubs its request context store.
const DISCOVER_QUERY = /* GraphQL */ `
  query DiscoverPosts($seed: Float!, $after: String, $first: Int) {
    discoverPosts(seed: $seed, after: $after, first: $first) {
      edges {
        cursor
        node {
          id
          images {
            path
            aspectRatio
          }
          videos {
            path
            aspectRatio
            duration
            poster {
              path
            }
          }
          song {
            title
            slug
          }
          artist {
            name
            slug
            coverImage {
              path
              aspectRatio
            }
          }
        }
      }
      pageInfo {
        hasNextPage
        endCursor
      }
    }
  }
`

const schema = makeMergedSchema({
  sdls,
  services,
  subscriptions: [],
  directives: makeDirectivesForPlugin(directives),
  schemaOptions: {
    typeDefs: [JSONDefinition, UUIDDefinition, DecimalDefinition],
    resolvers: {
      JSON: JSONResolver,
      UUID: UUIDResolver,
      Decimal: DecimalResolver,
    },
  },
})

// One request: fresh loaders (as the handler's context function makes) and
// the per-request query counter the handler wraps around execution.
const run = async (query: string, variables: Record<string, unknown>) => {
  const document = parse(query)
  const problems = validate(schema, document)
  if (problems.length) return { errors: problems, queries: 0 }

  context.loaders = createLoaders()
  const stats = { queries: 0 }
  const result = await requestDbStats.run(stats, () =>
    execute({
      schema,
      document,
      variableValues: variables,
      contextValue: context,
    })
  )
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return {
    data: result.data as any,
    errors: result.errors,
    queries: stats.queries,
  }
}

describe('discoverPosts GraphQL contract', () => {
  it('is public, like the other fan-facing reads', () => {
    const field = schema.getQueryType().getFields().discoverPosts
    expect(field.astNode.directives.map((d) => d.name.value)).toEqual([
      'skipAuth',
    ])
  })

  scenario(
    'discover',
    'answers the iOS query anonymously, with song and artist on every card',
    async (scenario: DiscoverScenario) => {
      const { data, errors, queries } = await run(DISCOVER_QUERY, {
        seed: 0.6,
        first: 5,
      })

      expect(errors).toBeUndefined()
      const { edges, pageInfo } = data.discoverPosts
      const ours = edges.filter((e) =>
        ELIGIBLE.some((k) => scenario.post[k].id === e.node.id)
      )
      expect(ours.length).toBeGreaterThan(0)
      for (const { cursor, node } of ours) {
        expect(typeof cursor).toBe('string')
        expect(node.images).toEqual([
          { path: expect.any(String), aspectRatio: 1 },
        ])
        expect(node.videos).toEqual([])
        expect(node.song).toEqual({
          title: 'Released Song',
          slug: 'discover-released-song',
        })
        expect(node.artist).toEqual({
          name: 'Discover Artist',
          slug: 'discover-live-artist',
          coverImage: null,
        })
      }
      expect(pageInfo).toEqual({
        hasNextPage: expect.any(Boolean),
        endCursor: edges.at(-1).cursor,
      })

      // No N+1: song, artist and cover are batched, so a page costs a fixed
      // handful of queries (two laps, songs, artists, covers, media), not a
      // few per post. Four today; a per-post song or artist lookup makes 8+.
      expect(queries).toBeLessThanOrEqual(6)
    }
  )

  scenario(
    'discover',
    'counts eligible posts only when totalCount is asked for',
    async () => {
      const { data, errors } = await run(
        `query ($seed: Float!) { discoverPosts(seed: $seed) { totalCount } }`,
        { seed: 0.5 }
      )
      expect(errors).toBeUndefined()
      expect(data.discoverPosts.totalCount).toBe(ELIGIBLE.length)
    }
  )
})
