import { safeRedirect } from './safeRedirect'

describe('safeRedirect', () => {
  it('keeps a path on this site', () => {
    expect(safeRedirect('/projects/foo', '/projects')).toBe('/projects/foo')
  })

  it('uses the fallback for an empty value', () => {
    expect(safeRedirect(undefined, '/projects')).toBe('/projects')
    expect(safeRedirect('', '/projects')).toBe('/projects')
  })

  it('refuses scripts, other sites, and protocol-relative addresses', () => {
    for (const to of [
      'javascript:alert(1)',
      'https://example.com',
      '//example.com',
      '/\\example.com',
      'projects',
    ]) {
      expect(safeRedirect(to, '/projects')).toBe('/projects')
    }
  })
})
