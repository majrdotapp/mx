import { activeRulesCache, clientVersionPolicy } from './clientVersionPolicy'

describe('clientVersionPolicy', () => {
  // The rules cache is module-scope; each scenario seeds its own rows, so a
  // cached read from a previous scenario would leak across tests.
  beforeEach(() => {
    activeRulesCache.clear()
  })

  scenario('allows a version no rule mentions', async () => {
    const result = await clientVersionPolicy({
      platform: 'ios',
      version: '1.4.2',
    })

    expect(result).toEqual({ status: 'ALLOWED' })
  })

  scenario('allows unknown future versions without registration', async () => {
    const result = await clientVersionPolicy({
      platform: 'ios',
      version: '99.0.0',
    })

    expect(result).toEqual({ status: 'ALLOWED' })
  })

  scenario('blocks an explicitly blocked version', async () => {
    const result = await clientVersionPolicy({
      platform: 'ios',
      version: '2.0.1',
    })

    expect(result).toEqual({
      status: 'UPGRADE_REQUIRED',
      cause: 'BLOCKED_VERSION',
    })
  })

  scenario('blocks versions inside a blocked range, inclusive', async () => {
    for (const version of ['1.5.0', '1.5.3', '1.6.9']) {
      expect(await clientVersionPolicy({ platform: 'ios', version })).toEqual({
        status: 'UPGRADE_REQUIRED',
        cause: 'BLOCKED_RANGE',
      })
    }

    for (const version of ['1.4.9', '1.7.0']) {
      expect(await clientVersionPolicy({ platform: 'ios', version })).toEqual({
        status: 'ALLOWED',
      })
    }
  })

  scenario('ignores soft-deleted rules', async () => {
    const result = await clientVersionPolicy({
      platform: 'ios',
      version: '3.0.0',
    })

    expect(result).toEqual({ status: 'ALLOWED' })
  })

  scenario('scopes rules to their platform', async () => {
    const result = await clientVersionPolicy({
      platform: 'ios',
      version: '9.9.9',
    })

    expect(result).toEqual({ status: 'ALLOWED' })
  })

  scenario('normalizes platform case', async () => {
    const result = await clientVersionPolicy({
      platform: 'iOS',
      version: '2.0.1',
    })

    expect(result).toEqual({
      status: 'UPGRADE_REQUIRED',
      cause: 'BLOCKED_VERSION',
    })
  })

  scenario(
    'reports malformed versions as malformed, never blocked',
    async () => {
      for (const version of ['banana', '1.4.2-beta', '', 'v1.4.2']) {
        expect(await clientVersionPolicy({ platform: 'ios', version })).toEqual(
          {
            status: 'MALFORMED',
          }
        )
      }
    }
  )

  scenario(
    'minimum',
    'requires upgrade below the platform minimum',
    async () => {
      const result = await clientVersionPolicy({
        platform: 'ios',
        version: '1.9.9',
      })

      expect(result).toEqual({
        status: 'UPGRADE_REQUIRED',
        cause: 'BELOW_MINIMUM',
        minimumVersion: '2.0.0',
      })
    }
  )

  scenario('minimum', 'allows the minimum itself and above', async () => {
    expect(
      await clientVersionPolicy({ platform: 'ios', version: '2.0.0' })
    ).toEqual({ status: 'ALLOWED' })
    expect(
      await clientVersionPolicy({ platform: 'ios', version: '2.1' })
    ).toEqual({ status: 'ALLOWED' })
  })

  scenario(
    'inactiveOnly',
    'treats no active rules as allow-everything',
    async () => {
      const result = await clientVersionPolicy({
        platform: 'ios',
        version: '1.0.0',
      })

      expect(result).toEqual({ status: 'ALLOWED' })
    }
  )
})
