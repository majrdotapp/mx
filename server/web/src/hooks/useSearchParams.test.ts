import { navigate, useLocation } from '@redwoodjs/router'
import { renderHook, act } from '@redwoodjs/testing/web'

import useSearchParams from './useSearchParams'

// Search params drive the tab and filter state across the dashboard, so the
// thing that matters is that writing ONE key never disturbs the others — losing
// an unrelated param silently resets whatever it was holding.

jest.mock('@redwoodjs/router', () => ({
  ...jest.requireActual('@redwoodjs/router'),
  navigate: jest.fn(),
  useLocation: jest.fn(),
}))

const atSearch = (search: string) =>
  (useLocation as jest.Mock).mockReturnValue({ search, pathname: '/account' })

const navigatedTo = () => (navigate as jest.Mock).mock.calls.at(-1)?.[0]

describe('useSearchParams', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    window.history.pushState({}, '', '/account')
  })

  it('reads the current params as an object', () => {
    atSearch('?tab=subscriptions&artist=aura-grove')

    const { result } = renderHook(() => useSearchParams())

    expect(result.current[0]).toEqual({
      tab: 'subscriptions',
      artist: 'aura-grove',
    })
  })

  it('is an empty object when there is no search string', () => {
    atSearch('')

    const { result } = renderHook(() => useSearchParams())

    expect(result.current[0]).toEqual({})
  })

  it('sets a param without disturbing the others', () => {
    atSearch('?artist=aura-grove')

    const { result } = renderHook(() => useSearchParams())
    act(() => result.current[1]({ tab: 'subscriptions' }))

    expect(navigatedTo()).toContain('artist=aura-grove')
    expect(navigatedTo()).toContain('tab=subscriptions')
  })

  it('overwrites a param it already has', () => {
    atSearch('?tab=projects')

    const { result } = renderHook(() => useSearchParams())
    act(() => result.current[1]({ tab: 'subscriptions' }))

    expect(navigatedTo()).toContain('tab=subscriptions')
    expect(navigatedTo()).not.toContain('tab=projects')
  })

  it('treats an undefined value as a delete', () => {
    atSearch('?tab=subscriptions&artist=aura-grove')

    const { result } = renderHook(() => useSearchParams())
    act(() => result.current[1]({ tab: undefined }))

    expect(navigatedTo()).not.toContain('tab=')
    expect(navigatedTo()).toContain('artist=aura-grove')
  })

  it('drops the question mark entirely when nothing is left', () => {
    // A trailing "?" is a different URL to the router and to history.
    atSearch('?tab=subscriptions')

    const { result } = renderHook(() => useSearchParams())
    act(() => result.current[1]({ tab: undefined }))

    expect(navigatedTo()).toEqual('/account')
  })

  it('removes a single param and keeps the rest', () => {
    atSearch('?tab=subscriptions&artist=aura-grove')

    const { result } = renderHook(() => useSearchParams())
    act(() => result.current[2]('tab'))

    expect(navigatedTo()).toContain('artist=aura-grove')
    expect(navigatedTo()).not.toContain('tab=')
  })

  it('keeps the current path rather than sending the user to the root', () => {
    atSearch('?tab=subscriptions')
    window.history.pushState({}, '', '/projects/aura-grove')

    const { result } = renderHook(() => useSearchParams())
    act(() => result.current[1]({ tab: 'tracks' }))

    expect(navigatedTo()).toContain('/projects/aura-grove')
  })

  it('forwards navigate options, so a filter change can avoid a history entry', () => {
    // Without this, changing a tab five times leaves five back-button steps.
    atSearch('?tab=subscriptions')

    const { result } = renderHook(() => useSearchParams())
    act(() => result.current[1]({ tab: 'tracks' }, { replace: true }))

    expect(navigate).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({ replace: true })
    )
  })

  it('forwards navigate options on remove too', () => {
    atSearch('?tab=subscriptions&artist=aura-grove')

    const { result } = renderHook(() => useSearchParams())
    act(() => result.current[2]('tab', { replace: true }))

    expect(navigate).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({ replace: true })
    )
  })
})
