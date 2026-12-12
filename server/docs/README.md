# MX server docs

These docs record design decisions and logic that the code alone does not make clear. Read them with `../AGENTS.md`. Where a doc and the code disagree, the code is correct.

| Doc | What it covers |
|---|---|
| [paywall-and-entitlements.md](paywall-and-entitlements.md) | Tiers and the entitlement model, the public and signed-in SDL surface, the read, commerce, and purchase paths, why `@requireAuth` does not mean "entitled", and the rules that keep it correct |
| [paid-media-url-signing.md](paid-media-url-signing.md) | Signed CloudFront URLs for paid media, and how they are turned on |
