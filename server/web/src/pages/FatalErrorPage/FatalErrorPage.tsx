// This page will be rendered when an error makes it all the way to the top of the
// application without being handled by a Javascript catch statement or React error
// boundary.
//
// Keep this page free of components. It renders outside the router, the Apollo
// provider and Tailwind's runtime, so any component it pulls from `src/` can fail
// a second time and leave the customer with Redwood's bare "unable to show this
// page" fallback. Plain helpers from the main bundle are safe: the bundle is
// already loaded, or nothing would have rendered at all.

// This import will be automatically removed when building for production
import { DevFatalErrorPage } from '@redwoodjs/web/dist/components/DevFatalErrorPage'

import { isChunkLoadError, reloadOnceForNewBuild } from 'src/lib/chunkReload'
import { captureException } from 'src/lib/errorReporting'
import { PRODUCT } from 'src/lib/product'

// A short, readable code the customer can quote to support. It is derived from the
// time of the crash, so it also tells us when to look.
const referenceCode = () => Date.now().toString(36).toUpperCase()

// `encodeURIComponent` throws URIError on a lone surrogate, and an Error built
// from malformed external data can carry one. That throw would happen while
// rendering the fallback, where the boundary cannot catch it — the customer
// would lose this page and get Redwood's bare "unable to show this page"
// instead, which is the exact outcome this page exists to prevent.
//
// Written without a lookbehind so it parses on every browser that reaches here.
export const toWellFormed = (value: string) =>
  value.replace(/[\uD800-\uDFFF]/g, (char, index: number) => {
    const code = char.charCodeAt(0)
    if (code <= 0xdbff) {
      const next = value.charCodeAt(index + 1)
      return next >= 0xdc00 && next <= 0xdfff ? char : '\uFFFD'
    }
    const previous = value.charCodeAt(index - 1)
    return previous >= 0xd800 && previous <= 0xdbff ? char : '\uFFFD'
  })

export const supportLink = (reference: string, error?: Error) => {
  const path = typeof window === 'undefined' ? '' : window.location.href
  const body = [
    'Tell us what you were doing when the page stopped:',
    '',
    '',
    '---',
    `Reference: ${reference}`,
    `Page: ${path}`,
    `Error: ${error?.message ?? 'unknown'}`,
  ].join('\n')

  return `mailto:${PRODUCT.supportEmail}?subject=${encodeURIComponent(
    `Page error ${reference}`
  )}&body=${encodeURIComponent(toWellFormed(body))}`
}

export const ProdFatalErrorPage = ({ error }: { error?: Error }) => {
  const reference = referenceCode()

  // A chunk that 404s means a deploy landed under this tab, not a broken page.
  // Reloading picks up the new filenames, so recover instead of accusing the
  // customer's project of being broken. Returns false once it has already tried.
  if (isChunkLoadError(error) && reloadOnceForNewBuild()) {
    return <main aria-busy="true" />
  }

  // Reported explicitly rather than left to the global handler: React catches
  // this at the boundary, so it is never an unhandled error and nothing else
  // would see it. The reference ties the Sentry event to what the customer can
  // quote in a support email.
  captureException(error, { tags: { reference } })
  console.error('Fatal error', reference, error)

  return (
    <main>
      <style
        dangerouslySetInnerHTML={{
          __html: `
              html, body {
                margin: 0;
              }
              html * {
                box-sizing: border-box;
              }
              main {
                display: flex;
                align-items: center;
                justify-content: center;
                min-height: 100vh;
                padding: 1.5rem;
                background-color: #ffffff;
                color: #171717;
                font-family: ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
                line-height: 1.5;
              }
              section {
                width: 100%;
                max-width: 32rem;
                border: 1px solid #e5e5e5;
                padding: 2rem;
              }
              h1 {
                font-size: 1.5rem;
                font-weight: 600;
                letter-spacing: -0.01em;
                margin: 0 0 0.75rem;
              }
              p {
                margin: 0 0 1rem;
                color: #6b6b6b;
              }
              .actions {
                display: flex;
                flex-wrap: wrap;
                gap: 0.75rem;
                margin: 1.5rem 0 0;
              }
              .button, .secondary {
                display: inline-block;
                border: 1px solid #171717;
                padding: 0.625rem 1.25rem;
                font: inherit;
                font-weight: 500;
                text-decoration: none;
                cursor: pointer;
              }
              .button {
                background-color: #171717;
                color: #ffffff;
              }
              .secondary {
                background-color: #ffffff;
                color: #171717;
              }
              .button:focus-visible, .secondary:focus-visible, a:focus-visible {
                outline: 2px solid #171717;
                outline-offset: 2px;
              }
              .meta {
                margin: 1.5rem 0 0;
                padding-top: 1rem;
                border-top: 1px solid #e5e5e5;
                font-size: 0.875rem;
              }
              code {
                font-family: ui-monospace, SFMono-Regular, "SF Mono", Menlo, Consolas, monospace;
                color: #171717;
              }
              a {
                color: #171717;
              }
            `,
        }}
      />
      <section>
        <h1>This page did not load</h1>
        <p>
          An error stopped this page before it opened. The fault is on our side.
        </p>
        <p>Reload the page. Most of these errors clear on the second try.</p>
        <div className="actions">
          <button
            className="button"
            type="button"
            onClick={() => window.location.reload()}
          >
            Reload the page
          </button>
          <a className="secondary" href="/">
            Go to the home page
          </a>
        </div>
        <p className="meta">
          If the error continues,{' '}
          <a href={supportLink(reference, error)}>email support</a> and give
          this code: <code>{reference}</code>
        </p>
      </section>
    </main>
  )
}

export default DevFatalErrorPage || ProdFatalErrorPage
