// Two things carry real risk here and both are asserted directly rather than inferred.
//
// 1. The bodies. Resend contacts are one pool per account, shared by every sender on it, so a
//    stray `unsubscribed` key would silence other senders' mail to that person, and a stray
//    property key would be dropped silently while still reporting success. So these tests read
//    the EXACT request bodies, not just "was it called".
// 2. Throw vs return. That is the only signal BullMQ reads to decide whether to retry, so a
//    misfiled status either burns the retry budget on a permanent failure or drops a recoverable
//    one on the floor.

const mockPost = jest.fn()
const mockPatch = jest.fn()
const mockWarn = jest.fn()
const mockError = jest.fn()
const mockInfo = jest.fn()
const mockCapture = jest.fn()

jest.mock('src/lib/axios', () => ({
  axios: {
    post: (...args: unknown[]) => mockPost(...args),
    patch: (...args: unknown[]) => mockPatch(...args),
  },
}))
jest.mock('src/lib/logger', () => ({
  logger: {
    warn: (...args: unknown[]) => mockWarn(...args),
    error: (...args: unknown[]) => mockError(...args),
    info: (...args: unknown[]) => mockInfo(...args),
  },
}))
jest.mock('src/lib/sentry', () => ({
  captureException: (...args: unknown[]) => mockCapture(...args),
}))

import { syncArtistContactToResend } from './resendContact'

const ok = (status = 201) => ({ status, data: { id: 'c_1' } })

describe('resendContact.syncArtistContactToResend', () => {
  const original = process.env.RESEND_API_KEY

  beforeEach(() => {
    jest.clearAllMocks()
    process.env.RESEND_API_KEY = 're_test'
  })

  afterAll(() => {
    if (original === undefined) delete process.env.RESEND_API_KEY
    else process.env.RESEND_API_KEY = original
  })

  // The key's absence is the activation gate, so an unconfigured deploy must be a quiet no-op
  // rather than a failing job — but a LOUD log, because a silently-not-syncing deploy is exactly
  // how the old ActiveCampaign integration rotted unnoticed.
  it('skips without an API key, and never dispatches', async () => {
    delete process.env.RESEND_API_KEY

    await expect(syncArtistContactToResend('a@b.co')).resolves.toEqual('skipped')

    expect(mockPost).not.toHaveBeenCalled()
    expect(mockWarn).toHaveBeenCalled()
  })

  it('creates the contact with exactly hasMX, and no unsubscribed key', async () => {
    mockPost.mockResolvedValue(ok())

    await expect(
      syncArtistContactToResend('  A@B.CO  ', {
        first_name: 'Ada',
        last_name: null,
      })
    ).resolves.toEqual('created')

    const [url, body] = mockPost.mock.calls[0]
    expect(url).toEqual('https://api.resend.com/contacts')
    // Whole-object equality on purpose: a subset assertion would pass while an extra
    // `unsubscribed` or a misspelled property key rode along.
    expect(body).toEqual({
      email: 'a@b.co', // trimmed and lowercased
      first_name: 'Ada', // last_name was null, so it is absent rather than empty
      properties: { hasMX: 'true' },
    })
    expect(mockPatch).not.toHaveBeenCalled()
  })

  // The common case for someone who is already a contact through another sender.
  it.each([409, 422])(
    'falls through to PATCH on %i and updates only the property',
    async (status) => {
      mockPost.mockResolvedValue({ status, data: {} })
      mockPatch.mockResolvedValue({ status: 200, data: {} })

      await expect(
        syncArtistContactToResend('a@b.co', { first_name: 'Ada' })
      ).resolves.toEqual('updated')

      const [url, body] = mockPatch.mock.calls[0]
      expect(url).toEqual('https://api.resend.com/contacts/a%40b.co')
      // No names on the update path: this contact may belong to a person who registered through
      // another product, and MX must not overwrite the name they gave there.
      expect(body).toEqual({ properties: { hasMX: 'true' } })
    }
  )

  // 422 is Resend's generic validation status, so the fall-through above must not treat it as
  // proof the contact exists. The PATCH's own result decides — otherwise a real validation
  // failure reports success and nobody ever finds out.
  it('reports a genuine 422 as a failure rather than an existing contact', async () => {
    mockPost.mockResolvedValue({ status: 422, data: { message: 'bad payload' } })
    mockPatch.mockResolvedValue({ status: 422, data: { message: 'bad payload' } })

    await expect(syncArtistContactToResend('a@b.co')).resolves.toEqual('skipped')
    expect(mockCapture).toHaveBeenCalled()
  })

  // Throw = BullMQ retries. 429 matters most: the Resend rate limit is per ACCOUNT, so every
  // other sender's traffic spends the same budget this call draws on.
  it.each([429, 500, 503, 408])('throws on %i so the queue retries', async (status) => {
    mockPost.mockResolvedValue({ status, data: {} })

    await expect(syncArtistContactToResend('a@b.co')).rejects.toThrow()
    // Weather, not a defect — the queue reports it once its attempts run out.
    expect(mockCapture).not.toHaveBeenCalled()
  })

  // The mirror of the above: a bad key or malformed request will be exactly as bad next time, so
  // retrying it would spend the job's whole budget on every single signup.
  it.each([400, 401, 403, 404])('returns skipped on %i without retrying', async (status) => {
    mockPost.mockResolvedValue({ status, data: {} })

    await expect(syncArtistContactToResend('a@b.co')).resolves.toEqual('skipped')
    expect(mockCapture).toHaveBeenCalled()
  })

  // A network fault or timeout is a rejected promise from axios rather than a status, and it has
  // to stay a throw so the queue picks it up.
  it('lets a transport error propagate to the queue', async () => {
    mockPost.mockRejectedValue(new Error('socket hang up'))

    await expect(syncArtistContactToResend('a@b.co')).rejects.toThrow('socket hang up')
  })

  // The regression this exists to prevent. A real AxiosError hangs the whole request config off
  // itself, Authorization header included, and pino's `err` serializer copies every enumerable
  // own property — so an unwrapped throw writes a FULL-ACCESS Resend key to stdout and to
  // PostHog Logs from the worker's `logger.error({ err })`. Probed against the real logger, one
  // failed POST put the bearer in three places, one of them a raw header blob.
  //
  // src/lib/logger.ts redacts those paths at the sink. This asserts the second lock: the key is
  // not on the error at all, so a future logger change cannot re-open it.
  it('strips the API key off a thrown transport error', async () => {
    const axiosLike = Object.assign(new Error('connect ECONNREFUSED'), {
      isAxiosError: true,
      code: 'ECONNREFUSED',
      config: { headers: { authorization: 'Bearer re_test' } },
      request: { _header: 'POST /contacts\r\nAuthorization: Bearer re_test\r\n' },
    })
    mockPost.mockRejectedValue(axiosLike)

    const thrown = await syncArtistContactToResend('a@b.co').catch((e) => e)

    // Everything an operator or the queue needs survives...
    expect(thrown.message).toContain('ECONNREFUSED')
    expect(thrown.message).toContain('create')
    // ...and nothing that reaches a log sink carries the credential. Serialize the whole error
    // the way pino would, rather than checking known property names: the point is that no path
    // holds it, including ones this test does not know to look for.
    const serialized = JSON.stringify({
      message: thrown.message,
      stack: thrown.stack,
      ...thrown,
    })
    expect(serialized).not.toContain('re_test')
  })

  it('refuses a malformed address instead of creating a junk contact', async () => {
    await expect(syncArtistContactToResend('not-an-email')).resolves.toEqual('skipped')
    expect(mockPost).not.toHaveBeenCalled()
  })
})
