import { render, screen } from '@redwoodjs/testing/web'

import { captureException } from 'src/lib/errorReporting'

import { ProdFatalErrorPage, supportLink, toWellFormed } from './FatalErrorPage'

jest.mock('src/lib/errorReporting', () => ({ captureException: jest.fn() }))

const mockCapture = captureException as jest.Mock

// This page is the last thing standing between an artist and a blank browser.
// Anything it throws is uncatchable — the boundary is already spent — so the
// customer drops to Redwood's bare "unable to show this page".

describe('toWellFormed', () => {
  it('replaces a lone high surrogate', () => {
    expect(toWellFormed('a\uD800b')).toBe('a�b')
  })

  it('replaces a lone low surrogate', () => {
    expect(toWellFormed('a\uDC00b')).toBe('a�b')
  })

  it('leaves a valid surrogate pair alone', () => {
    // An emoji is a pair. Mangling these would corrupt ordinary error text.
    expect(toWellFormed('ok 😀 ok')).toBe('ok 😀 ok')
  })

  it('leaves ordinary text untouched', () => {
    expect(
      toWellFormed("Cannot read properties of null (reading 'path')")
    ).toBe("Cannot read properties of null (reading 'path')")
  })
})

describe('supportLink', () => {
  it('survives an error message carrying a lone surrogate', () => {
    // encodeURIComponent throws URIError on an unpaired surrogate, and an Error
    // built from malformed external data can carry one.
    const error = new Error('upload failed: \uD800')

    expect(() => supportLink('MFXK3L2A', error)).not.toThrow()
    expect(supportLink('MFXK3L2A', error)).toContain('mailto:support@example.com')
  })

  it('carries the reference, the page and the message', () => {
    const link = supportLink('MFXK3L2A', new Error('boom'))

    expect(decodeURIComponent(link)).toContain('Reference: MFXK3L2A')
    expect(decodeURIComponent(link)).toContain('Error: boom')
  })

  it('handles a missing error', () => {
    expect(() => supportLink('MFXK3L2A', undefined)).not.toThrow()
  })
})

describe('reporting', () => {
  beforeEach(() => {
    mockCapture.mockClear()
    jest.spyOn(console, 'error').mockImplementation(() => undefined)
  })
  afterEach(() => jest.restoreAllMocks())

  it('reports the fatal error, tagged with the support reference', () => {
    // React catches this at the boundary, so it is never an unhandled error and
    // the global handler would never see it. Before this report existed, nothing on the web
    // side reported anything at all.
    const error = new Error('Cannot read properties of null')

    render(<ProdFatalErrorPage error={error} />)

    expect(mockCapture).toHaveBeenCalledTimes(1)
    const [reported, options] = mockCapture.mock.calls[0]
    expect(reported).toBe(error)
    // The same code the page shows the customer, so a support email and the
    // Sentry event point at each other.
    expect(options.tags.reference).toMatch(/^[0-9A-Z]+$/)
    expect(screen.getByText(options.tags.reference)).toBeInTheDocument()
  })
})
