import { clampTake, MAX_UNPAGINATED_TAKE } from './db'

describe('clampTake', () => {
  it('caps an omitted limit at the ceiling instead of "everything"', () => {
    expect(clampTake(undefined)).toBe(MAX_UNPAGINATED_TAKE)
    expect(clampTake(null)).toBe(MAX_UNPAGINATED_TAKE)
  })

  it('passes in-range limits through unchanged', () => {
    expect(clampTake(1)).toBe(1)
    expect(clampTake(MAX_UNPAGINATED_TAKE)).toBe(MAX_UNPAGINATED_TAKE)
  })

  it('caps oversized limits', () => {
    expect(clampTake(10_000)).toBe(MAX_UNPAGINATED_TAKE)
  })

  it('floors negative limits to zero (negative Prisma take means take-from-the-end)', () => {
    expect(clampTake(-5)).toBe(0)
  })
})
