import { supportedClients } from './supportedClients'

// The empty list is the whole contract. Pre-identity iOS builds read
// "my version is absent from this list" as update-required, so returning [] is
// what routes them to their update screen instead of a dead login. Anything
// non-empty would silently let a retired build through; anything that throws
// would make their version check fail open, which is the same dead login.
describe('supportedClients tombstone', () => {
  it('returns an empty list', async () => {
    expect(await supportedClients()).toEqual([])
  })

  it('is empty for every endpoint, including ios', async () => {
    // Pre-identity builds call supportedClients(endpoint: "ios"). The resolver
    // takes no arguments on purpose — there is no table left to filter.
    expect(await supportedClients()).toHaveLength(0)
  })

  it('never throws — a throw would fail the client version check open', async () => {
    await expect(supportedClients()).resolves.toBeDefined()
  })
})
