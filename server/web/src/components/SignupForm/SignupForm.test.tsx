import { render, screen, fireEvent, waitFor } from '@redwoodjs/testing/web'

import { identity } from 'src/lib/identity'

import SignupForm, { toE164US } from './SignupForm'

jest.mock('src/lib/identity', () => ({
  ...jest.requireActual('src/lib/identity'),
  identity: {
    auth: { signInWithOtp: jest.fn(), verifyOtp: jest.fn() },
  },
}))

jest.mock('src/auth', () => ({
  useAuth: () => ({ reauthenticate: jest.fn() }),
}))

const signInWithOtp = identity.auth.signInWithOtp as jest.Mock
const verifyOtp = identity.auth.verifyOtp as jest.Mock

// The phone normalizer. A prefilled number can arrive intl-formatted
// ("+1 310 555 1234") from the login hand-off, while the phone input emits bare
// E.164 — both have to end up identical, because the string is the account key
// for OTP send AND verify. A previous version prepended a second "+1", producing
// "+113105551234", which broke signup outright.

describe('toE164US', () => {
  it('passes through a number already in E.164', () => {
    expect(toE164US('+13105551234')).toEqual('+13105551234')
  })

  it('does not prepend a second country code', () => {
    // The exact regression. "+1 310 555 1234" must not become "+113105551234".
    expect(toE164US('+1 310 555 1234')).toEqual('+13105551234')
  })

  it('normalizes the shapes a person actually types', () => {
    expect(toE164US('(310) 555-1234')).toEqual('+13105551234')
    expect(toE164US('310-555-1234')).toEqual('+13105551234')
    expect(toE164US('310.555.1234')).toEqual('+13105551234')
    expect(toE164US('3105551234')).toEqual('+13105551234')
  })

  it('strips a leading 1 only when it is the country code', () => {
    // 11 digits starting with 1 is +1 plus a national number. A 10-digit number
    // that merely begins with 1 is not, and must keep every digit.
    expect(toE164US('13105551234')).toEqual('+13105551234')
    expect(toE164US('1305551234')).toEqual('+11305551234')
  })

  it('returns empty for nothing, rather than a bare +1', () => {
    // A lone "+1" would be sent to the OTP endpoint as if it were a number.
    expect(toE164US('')).toEqual('')
    expect(toE164US(null)).toEqual('')
    expect(toE164US(undefined)).toEqual('')
    expect(toE164US('   ')).toEqual('')
  })
})

describe('SignupForm submission', () => {
  const alertSpy = jest.spyOn(window, 'alert')
  const replaceSpy = jest.fn()
  const originalLocation = window.location
  let signupInputs: unknown[] = []

  beforeAll(() => {
    delete (window as unknown as { location?: Location }).location
    ;(window as unknown as { location: unknown }).location = {
      ...originalLocation,
      replace: replaceSpy,
    }
  })
  afterAll(() => {
    ;(window as unknown as { location: unknown }).location = originalLocation
    alertSpy.mockRestore()
  })

  beforeEach(() => {
    jest.clearAllMocks()
    signupInputs = []
    alertSpy.mockImplementation(() => undefined)
    signInWithOtp.mockResolvedValue({ error: null })
    verifyOtp.mockResolvedValue({ error: null })
    mockGraphQLMutation('CompleteArtistSignupMutation', ({ input }) => {
      signupInputs.push(input)
      return { completeArtistSignup: { id: 'u1', roles: 'ARTIST' } }
    })
  })

  // Drive the phone step, then land on the code step.
  const reachCodeStep = async () => {
    render(<SignupForm phone="+13105551234" />)

    fireEvent.change(screen.getByLabelText(/artist name/i), {
      target: { value: 'Aura Grove' },
    })
    fireEvent.change(screen.getByLabelText(/contact email/i), {
      target: { value: 'aura@example.com' },
    })
    fireEvent.submit(screen.getByLabelText(/artist name/i).closest('form'))

    return screen.findByLabelText(/^code$/i)
  }

  it('verifies the prefilled number in E.164, matching what login sent', async () => {
    const code = await reachCodeStep()
    fireEvent.change(code, { target: { value: '123456' } })
    fireEvent.submit(code.closest('form'))

    await waitFor(() =>
      expect(verifyOtp).toHaveBeenCalledWith(
        expect.objectContaining({ phone: '+13105551234', type: 'sms' })
      )
    )
    // Let the signup mutation settle before the test ends. Otherwise it lands
    // after teardown and its record leaks into the NEXT test's expectations.
    await waitFor(() => expect(signupInputs).toHaveLength(1))
  })

  it('never sends the phone number in the signup input', async () => {
    // The api takes the phone from the VERIFIED session. Accepting it as input
    // would let a caller claim an artist against a number they never proved.
    const code = await reachCodeStep()
    fireEvent.change(code, { target: { value: '123456' } })
    fireEvent.submit(code.closest('form'))

    await waitFor(() => expect(signupInputs).toHaveLength(1))
    expect(signupInputs[0]).toEqual({
      artist: 'Aura Grove',
      email: 'aura@example.com',
    })
    expect(signupInputs[0]).not.toHaveProperty('phone')
  })

  it('lands in the app when the artist already exists', async () => {
    // completeArtistSignup is not idempotent: a committed first call whose
    // response was lost throws "You already have an artist" on retry. Signup IS
    // done at that point, so stranding the person on a step that can only
    // re-fail would be the worst possible outcome.
    mockGraphQLMutation('CompleteArtistSignupMutation', (_input, { ctx }) => {
      ctx.errors([{ message: 'You already have an artist' }])
      return {}
    })

    const code = await reachCodeStep()
    fireEvent.change(code, { target: { value: '123456' } })
    fireEvent.submit(code.closest('form'))

    await waitFor(() => expect(replaceSpy).toHaveBeenCalled())
    expect(alertSpy).not.toHaveBeenCalled()
    expect(signupInputs).toEqual([])
  })

  it('explains an unrecognized failure instead of navigating', async () => {
    mockGraphQLMutation('CompleteArtistSignupMutation', (_input, { ctx }) => {
      ctx.errors([{ message: 'That artist name is taken' }])
      return {}
    })

    const code = await reachCodeStep()
    fireEvent.change(code, { target: { value: '123456' } })
    fireEvent.submit(code.closest('form'))

    await waitFor(() =>
      expect(alertSpy).toHaveBeenCalledWith(
        expect.stringMatching(/artist name is taken/i)
      )
    )
    expect(replaceSpy).not.toHaveBeenCalled()
  })

  it('explains a wrong code without attempting signup', async () => {
    verifyOtp.mockResolvedValue({ error: { code: 'otp_expired' } })

    const code = await reachCodeStep()
    fireEvent.change(code, { target: { value: '000000' } })
    fireEvent.submit(code.closest('form'))

    await waitFor(() =>
      expect(alertSpy).toHaveBeenCalledWith(
        expect.stringMatching(/didn't match or has expired/i)
      )
    )
    expect(signupInputs).toEqual([])
    expect(replaceSpy).not.toHaveBeenCalled()
  })
})
