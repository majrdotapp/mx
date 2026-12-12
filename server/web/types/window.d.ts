export {}

declare global {
  interface Window {
    Stripe: typeof Stripe
  }
}
