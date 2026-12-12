import { db } from 'src/lib/db'

import { image, images, createImage } from './images'
import type { StandardScenario } from './images.scenarios'

// Images are removed by soft delete, so the whole job of these reads is to hide a
// removed image while leaving the row in place for the encode/reconcile paths that
// still reference it.

describe('images', () => {
  scenario(
    'returns the live images on a post and hides removed ones',
    async (scenario: StandardScenario) => {
      const result = await images({ postId: scenario.post.one.id })

      expect(result.map((i) => i.id)).toEqual([scenario.image.live.id])
    }
  )

  scenario(
    'returns an empty list for a post with no images',
    async (scenario: StandardScenario) => {
      const result = await images({ postId: scenario.post.empty.id })

      expect(result).toEqual([])
    }
  )

  scenario('returns null when no post is named', async () => {
    // The guard matters: without it the query would fall through to every image
    // in the table rather than the ones on a post.
    expect(await images({ postId: undefined })).toBeNull()
  })
})

describe('image', () => {
  scenario('returns a live image', async (scenario: StandardScenario) => {
    const result = await image({ id: scenario.image.live.id })

    expect(result?.path).toEqual('live.jpg')
  })

  scenario(
    'hides a removed image even when its id is known',
    async (scenario: StandardScenario) => {
      const result = await image({ id: scenario.image.removed.id })

      expect(result).toBeNull()
    }
  )

  scenario('returns null when no id is given', async () => {
    expect(await image({ id: undefined })).toBeNull()
  })

  scenario('returns null for an unknown id', async () => {
    expect(
      await image({ id: '00000000-0000-0000-0000-000000000000' })
    ).toBeNull()
  })
})

describe('createImage', () => {
  scenario('creates an image on the shared client', async () => {
    const result = await createImage({ path: 'new.jpg', aspectRatio: 1.75 })

    expect(result.path).toEqual('new.jpg')
    expect(result.aspectRatio).toEqual(1.75)
    expect(
      await db.image.findUnique({ where: { id: result.id } })
    ).not.toBeNull()
  })

  scenario(
    'attaches the image to a post when one is given',
    async (scenario: StandardScenario) => {
      const result = await createImage({
        path: 'attached.jpg',
        aspectRatio: 1,
        post: { connect: { id: scenario.post.empty.id } },
      })

      expect(result.postId).toEqual(scenario.post.empty.id)
      expect(await images({ postId: scenario.post.empty.id })).toHaveLength(1)
    }
  )

  scenario('writes through a caller-supplied transaction', async () => {
    // The reconcile path applies its manifest inside the same transaction as its
    // terminal compare-and-set, so the write has to land on the caller's client.
    // If the transaction rolls back, the image must not survive.
    let createdId: string

    await expect(
      db.$transaction(async (tx) => {
        const created = await createImage(
          { path: 'rolled-back.jpg', aspectRatio: 1 },
          tx
        )
        createdId = created.id
        throw new Error('roll back')
      })
    ).rejects.toThrow('roll back')

    expect(await db.image.findUnique({ where: { id: createdId } })).toBeNull()
  })
})
