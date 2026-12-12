// Recovery for the deploy race.
//
// Every page is its own content-hashed chunk that the router imports lazily. A
// deploy rewrites those hashes, so a tab opened before the deploy asks for a
// filename that no longer exists on the server. nginx answers with index.html,
// the browser refuses the HTML as a module, the import rejects, and React throws
// while rendering the lazy page — the customer gets the fatal error page.
//
// Nothing is actually broken: the next load of index.html carries the new
// filenames. So reload once, and only once, rather than showing an error for a
// deploy the customer never saw.

// Chrome, Firefox and Safari each word this differently, and none of them give
// it an error code. Matching the message is the only handle available.
const CHUNK_ERROR = new RegExp(
  [
    'Failed to fetch dynamically imported module',
    'error loading dynamically imported module',
    'Importing a module script failed',
    'Failed to load module script',
    'expected a javascript module script',
    "Unexpected token '<'",
    // Vite's own wording when a stylesheet dep 404s. Not reachable while the
    // build emits a single eagerly linked stylesheet, but it is the same stale
    // deploy, and the cost of listing it is one line.
    'Unable to preload CSS for',
  ].join('|'),
  'i'
)

export const isChunkLoadError = (error?: { message?: string } | null) =>
  CHUNK_ERROR.test(error?.message ?? '')

const RELOAD_KEY = 'mx.chunkReloadAt'

// A reload that lands on the same broken state must not reload again, or the tab
// spins forever. One attempt per ten seconds is enough to cover a deploy and
// still fail visibly if the cause is something else.
const RETRY_WINDOW_MS = 10_000

export const reloadOnceForNewBuild = () => {
  // Every storage call is inside the try, not just the property access. Private
  // mode and blocked third-party storage throw on access; a session store that
  // is merely FULL throws QuotaExceededError on write instead, and that write is
  // the last thing to happen before the reload. A throw here would escape into
  // whichever caller asked — replacing the error page mid-render, or killing the
  // preload handler before it can preventDefault.
  //
  // Whatever the reason, failing to record the attempt means there is no way to
  // stop a reload loop, so do not start one.
  try {
    const store = window.sessionStorage
    const last = Number(store.getItem(RELOAD_KEY) ?? 0)
    if (Number.isFinite(last) && Date.now() - last < RETRY_WINDOW_MS) {
      return false
    }
    store.setItem(RELOAD_KEY, String(Date.now()))
  } catch {
    return false
  }

  window.location.reload()
  return true
}

// Vite dispatches `vite:preloadError` from a `.catch()` that sits AFTER the
// module is evaluated, so the event covers two very different failures: a chunk
// that never downloaded, and a chunk that downloaded and then threw on its way
// up — a top-level ReferenceError, say. Reloading fixes the first and is pure
// tab-state loss for the second, because the new build has the same bug.
//
// So decide which one this is. Anything that is not a load failure goes
// unhandled, Vite rethrows, and the error boundary reports the real problem.
export const handlePreloadError = (event: Event) => {
  const { payload } = event as Event & { payload?: { message?: string } }

  if (!isChunkLoadError(payload)) return false
  if (!reloadOnceForNewBuild()) return false

  // Only now: preventing the default stops Vite rethrowing, which is right
  // solely because a reload is already on its way.
  event.preventDefault()
  return true
}
