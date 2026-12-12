import { useState } from 'react'

import { Loader2 } from 'lucide-react'
import { useForm } from 'react-hook-form'
import PhoneInput, {
  isPossiblePhoneNumber,
  formatPhoneNumberIntl,
} from 'react-phone-number-input/input'

import { routes, Link } from '@redwoodjs/router'
import { useMutation } from '@redwoodjs/web'

import { useAuth } from 'src/auth'
import { identity, otpErrorMessage } from 'src/lib/identity'
import { PRODUCT } from 'src/lib/product'
import { safeRedirect } from 'src/lib/safeRedirect'
import { cn } from 'src/lib/utils'
import { Button } from 'src/ui/button'
import { Field } from 'src/ui/field'
import { Input } from 'src/ui/input'
import { Label } from 'src/ui/label'

// Artist elevation happens server-side AFTER the phone is verified: the first
// authenticated request auto-provisions the FAN account, and this
// mutation bootstraps the artist + grants ARTIST. The phone deliberately
// never rides in the input — the api takes it from the verified session.
const COMPLETE_ARTIST_SIGNUP = gql`
  mutation CompleteArtistSignupMutation($input: CompleteArtistSignupInput!) {
    completeArtistSignup(input: $input) {
      id
      roles
    }
  }
`

interface SignupFormProps {
  phone?: string
  redirectTo?: string
}

type SignupFormValues = {
  artist: string
  email: string
  phone: string
}

interface PhoneStepProps {
  defaultValues?: SignupFormValues
  onSubmit: (data: SignupFormValues) => void
  isLoading?: boolean
}

// react-phone-number-input/input emits E.164 (e.g. "+13105551234"); a
// prefilled default can arrive intl-formatted ("+1 310 555 1234"). Normalize
// either shape to E.164 so the OTP calls and validation match LoginForm, which
// passes the PhoneInput value through untouched. The previous code prepended a
// second "+1" (producing "+113105551234"), which broke OTP send/verify.
// Exported for direct testing: the double-"+1" regression noted above was a
// pure-string bug, and it is far cheaper to pin here than through the form.
export const toE164US = (value?: string | null) => {
  const digits = (value ?? '').replace(/\D/g, '')
  const national =
    digits.length === 11 && digits.startsWith('1') ? digits.slice(1) : digits
  return national ? `+1${national}` : ''
}

const phoneInputClass =
  'flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-sm transition-colors placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring'

const PhoneStep = ({ defaultValues, onSubmit, isLoading }: PhoneStepProps) => {
  const {
    register,
    handleSubmit,
    formState: { errors },
    setValue,
  } = useForm<SignupFormValues>({
    defaultValues: {
      ...defaultValues,
      phone: defaultValues?.phone && formatPhoneNumberIntl(defaultValues.phone),
    },
    reValidateMode: 'onChange',
  })

  const validatePhoneNumber = (value) => {
    const e164 = toE164US(value)

    if (!e164 || !isPossiblePhoneNumber(e164)) {
      return 'A valid US phone number is required'
    }

    return true
  }

  return (
    <form className="flex flex-col space-y-4" onSubmit={handleSubmit(onSubmit)}>
      <Field
        label="Artist name"
        htmlFor="artist"
        hint={errors.artist ? undefined : 'This can be changed anytime.'}
        error={errors.artist?.message}
      >
        <Input
          {...register('artist', {
            required: {
              value: true,
              message: 'A valid artist name is required.',
            },
          })}
          id="artist"
          type="text"
          aria-invalid={errors.artist ? 'true' : undefined}
        />
      </Field>

      <Field
        label="Contact email"
        htmlFor="email"
        error={errors.email?.message}
      >
        <Input
          {...register('email', {
            required: {
              value: true,
              message: 'A valid email is required.',
            },
            setValueAs: (value) => {
              if (!value?.trim()) return null
              return value
            },
            pattern: {
              value: /^[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}$/i,
              message: 'This must be a valid email address.',
            },
          })}
          id="email"
          type="email"
          autoComplete="email"
          placeholder="you@example.com"
          aria-invalid={errors.email ? 'true' : undefined}
        />
      </Field>

      <Field
        label="Mobile number (for login)"
        htmlFor="phone"
        error={errors.phone?.message}
      >
        <PhoneInput
          country="US"
          {...register('phone', {
            required: 'A valid phone number is required.',
            validate: validatePhoneNumber,
          })}
          id="phone"
          onChange={(value) => setValue('phone', value)}
          international={false}
          className={cn(phoneInputClass, errors.phone && 'border-destructive')}
          placeholder="(555) 987-6543"
        />
      </Field>

      <Button type="submit" disabled={isLoading} className="w-full">
        {isLoading ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : (
          'Create account'
        )}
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

export default function SignupForm({ phone, redirectTo }: SignupFormProps) {
  const [signupFormData, setSignupFormData] = useState<SignupFormValues | null>(
    {
      artist: '',
      email: '',
      phone: phone || '',
    }
  )

  const [codeSent, setCodeSent] = useState(false)
  const [otp, setOTP] = useState('')
  const [isLoading, setIsLoading] = useState(false)
  // Once the OTP verifies, retries of the Continue button only re-run the
  // artist mutation — the code is consumed and must not be verified twice.
  const [verified, setVerified] = useState(false)

  const { reauthenticate } = useAuth()
  const [completeArtistSignup] = useMutation(COMPLETE_ARTIST_SIGNUP)

  const e164Phone = () => toE164US(signupFormData?.phone)

  async function sendOTP(data: SignupFormValues) {
    setSignupFormData(data)

    try {
      setIsLoading(true)
      // Signup path: creation allowed (login's shouldCreateUser=false router
      // sends unknown phones here). The majr FAN account itself is
      // provisioned server-side on the first authenticated request.
      const { error } = await identity.auth.signInWithOtp({
        phone: toE164US(data.phone),
      })

      if (error) {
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

      if (!verified) {
        const { error } = await identity.auth.verifyOtp({
          phone: e164Phone(),
          token: otp,
          type: 'sms',
        })

        if (error) {
          window.alert(otpErrorMessage(error))
          return
        }

        setVerified(true)
        // Let Redwood's Apollo auth pick up the fresh session before the
        // mutation below rides on it.
        await reauthenticate()
      }

      await completeArtistSignup({
        variables: {
          input: {
            artist: signupFormData.artist,
            email: signupFormData.email,
          },
        },
      })

      window.location.replace(safeRedirect(redirectTo, routes.projects()))
    } catch (err) {
      // completeArtistSignup is not idempotent: if the first call committed
      // but its response was lost, the retry throws "You already have an
      // artist". That means signup IS complete (or this verified phone
      // already owned an artist — same destination either way): proceed
      // rather than stranding the user on a step that can only re-fail.
      if (err?.message?.includes('You already have an artist')) {
        window.location.replace(safeRedirect(redirectTo, routes.projects()))
        return
      }
      window.alert(err?.message ?? 'Oops! Something went wrong.')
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
          defaultValues={signupFormData}
          onSubmit={sendOTP}
          isLoading={isLoading}
        />
      ) : (
        <OTPStep
          value={otp}
          isLoading={isLoading}
          onChange={setOTP}
          onSubmit={verifyOTP}
          onReset={() => {
            // A different phone needs its own verification — the previous
            // number's verified session must not vouch for it.
            setCodeSent(false)
            setOTP('')
            setVerified(false)
          }}
        />
      )}

      <Link
        className="mt-5 block text-center text-xs font-medium text-muted-foreground underline hover:text-foreground"
        to={redirectTo ? routes.login({ redirectTo }) : routes.login()}
      >
        Sign in with an existing account
      </Link>

      <div className="mt-6 space-y-2">
        <p className="text-center text-xs text-muted-foreground">
          Currently available in United States only
        </p>
        <p className="text-center text-xs text-muted-foreground">
          We do not share or sell customer information for marketing purposes.
          By creating an account you accept the{' '}
          <a
            target="_blank"
            className="underline hover:text-foreground"
            href={routes.termsOfUse()}
            rel="noreferrer"
          >
            Terms of Use
          </a>
        </p>
      </div>
    </div>
  )
}
