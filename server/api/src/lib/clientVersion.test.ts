import { compareClientVersions, parseClientVersion } from './clientVersion'

describe('parseClientVersion', () => {
  it('parses dotted numeric versions', () => {
    expect(parseClientVersion('1')).toEqual([1])
    expect(parseClientVersion('1.4')).toEqual([1, 4])
    expect(parseClientVersion('1.4.2')).toEqual([1, 4, 2])
    expect(parseClientVersion('1.4.2.10')).toEqual([1, 4, 2, 10])
  })

  it('rejects malformed versions', () => {
    expect(parseClientVersion('')).toBeNull()
    expect(parseClientVersion('banana')).toBeNull()
    expect(parseClientVersion('1.4.2-beta')).toBeNull()
    expect(parseClientVersion('v1.4.2')).toBeNull()
    expect(parseClientVersion('1..2')).toBeNull()
    expect(parseClientVersion('1.4.')).toBeNull()
    expect(parseClientVersion('1.4.2.1.7')).toBeNull()
    expect(parseClientVersion(' 1.4.2')).toBeNull()
    expect(parseClientVersion('9007199254740993')).toBeNull()
  })

  it('compares numerically, not lexically', () => {
    expect(compareClientVersions([1, 10], [1, 9])).toBe(1)
    expect(compareClientVersions([1, 4], [1, 4, 0])).toBe(0)
    expect(compareClientVersions([1, 4], [1, 4, 1])).toBe(-1)
    expect(compareClientVersions([2], [1, 9, 9])).toBe(1)
  })
})
