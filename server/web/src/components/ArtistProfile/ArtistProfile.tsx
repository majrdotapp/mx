import { useEffect } from 'react'

import dayjs from 'dayjs'
import advancedFormat from 'dayjs/plugin/advancedFormat'
import parsePhoneNumber from 'libphonenumber-js'
import { useForm, SubmitHandler } from 'react-hook-form'

import { useMutation } from '@redwoodjs/web'

import { domain } from 'src/lib/env'
import { PRODUCT } from 'src/lib/product'
import { cn } from 'src/lib/utils'
import { Field } from 'src/ui/field'
import { Input } from 'src/ui/input'

import { Artist } from '../../../types/graphql'

import ArtistProfileMedia from './ArtistProfileMedia'

dayjs.extend(advancedFormat)

interface ArtistProfileProps {
  artist: Artist
}

type ArtistFormData = {
  name: string
  email: string
  storeUrl: string
}

const UPDATE_ARTIST = gql`
  mutation UpdateArtist($id: UUID!, $input: UpdateArtistInput!) {
    updateArtist(id: $id, input: $input) {
      id
      name
      storeUrl
    }
  }
`

const ArtistProfile = ({ artist }: ArtistProfileProps) => {
  const member = artist.members.find((m) => m) // use the first member (user) for email / phone for now
  const phoneNumber = member?.phone ? parsePhoneNumber(member.phone) : null
  const phoneNumberFormatted = phoneNumber?.formatInternational()

  const [updateArtist] = useMutation(UPDATE_ARTIST)

  const {
    register,
    reset,
    handleSubmit,
    formState: { isDirty, errors },
  } = useForm<ArtistFormData>({
    shouldFocusError: false,
    defaultValues: {
      name: artist.name,
      email: artist.contact?.email || '',
      storeUrl: artist.storeUrl,
    },
  })

  useEffect(() => {
    reset({
      name: artist.name,
      email: artist.contact?.email || '',
      storeUrl: artist.storeUrl,
    })
  }, [artist, reset])

  const onSubmit: SubmitHandler<ArtistFormData> = async (
    data: ArtistFormData
  ) => {
    if (!isDirty) return

    await updateArtist({ variables: { id: artist.id, input: data } })
  }

  return (
    <div className="text-foreground">
      <div className="flex flex-col gap-8 lg:flex-row">
        <div className="w-full shrink-0 lg:max-w-[221px]">
          <p className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground">
            Artist profile
          </p>
          <div className="mt-2">
            <ArtistProfileMedia artist={artist} onSelect={() => undefined} />
          </div>
        </div>

        <form
          className="flex-1"
          onSubmit={handleSubmit(onSubmit)}
          onBlur={handleSubmit(onSubmit)}
        >
          <p className="text-sm text-muted-foreground">
            <span className="font-medium text-foreground">Joined</span>{' '}
            {dayjs(artist.createdAt).format('MMMM Do, YYYY')}
          </p>

          <div className="mt-2">
            <input
              {...register('name', { required: true })}
              autoComplete="off"
              type="text"
              aria-invalid={errors.name ? 'true' : undefined}
              className={cn(
                'w-full border-0 bg-transparent p-0 text-4xl font-semibold tracking-tight outline-none focus:ring-0',
                errors.name && 'text-destructive'
              )}
            />
            {errors.name && (
              <p className="mt-1 text-sm text-destructive">
                A valid artist name is required.
              </p>
            )}
          </div>

          <div className="mt-6 border-b border-border pb-2">
            <span className="text-sm font-medium">
              {PRODUCT.displayName} artist link
            </span>{' '}
            <a
              href={`https://${domain}/${artist.slug}`}
              className="text-sm text-muted-foreground underline"
            >
              https://{domain}/{artist.slug}
            </a>
            <p className="mt-1 text-xs text-muted-foreground">
              Artist link is created at account setup and cannot be changed.
            </p>
          </div>

          <div className="mt-6 space-y-5">
            <Field
              label="Artist website"
              htmlFor="storeUrl"
              hint="This link appears on your Artist Profile. We recommend your website, merch store or Linktree."
              error={errors.storeUrl?.message}
            >
              <Input
                {...register('storeUrl', {
                  setValueAs: (value) => {
                    if (!value?.trim()) return null
                    return value
                  },
                  pattern: {
                    value:
                      /^https?:\/\/(www\.)?[-a-zA-Z0-9@:%._\+~#=]{1,256}\.[a-zA-Z0-9()]{1,6}\b([-a-zA-Z0-9()@:%_\+.~#?&/=]*)$/i,
                    message: 'This must be a valid URL.',
                  },
                })}
                id="storeUrl"
                type="url"
                aria-invalid={errors.storeUrl ? 'true' : undefined}
              />
            </Field>

            <Field
              label="Email"
              htmlFor="email"
              hint="This is private and not shown to fans."
              error={errors.email?.message}
            >
              <Input
                {...register('email', {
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
                aria-invalid={errors.email ? 'true' : undefined}
              />
            </Field>

            <Field
              label="Phone number"
              htmlFor="phone"
              hint="The phone number you use to log in. It can't be changed here — contact support if it changes."
            >
              <Input
                id="phone"
                type="text"
                value={phoneNumberFormatted ?? ''}
                readOnly
                disabled
              />
            </Field>
          </div>
        </form>
      </div>
    </div>
  )
}

export default ArtistProfile
