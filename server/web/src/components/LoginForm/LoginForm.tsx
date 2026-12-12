import { useState } from 'react'

import { Loader2 } from 'lucide-react'
import PhoneInput from 'react-phone-number-input/input'

import { navigate, routes, Link } from '@redwoodjs/router'

import { identity, otpErrorMessage } from 'src/lib/identity'
import { PRODUCT } from 'src/lib/product'
import { safeRedirect } from 'src/lib/safeRedirect'
import { Button } from 'src/ui/button'
import { Field } from 'src/ui/field'
import { Input } from 'src/ui/input'
import { Label } from 'src/ui/label'

interface LoginFormProps {
  redirectTo?: string
}

const phoneInputClass =
  'flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-sm transition-colors placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring'

interface PhoneStepProps {
  value: string
  onChange: (string) => void
  onSubmit: (e) => void
  isLoading: boolean
}

const PhoneStep = ({
  value,
  onChange,
  onSubmit,
  isLoading,
}: PhoneStepProps) => {
  return (
    <form className="space-y-5" onSubmit={onSubmit}>
      <Field label="Mobile number" htmlFor="phone">
        <PhoneInput
          country="US"
          id="phone"
          name="phone"
          type="tel"
          autoComplete="tel"
          required
          value={value}
          onChange={onChange}
          className={phoneInputClass}
          placeholder="(555) 987-6543"
        />
      </Field>

      <Button type="submit" disabled={isLoading} className="w-full">
        {isLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Login'}
      </Button>
    </form>
  )
}

interface OTPStepProps {
  value: string
  onChange: (string) => void
  onSubmit: (e) => void
  onReset: () => void
  isLoading: boolean
}

const OTPStep = ({ onChange, onSubmit, onReset, isLoading }: OTPStepProps) => {
  return (
    <form className="space-y-5" onSubmit={onSubmit}>
      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <Label htmlFor="otp">Code</Label>
          <button
            type="reset"
            onClick={onReset}
            className="text-sm font-medium text-muted-foreground hover:text-foreground"
          >
            Change phone number
          </button>
        </div>
        <Input
          id="otp"
          name="otp"
          type="text"
          autoComplete="one-time-code"
          required
          onChange={(e) => onChange(e.currentTarget.value)}
        />
      </div>

      <Button type="submit" disabled={isLoading} className="w-full">
        {isLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Continue'}
      </Button>
    </form>
  )
}

export default function LoginForm({ redirectTo }: LoginFormProps) {
  const [phone, setPhone] = useState('')
  const [otp, setOTP] = useState('')
  const [codeSent, setCodeSent] = useState(false)
  const [isLoading, setIsLoading] = useState(false)

  async function sendOTP(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()

    try {
      setIsLoading(true)
      // Login-vs-signup router (identity quickstart): with
      // shouldCreateUser=false an UNKNOWN phone fails with 422 code
      // "otp_disabled" and no code is sent — that is the signup signal.
      const { error } = await identity.auth.signInWithOtp({
        phone,
        options: { shouldCreateUser: false },
      })

      if (error) {
        if (error.code === 'otp_disabled') {
          navigate(
            routes.signup({
              phone: encodeURIComponent(phone),
              ...(redirectTo ? { redirectTo } : {}),
            })
          )
          return
        }
        window.alert(otpErrorMessage(error))
        return
      }

      setCodeSent(true)
    } catch {
      window.alert('Oops! Something went wrong.')
    } finally {
      setIsLoading(false)
    }
  }

  async function verifyOTP(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()

    try {
      setIsLoading(true)
      const { error } = await identity.auth.verifyOtp({
        phone,
        token: otp,
        type: 'sms',
      })

      if (error) {
        window.alert(otpErrorMessage(error))
        return
      }

      // Full reload so Redwood auth restores from the fresh SDK session.
      window.location.replace(safeRedirect(redirectTo, routes.projects()))
    } catch {
      window.alert('Oops! Something went wrong.')
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <div className="w-full border border-border bg-card p-6">
      <div className="mb-6 text-center">
        <span className="text-2xl font-semibold tracking-tight">
          {PRODUCT.displayName}
        </span>
      </div>

      {!codeSent ? (
        <PhoneStep
          value={phone}
          onChange={setPhone}
          onSubmit={sendOTP}
          isLoading={isLoading}
        />
      ) : (
        <OTPStep
          value={otp}
          isLoading={isLoading}
          onChange={setOTP}
          onSubmit={verifyOTP}
          onReset={() => setCodeSent(false)}
        />
      )}

      <Link
        className="mt-5 block text-center text-xs font-medium text-muted-foreground underline hover:text-foreground"
        to={redirectTo ? routes.signup({ redirectTo }) : routes.signup()}
      >
        Create new account
      </Link>

      <p className="mt-6 text-center text-xs text-muted-foreground">
        Currently available in United States only
      </p>
    </div>
  )
}
