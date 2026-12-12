import { navigate } from '@redwoodjs/router'
import { render, screen, fireEvent, waitFor } from '@redwoodjs/testing/web'

import { identity } from 'src/lib/identity'

import LoginForm from './LoginForm'

// Signing in is the whole front door. Two branches carry it: an unknown phone
// number has to become a SIGNUP rather than an error, and a wrong code has to
// say something a person can act on. Break either and somebody simply cannot
// get in.

jest.mock('src/lib/identity', () => ({
  ...jest.requireActual('src/lib/identity'),
  identity: {
    auth: { signInWithOtp: jest.fn(), verifyOtp: jest.fn() },
  },
}))

jest.mock('@redwoodjs/router', () => ({
  ...jest.requireActual('@redwoodjs/router'),
  navigate: jest.fn(),
}))

const signInWithOtp = identity.auth.signInWithOtp as jest.Mock
const verifyOtp = identity.auth.verifyOtp as jest.Mock

const enterPhone = (value = '2125550134') => {
  fireEvent.change(screen.getByLabelText(/mobile number/i), {
    target: { value },
  })
}

describe('LoginForm', () => {
  const alertSpy = jest.spyOn(window, 'alert')
  const replaceSpy = jest.fn()
  const originalLocation = window.location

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
    alertSpy.mockImplementation(() => undefined)
    signInWithOtp.mockResolvedValue({ error: null })
    verifyOtp.mockResolvedValue({ error: null })
  })

  it('asks for a phone number before anything else', () => {
    render(<LoginForm />)

    expect(screen.getByLabelText(/mobile number/i)).toBeInTheDocument()
    expect(screen.queryByLabelText(/^code$/i)).not.toBeInTheDocument()
  })

  it('never silently creates an account from the login form', async () => {
    // shouldCreateUser:false is what makes an unknown number distinguishable
    // from a known one. Flip it and login quietly registers people.
    render(<LoginForm />)
    enterPhone()
    fireEvent.click(screen.getByRole('button', { name: /login/i }))

    await waitFor(() =>
      expect(signInWithOtp).toHaveBeenCalledWith(
        expect.objectContaining({
          options: { shouldCreateUser: false },
        })
      )
    )
  })

  it('moves to the code step once the code is sent', async () => {
    render(<LoginForm />)
    enterPhone()
    fireEvent.click(screen.getByRole('button', { name: /login/i }))

    expect(await screen.findByLabelText(/^code$/i)).toBeInTheDocument()
  })

  it('sends an unknown number to signup instead of showing an error', async () => {
    // The login-vs-signup router. An unrecognized phone comes back as
    // otp_disabled with no code sent; that is the signal to go register.
    signInWithOtp.mockResolvedValue({ error: { code: 'otp_disabled' } })

    render(<LoginForm />)
    enterPhone()
    fireEvent.click(screen.getByRole('button', { name: /login/i }))

    await waitFor(() => expect(navigate).toHaveBeenCalled())
    expect(alertSpy).not.toHaveBeenCalled()
    expect(screen.queryByLabelText(/^code$/i)).not.toBeInTheDocument()
  })

  it('carries the redirect target through to signup', async () => {
    // Somebody deep-linked to a paid post, bounced to login, then turned out to
    // be new. They should still land where they were going.
    signInWithOtp.mockResolvedValue({ error: { code: 'otp_disabled' } })

    render(<LoginForm redirectTo="/projects/aura-grove" />)
    enterPhone()
    fireEvent.click(screen.getByRole('button', { name: /login/i }))

    await waitFor(() =>
      expect(navigate).toHaveBeenCalledWith(
        expect.stringContaining('redirectTo')
      )
    )
  })

  it('explains a send failure rather than stalling', async () => {
    signInWithOtp.mockResolvedValue({ error: { code: 'sms_send_failed' } })

    render(<LoginForm />)
    enterPhone()
    fireEvent.click(screen.getByRole('button', { name: /login/i }))

    await waitFor(() =>
      expect(alertSpy).toHaveBeenCalledWith(
        expect.stringMatching(/couldn't send a text/i)
      )
    )
    // Still on the phone step — no code is coming.
    expect(screen.queryByLabelText(/^code$/i)).not.toBeInTheDocument()
  })

  it('lets a mistyped number be corrected without a reload', async () => {
    render(<LoginForm />)
    enterPhone()
    fireEvent.click(screen.getByRole('button', { name: /login/i }))
    await screen.findByLabelText(/^code$/i)

    fireEvent.click(
      screen.getByRole('button', { name: /change phone number/i })
    )

    expect(screen.getByLabelText(/mobile number/i)).toBeInTheDocument()
  })

  it('explains a wrong code and keeps the member on the code step', async () => {
    verifyOtp.mockResolvedValue({ error: { code: 'otp_expired' } })

    render(<LoginForm />)
    enterPhone()
    fireEvent.click(screen.getByRole('button', { name: /login/i }))
    const code = await screen.findByLabelText(/^code$/i)

    fireEvent.change(code, { target: { value: '123456' } })
    fireEvent.click(screen.getByRole('button', { name: /continue/i }))

    await waitFor(() =>
      expect(alertSpy).toHaveBeenCalledWith(
        expect.stringMatching(/didn't match or has expired/i)
      )
    )
    expect(replaceSpy).not.toHaveBeenCalled()
  })

  it('reloads into the app on a correct code', async () => {
    // A full reload, not a client navigation: Redwood auth has to re-read the
    // freshly-persisted session.
    render(<LoginForm />)
    enterPhone()
    fireEvent.click(screen.getByRole('button', { name: /login/i }))
    const code = await screen.findByLabelText(/^code$/i)

    fireEvent.change(code, { target: { value: '123456' } })
    fireEvent.click(screen.getByRole('button', { name: /continue/i }))

    await waitFor(() => expect(replaceSpy).toHaveBeenCalled())
  })

  it('honors the redirect target after a correct code', async () => {
    render(<LoginForm redirectTo="/projects/aura-grove" />)
    enterPhone()
    fireEvent.click(screen.getByRole('button', { name: /login/i }))
    const code = await screen.findByLabelText(/^code$/i)

    fireEvent.change(code, { target: { value: '123456' } })
    fireEvent.click(screen.getByRole('button', { name: /continue/i }))

    await waitFor(() =>
      expect(replaceSpy).toHaveBeenCalledWith('/projects/aura-grove')
    )
  })
})
