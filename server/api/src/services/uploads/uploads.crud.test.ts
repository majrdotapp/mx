import type { Upload } from '@prisma/client'

import type { CurrentUser } from '@redwoodjs/auth'

import { db } from 'src/lib/db'

import {
  upload,
  uploads,
  createUploads,
  deleteUpload,
  MAX_UPLOADS_PER_REQUEST,
} from './uploads'
import type { StandardScenario } from './uploads.crud.scenarios'

// Scenario-backed CRUD coverage, deliberately kept in its own file: the sibling
// uploads.test.ts mocks `src/lib/db` module-wide to unit-test the status
// transitions, and a jest.mock is hoisted across the whole file. These cases need
// the real client to seed and read rows, so the two cannot share a file.

// These resolvers read only `id` and `roles` off context.currentUser. Building a
// full CurrentUser (a User row plus memberOf and the entitlement Sets) would add
// noise without adding coverage, so the fixtures are narrowed on purpose.
const asCurrentUser = (user: { id: string; roles?: string }) =>
  user as unknown as CurrentUser

// createUploads is typed as a GraphQL resolver, so its declared return is the SDL
// Upload wrapper. The rows it resolves to are Prisma records — assert against those.
const asRows = (result: unknown) => result as Upload[]

describe('uploads queries', () => {
  scenario(
    'returns a single upload by id',
    async (scenario: StandardScenario) => {
      const result = await upload({ id: scenario.upload.onPost.id })

      expect(result?.id).toEqual(scenario.upload.onPost.id)
      expect(result?.filename).toEqual('post-image')
    }
  )

  scenario('returns null for an unknown id', async () => {
    const result = await upload({
      id: '00000000-0000-0000-0000-000000000000',
    })

    expect(result).toBeNull()
  })

  scenario(
    'filters to the uploads attached to one post',
    async (scenario: StandardScenario) => {
      const result = await uploads({
        postId: scenario.post.one.id,
        trackId: undefined,
      })

      expect(result.map((u) => u.id)).toEqual([scenario.upload.onPost.id])
    }
  )

  scenario(
    'filters to the uploads attached to one track',
    async (scenario: StandardScenario) => {
      const result = await uploads({
        postId: undefined,
        trackId: scenario.track.one.id,
      })

      expect(result.map((u) => u.id)).toEqual([scenario.upload.onTrack.id])
    }
  )
})

describe('createUploads', () => {
  scenario(
    'creates every upload in the batch and attributes them to the caller',
    async (scenario: StandardScenario) => {
      // The mutation is plural and takes an array — one filedrop can carry
      // several files, and they are created together.
      mockCurrentUser(asCurrentUser({ id: scenario.user.owner.id }))

      const created = asRows(
        await createUploads({
          input: [
            {
              filename: 'first',
              fileExtension: 'jpg',
              contentType: 'image/jpeg',
              sourcePath: 'incoming/first.jpg',
            },
            {
              filename: 'second',
              fileExtension: 'mp4',
              contentType: 'video/mp4',
              sourcePath: 'incoming/second.mp4',
            },
          ],
        })
      )

      expect(created).toHaveLength(2)
      expect(created.map((u) => u.filename)).toEqual(['first', 'second'])
      expect(created.every((u) => u.userId === scenario.user.owner.id)).toBe(
        true
      )
    }
  )

  scenario('starts every new upload PENDING and not yet enqueued', async () => {
    // The status machine in uploads.test.ts assumes PENDING with a null
    // enqueuedAt is the entry state; this pins that the writer produces it.
    mockCurrentUser(null)

    const [created] = asRows(
      await createUploads({
        input: [
          {
            filename: 'fresh',
            fileExtension: 'wav',
            contentType: 'audio/wav',
            sourcePath: 'incoming/fresh.wav',
          },
        ],
      })
    )

    expect(created.status).toEqual('PENDING')
    expect(created.enqueuedAt).toBeNull()
  })

  scenario(
    'leaves the upload unattributed when there is no caller',
    async () => {
      mockCurrentUser(null)

      const [created] = asRows(
        await createUploads({
          input: [
            {
              filename: 'anonymous',
              fileExtension: 'png',
              contentType: 'image/png',
              sourcePath: 'incoming/anonymous.png',
            },
          ],
        })
      )

      expect(created.userId).toBeNull()
    }
  )

  scenario(
    'rejects a batch larger than the per-request cap',
    async (scenario: StandardScenario) => {
      mockCurrentUser(asCurrentUser({ id: scenario.user.owner.id }))

      const oversized = Array.from(
        { length: MAX_UPLOADS_PER_REQUEST + 1 },
        (_, i) => ({
          filename: `file-${i}`,
          fileExtension: 'jpg',
          contentType: 'image/jpeg',
          sourcePath: `incoming/file-${i}.jpg`,
        })
      )

      await expect(createUploads({ input: oversized })).rejects.toThrow(
        `Cannot create more than ${MAX_UPLOADS_PER_REQUEST} uploads per request`
      )

      // The over-limit request must not create any rows.
      expect(
        await db.upload.count({ where: { filename: { startsWith: 'file-' } } })
      ).toEqual(0)
    }
  )

  scenario(
    'enforces the cap cumulatively across invocations in one request',
    async (scenario: StandardScenario) => {
      // With armor maxAliases disabled, one GraphQL operation can alias
      // createUploads several times; every alias resolves against the same
      // per-request context, so the budget must be shared, not per-call.
      mockCurrentUser(asCurrentUser({ id: scenario.user.owner.id }))

      const batch = (count: number, prefix: string) =>
        Array.from({ length: count }, (_, i) => ({
          filename: `${prefix}-${i}`,
          fileExtension: 'jpg',
          contentType: 'image/jpeg',
          sourcePath: `incoming/${prefix}-${i}.jpg`,
        }))

      // First invocation spends 15 of the 20-upload budget.
      const first = asRows(await createUploads({ input: batch(15, 'alias-a') }))
      expect(first).toHaveLength(15)

      // A second invocation in the same request may not exceed the remainder.
      await expect(
        createUploads({ input: batch(6, 'alias-b') })
      ).rejects.toThrow(
        `Cannot create more than ${MAX_UPLOADS_PER_REQUEST} uploads per request`
      )

      expect(
        await db.upload.count({
          where: { filename: { startsWith: 'alias-b' } },
        })
      ).toEqual(0)

      // Spending exactly the remainder is still allowed.
      const second = asRows(await createUploads({ input: batch(5, 'alias-c') }))
      expect(second).toHaveLength(5)
    }
  )

  scenario(
    'a rejected batch spends none of the request budget',
    async (scenario: StandardScenario) => {
      // The counter used to be advanced before the type check ran, so a batch
      // that threw and created nothing still drew down the quota — and the next
      // alias in the same request was refused for uploads that were never made.
      mockCurrentUser(asCurrentUser({ id: scenario.user.owner.id }))

      const batch = (count: number, prefix: string, extension = 'jpg') =>
        Array.from({ length: count }, (_, i) => ({
          filename: `${prefix}-${i}`,
          fileExtension: extension,
          contentType: 'image/jpeg',
          sourcePath: `incoming/${prefix}-${i}.jpg`,
        }))

      // 18 of the 20-upload budget, refused on the type of every element.
      await expect(
        createUploads({ input: batch(18, 'rejected', 'zip') })
      ).rejects.toThrow('Unsupported file type')
      expect(
        await db.upload.count({
          where: { filename: { startsWith: 'rejected' } },
        })
      ).toEqual(0)

      // Nothing was created, so nothing was spent: a full batch still fits.
      const after = asRows(await createUploads({ input: batch(20, 'after') }))
      expect(after).toHaveLength(20)
    }
  )

  scenario(
    'stores the extension it validated, not the one it was sent',
    async (scenario: StandardScenario) => {
      // The allowlist ran against a normalized copy while the raw string was
      // persisted, and Upload.uploadUrl builds the S3 key as
      // `${id}.${fileExtension}` — so ".jpg" signed a key with a double dot and
      // "JPG" signed an upper-cased one for filedrop to match.
      mockCurrentUser(asCurrentUser({ id: scenario.user.owner.id }))

      const rows = asRows(
        await createUploads({
          input: [
            {
              filename: 'dotted',
              fileExtension: '.jpg',
              contentType: 'image/jpeg',
              sourcePath: 'incoming/dotted.jpg',
            },
            {
              filename: 'shouted',
              fileExtension: 'JPG',
              contentType: 'image/jpeg',
              sourcePath: 'incoming/shouted.jpg',
            },
          ],
        })
      )

      expect(rows.map((r) => r.fileExtension)).toEqual(['jpg', 'jpg'])
    }
  )

  // Every upload hands out a presigned S3 PUT and, once the object lands, an
  // encoding job. Without a type check that is free file hosting billed to us.
  scenario(
    'refuses a file type the pipeline cannot encode',
    async (scenario: StandardScenario) => {
      mockCurrentUser(asCurrentUser({ id: scenario.user.owner.id }))

      await expect(
        createUploads({
          input: [
            {
              filename: 'payload',
              fileExtension: 'zip',
              contentType: 'application/zip',
              sourcePath: 'incoming/payload.zip',
            },
          ],
        })
      ).rejects.toThrow('Unsupported file type')

      expect(await db.upload.count({ where: { filename: 'payload' } })).toEqual(
        0
      )
    }
  )

  scenario(
    'refuses a media extension carrying a non-media content type',
    async (scenario: StandardScenario) => {
      mockCurrentUser(asCurrentUser({ id: scenario.user.owner.id }))

      await expect(
        createUploads({
          input: [
            {
              filename: 'disguised',
              fileExtension: 'jpg',
              contentType: 'application/x-msdownload',
              sourcePath: 'incoming/disguised.jpg',
            },
          ],
        })
      ).rejects.toThrow('Unsupported content type')
    }
  )

  scenario(
    'rejects the whole batch when one element is not media',
    async (scenario: StandardScenario) => {
      mockCurrentUser(asCurrentUser({ id: scenario.user.owner.id }))

      await expect(
        createUploads({
          input: [
            {
              filename: 'good',
              fileExtension: 'jpg',
              contentType: 'image/jpeg',
              sourcePath: 'incoming/good.jpg',
            },
            {
              filename: 'bad',
              fileExtension: 'exe',
              contentType: 'application/octet-stream',
              sourcePath: 'incoming/bad.exe',
            },
          ],
        })
      ).rejects.toThrow('Unsupported file type')

      // Validated up front, so the good element leaves no half-batch behind.
      expect(await db.upload.count({ where: { filename: 'good' } })).toEqual(0)
    }
  )

  scenario(
    'accepts the octet-stream fallback iOS sends for formats UTType does not know',
    async (scenario: StandardScenario) => {
      mockCurrentUser(asCurrentUser({ id: scenario.user.owner.id }))

      const [created] = asRows(
        await createUploads({
          input: [
            {
              filename: 'unknown-but-real',
              fileExtension: 'caf',
              contentType: 'application/octet-stream',
              sourcePath: 'incoming/unknown-but-real.caf',
            },
          ],
        })
      )

      expect(created.filename).toEqual('unknown-but-real')
    }
  )
})

describe('deleteUpload authorization', () => {
  scenario(
    'lets the owner delete their own upload',
    async (scenario: StandardScenario) => {
      mockCurrentUser(asCurrentUser({ id: scenario.user.owner.id }))

      const result = await deleteUpload({ id: scenario.upload.owned.id })

      expect(result).toBe(true)
      expect(
        await db.upload.findUnique({ where: { id: scenario.upload.owned.id } })
      ).toBeNull()
    }
  )

  scenario(
    'lets an ADMIN delete an upload they do not own',
    async (scenario: StandardScenario) => {
      mockCurrentUser(
        asCurrentUser({ id: scenario.user.stranger.id, roles: 'ADMIN' })
      )

      const result = await deleteUpload({ id: scenario.upload.owned.id })

      expect(result).toBe(true)
    }
  )

  scenario(
    'refuses a member who is neither the owner nor an ADMIN',
    async (scenario: StandardScenario) => {
      mockCurrentUser(asCurrentUser({ id: scenario.user.stranger.id }))

      await expect(
        deleteUpload({ id: scenario.upload.owned.id })
      ).rejects.toThrow("You can't do that")

      // The row survives the refused delete.
      expect(
        await db.upload.findUnique({ where: { id: scenario.upload.owned.id } })
      ).not.toBeNull()
    }
  )

  scenario(
    'refuses an anonymous caller',
    async (scenario: StandardScenario) => {
      mockCurrentUser(null)

      await expect(
        deleteUpload({ id: scenario.upload.owned.id })
      ).rejects.toThrow("You can't do that")
    }
  )
})
