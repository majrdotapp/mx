// Product metadata seam.
//
// `internalProductId` is permanent: it is the identity-platform product key
// (`product_access`) and the analytics continuity id. It never changes,
// including at the brand milestone. Display values change only here: the
// product is `MX` (pronounced "mix") — canonically all-uppercase, in prose
// and in UI; the full legal name is `majr MX` and is used only where legally
// required. MAJR stays the company and shared-platform brand.
//
// Lowercase `mx` is never the brand, and it must stay lowercase wherever an
// identifier is lowercase by convention: file paths, reverse-DNS ids
// (`app.majr.mx`), Fly-derived log service labels (`mx-api-prod`,
// `mx-worker-prod`), storage keys (`mx.chunkReloadAt`), and dashboard slugs
// (the PostHog project). Recasing any of them splits log history or strands
// persisted state.
// Keep in sync with api/src/lib/product.ts.
export const PRODUCT = {
  internalProductId: 'majr',
  displayName: 'MX',
  accountName: 'MAJR Account',
  supportName: 'MX',
  publicWebsiteUrl: 'https://getmx.app',
  // The closed service's inbox is gone. A fork sets its own address here.
  supportEmail: 'support@example.com',
} as const
