import {
  handlePreloadError,
  isChunkLoadError,
  reloadOnceForNewBuild,
} from './chunkReload'

// This is the recovery path for the deploy race: a tab open across a deploy asks
// for a chunk filename that no longer exists. Get the match wrong and every
// artist mid-session sees a dead error page; get the loop guard wrong and the
// tab reloads forever.

describe('isChunkLoadError', () => {
  it.each([
    'Failed to fetch dynamically imported module: https://artists.majr.app/assets/ProjectsPage-f96a7b28.js',
    'error loading dynamically imported module',
    'Importing a module script failed.',
    // Vite's own wording when a stylesheet dep 404s.
    'Unable to preload CSS for /assets/index-c2fc019f.css',
    'Failed to load module script: Expected a JavaScript module script but the server responded with a MIME type of "text/html".',
  ])('matches the browser wording %#', (message) => {
    expect(isChunkLoadError({ message })).toBe(true)
  })

  it('ignores an ordinary application error', () => {
    // A real bug must still reach the error page rather than trigger a reload
    // that hides it.
    expect(
      isChunkLoadError({
        message: "Cannot read properties of null (reading 'path')",
      })
    ).toBe(false)
  })

  it('handles a missing error without throwing', () => {
    expect(isChunkLoadError(undefined)).toBe(false)
    expect(isChunkLoadError(null)).toBe(false)
    expect(isChunkLoadError({})).toBe(false)
  })
})

describe('reloadOnceForNewBuild', () => {
  const reload = jest.fn()

  beforeEach(() => {
    reload.mockClear()
    window.sessionStorage.clear()
    Object.defineProperty(window, 'location', {
      value: { reload },
      writable: true,
    })
  })

  it('reloads the first time', () => {
    expect(reloadOnceForNewBuild()).toBe(true)
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('refuses a second reload inside the retry window', () => {
    // Without this the tab spins: reload, same failure, reload again.
    reloadOnceForNewBuild()
    expect(reloadOnceForNewBuild()).toBe(false)
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('allows another reload once the window has passed', () => {
    reloadOnceForNewBuild()
    window.sessionStorage.setItem(
      'mx.chunkReloadAt',
      String(Date.now() - 60_000)
    )

    expect(reloadOnceForNewBuild()).toBe(true)
    expect(reload).toHaveBeenCalledTimes(2)
  })

  it('does not reload when the store is full', () => {
    // An accessible but full store throws QuotaExceededError on write, not on
    // access. That write is the last thing before the reload, so a throw here
    // escapes into the error page mid-render.
    jest
      .spyOn(window.sessionStorage.__proto__, 'setItem')
      .mockImplementation(() => {
        throw new DOMException('quota', 'QuotaExceededError')
      })

    expect(reloadOnceForNewBuild()).toBe(false)
    expect(reload).not.toHaveBeenCalled()

    jest.restoreAllMocks()
  })

  it('does not reload when sessionStorage is unavailable', () => {
    // No place to record the attempt means no way to stop a loop, so never
    // start one.
    const original = Object.getOwnPropertyDescriptor(window, 'sessionStorage')
    Object.defineProperty(window, 'sessionStorage', {
      get() {
        throw new Error('blocked')
      },
      configurable: true,
    })

    expect(reloadOnceForNewBuild()).toBe(false)
    expect(reload).not.toHaveBeenCalled()

    if (original) Object.defineProperty(window, 'sessionStorage', original)
  })
})

describe('handlePreloadError', () => {
  const reload = jest.fn()

  const fire = (payload: unknown) => {
    const event = new Event('vite:preloadError', { cancelable: true })
    Object.assign(event, { payload })
    const handled = handlePreloadError(event)
    return { handled, defaultPrevented: event.defaultPrevented }
  }

  beforeEach(() => {
    reload.mockClear()
    window.sessionStorage.clear()
    Object.defineProperty(window, 'location', {
      value: { reload },
      writable: true,
    })
  })

  it('reloads when the chunk never downloaded', () => {
    const result = fire(
      new Error(
        'Failed to fetch dynamically imported module: https://artists.majr.app/assets/ProjectsPage-f96a7b28.js'
      )
    )

    expect(result).toEqual({ handled: true, defaultPrevented: true })
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('does NOT reload when the chunk downloaded and then threw', () => {
    // Vite dispatches this same event from a catch that sits after the module is
    // evaluated, so a top-level ReferenceError arrives here too. A new build has
    // the identical bug — reloading would cost the artist their tab state and
    // fix nothing, and would hide the real error from the boundary.
    const result = fire(new ReferenceError('someGlobal is not defined'))

    expect(result).toEqual({ handled: false, defaultPrevented: false })
    expect(reload).not.toHaveBeenCalled()
  })

  it('leaves the event alone when the reload guard refuses', () => {
    // Second failure inside the retry window: let Vite rethrow so the error page
    // reports it rather than the tab spinning.
    fire(new Error('Failed to fetch dynamically imported module'))
    reload.mockClear()

    const result = fire(
      new Error('Failed to fetch dynamically imported module')
    )

    expect(result).toEqual({ handled: false, defaultPrevented: false })
    expect(reload).not.toHaveBeenCalled()
  })

  it('survives an event with no payload', () => {
    expect(fire(undefined)).toEqual({ handled: false, defaultPrevented: false })
  })
})
