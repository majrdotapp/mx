import { generateKeyPair, SignJWT } from 'jose'

import { identityIssuer, verifyIdentityJwt } from './identity'

// The accept/reject matrix for shared-identity tokens, signed with
// a locally generated ES256 pair and verified through the injectable key seam
// — no network, no JWKS fetch.

type KeyPair = Awaited<ReturnType<typeof generateKeyPair>>

let keys: KeyPair
let strangerKeys: KeyPair

beforeAll(async () => {
  keys = await generateKeyPair('ES256')
  strangerKeys = await generateKeyPair('ES256')
})

const SUB = '11111111-1111-4111-8111-111111111111'

const mint = async (
  overrides: {
    issuer?: string
    audience?: string
    sub?: string | null
    expired?: boolean
    signWith?: KeyPair
  } = {}
) => {
  const jwt = new SignJWT({
    phone: '14155550101',
    phone_verified: true,
    is_anonymous: false,
  })
    .setProtectedHeader({ alg: 'ES256' })
    .setIssuer(overrides.issuer ?? identityIssuer())
    .setAudience(overrides.audience ?? 'authenticated')
    .setIssuedAt()
    .setExpirationTime(overrides.expired ? '-1h' : '1h')
  if (overrides.sub !== null) {
    jwt.setSubject(overrides.sub ?? SUB)
  }
  return jwt.sign((overrides.signWith ?? keys).privateKey)
}

const verify = async (token: string) =>
  verifyIdentityJwt(token, keys.publicKey as never)

describe('verifyIdentityJwt', () => {
  it('accepts a valid identity token and returns its claims', async () => {
    const payload = await verify(await mint())
    expect(payload?.sub).toBe(SUB)
    expect(payload?.phone).toBe('14155550101')
    expect(payload?.phone_verified).toBe(true)
  })

  it('rejects a wrong issuer', async () => {
    const token = await mint({ issuer: 'https://evil.example/auth/v1' })
    expect(await verify(token)).toBeNull()
  })

  it('rejects a wrong audience', async () => {
    expect(await verify(await mint({ audience: 'anon' }))).toBeNull()
  })

  it('rejects a token signed by a different key', async () => {
    expect(await verify(await mint({ signWith: strangerKeys }))).toBeNull()
  })

  it('rejects a non-ES256 token', async () => {
    const hs256 = await new SignJWT({ phone_verified: true })
      .setProtectedHeader({ alg: 'HS256' })
      .setIssuer(identityIssuer())
      .setAudience('authenticated')
      .setSubject(SUB)
      .setIssuedAt()
      .setExpirationTime('1h')
      .sign(new TextEncoder().encode('shared-secret-32-bytes-minimum!!'))
    expect(await verify(hs256)).toBeNull()
  })

  it('rejects an expired token', async () => {
    expect(await verify(await mint({ expired: true }))).toBeNull()
  })

  it('rejects a missing sub', async () => {
    expect(await verify(await mint({ sub: null }))).toBeNull()
  })

  it('rejects an empty sub', async () => {
    expect(await verify(await mint({ sub: '' }))).toBeNull()
  })

  it('rejects garbage tokens', async () => {
    expect(await verify('not-a-jwt')).toBeNull()
    expect(await verify('')).toBeNull()
  })
})
