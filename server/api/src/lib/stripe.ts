import Stripe from 'stripe'

// A single, lazily-constructed Stripe client.
//
// Services used to instantiate `new Stripe(process.env.STRIPE_SECRET_KEY)` inline,
// which (a) constructs a client with an `undefined` key when the env var is
// missing and (b) is awkward to mock in tests. Routing through this helper keeps
// construction lazy (so importing a service in a test never spins up a real
// client), fails loudly when the key is absent, and gives tests a single module
// to `jest.mock`.
let client: Stripe | null = null

export const getStripe = (): Stripe => {
  if (!client) {
    const apiKey = process.env.STRIPE_SECRET_KEY
    if (!apiKey) {
      throw new Error('STRIPE_SECRET_KEY is not configured')
    }
    client = new Stripe(apiKey)
  }
  return client
}
