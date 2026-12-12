import { otpErrorMessage } from './identity'

// The copy a member reads when a phone code fails. These strings are the entire
// recovery path: if they are vague or wrong, the member retypes a code that was
// never going to work, or gives up on signing in.

describe('otpErrorMessage', () => {
  it('covers a mistyped code as well as an expired one', () => {
    // GoTrue returns `otp_expired` for BOTH a wrong code and a genuinely
    // expired one. Copy that said only "expired" would send someone off to
    // request a new code when they had simply fat-fingered a digit.
    const message = otpErrorMessage({ code: 'otp_expired' })

    expect(message).toMatch(/didn't match or has expired/i)
    expect(message).toMatch(/request a new code/i)
  })

  it('explains a failed send without blaming the member', () => {
    const message = otpErrorMessage({ code: 'sms_send_failed' })

    expect(message).toMatch(/couldn't send a text/i)
    expect(message).toMatch(/try again/i)
  })

  it('passes through an unrecognized error message', () => {
    // Better a specific upstream string than a generic shrug.
    expect(otpErrorMessage({ message: 'Rate limit exceeded' })).toEqual(
      'Rate limit exceeded'
    )
  })

  it('falls back to something readable when there is nothing to show', () => {
    expect(otpErrorMessage({})).toEqual('Oops! Something went wrong.')
    expect(otpErrorMessage({ message: '' })).toEqual(
      'Oops! Something went wrong.'
    )
  })

  it('prefers the known code over a raw upstream message', () => {
    // A recognized failure mode must not be overridden by whatever GoTrue put
    // in `message` — the friendly copy exists precisely to replace it.
    const message = otpErrorMessage({
      code: 'otp_expired',
      message: 'Token has expired or is invalid',
    })

    expect(message).not.toEqual('Token has expired or is invalid')
    expect(message).toMatch(/didn't match/i)
  })
})
