// The mapping these pin is small, and that is the point of centralising it: the rule "not FREE
// means protected" should exist once, so a future tier cannot be stored on the wrong side of the
// access boundary while every individual check still looks right.

import {
  keyOf,
  pathFor,
  prefixFor,
  visibilityFor,
  visibilityOf,
} from './mediaVisibility'

describe('visibilityFor', () => {
  it.each(['PAID', 'PROMOTIONAL'] as const)(
    'makes %s media protected',
    (tier) => {
      // PROMOTIONAL counts as paid, matching requiresEntitlement and the read lanes in
      // docs/paywall-and-entitlements.md §3.
      expect(visibilityFor({ tier, key: 'abc/master.mp3' })).toEqual(
        'PROTECTED'
      )
    }
  )

  it('leaves FREE media public', () => {
    expect(visibilityFor({ tier: 'FREE', key: 'abc/photo.jpg' })).toEqual(
      'PUBLIC'
    )
  })

  it('leaves media with no owning post or track public', () => {
    // Cover art on a song, artist or track. Storefront, not product.
    expect(visibilityFor({ tier: null, key: 'cover.jpg' })).toEqual('PUBLIC')
  })

  it('keeps HLS public even when it is paid', () => {
    // A signature on the playlist does not reach the segment requests the player makes next, so a
    // protected video would 403 halfway through and simply not play. Deliberate hole: HLS needs signed cookies.
    expect(visibilityFor({ tier: 'PAID', key: 'abc/playlist.m3u8' })).toEqual(
      'PUBLIC'
    )
  })
})

describe('visibilityOf', () => {
  it('reads the namespace off the stored path', () => {
    expect(visibilityOf('protected/abc/master.mp3')).toEqual('PROTECTED')
    expect(visibilityOf('public/abc/photo.jpg')).toEqual('PUBLIC')
  })

  it('treats an unprefixed legacy path as public', () => {
    // Everything written before the namespace migration sits at a bare key served by the open
    // behavior. Reading those as PUBLIC is what lets the signing code ship ahead of the migration
    // as a genuine no-op.
    expect(visibilityOf('abc/photo.jpg')).toEqual('PUBLIC')
  })
})

describe('keyOf and pathFor', () => {
  it('keeps the key stable across a move', () => {
    const key = keyOf('public/abc/master.mp3')

    expect(key).toEqual('abc/master.mp3')
    expect(pathFor(key, 'PROTECTED')).toEqual('protected/abc/master.mp3')
  })

  it('re-placing an already-placed path does not stack prefixes', () => {
    // The mover reads a current path and writes the other namespace; without stripping first,
    // one FREE -> PAID -> FREE round trip would produce public/protected/<key> and 404.
    expect(pathFor('protected/abc/master.mp3', 'PUBLIC')).toEqual(
      'public/abc/master.mp3'
    )
  })

  it('places a legacy bare key', () => {
    expect(pathFor('abc/photo.jpg', 'PUBLIC')).toEqual('public/abc/photo.jpg')
  })

  it('names the prefixes', () => {
    expect(prefixFor('PROTECTED')).toEqual('protected/')
    expect(prefixFor('PUBLIC')).toEqual('public/')
  })
})
