import { useEffect, useRef } from 'react'

import dayjs from 'dayjs'
import utc from 'dayjs/plugin/utc'
import { useForm, SubmitHandler } from 'react-hook-form'

import { useMutation } from '@redwoodjs/web'

import DeleteTrackButton from 'src/components/DeleteTrackButton'
import SellToggle from 'src/components/SellToggle/SellToggle'
import { classNames } from 'src/lib/util'
import { Field } from 'src/ui/field'
import { Input } from 'src/ui/input'

dayjs.extend(utc)

type TrackFormData = {
  title?: string
  caption?: string
  type?: 'MASTER' | 'DEMO' | 'VOICE_MEMO' | 'COMMENTARY'
  sortOrder?: number
  tier?: 'FREE' | 'PAID'
  price?: string
}

const UPDATE_TRACK = gql`
  mutation UpdateTrack($id: UUID!, $input: UpdateTrackInput!) {
    updateTrack(id: $id, input: $input) {
      id
      title
      caption
      tier
      price
    }
  }
`

interface TrackFormProps {
  songSlug: string
  track: any
  onClose: () => void
}

function TrackForm({ track, onClose }: TrackFormProps) {
  const [updateTrack] = useMutation(UPDATE_TRACK, {
    refetchQueries: ['GetTracksQuery'],
  })

  const {
    register,
    reset,
    handleSubmit,
    formState: { isDirty, errors },
    setValue,
    watch,
  } = useForm<TrackFormData>({
    defaultValues: {
      title: track.title,
      sortOrder: track.sortOrder,
      type: track.type ?? 'MASTER',
      caption: track.caption,
      tier: track.tier,
      price: track.price || null,
    },
  })

  const tier = watch('tier')
  const price = watch('price')
  const hasMountedRef = useRef(false)

  useEffect(() => {
    // Skip the initial mount so merely opening the form never mutates the track.
    // (Previously this fired on mount and persisted `price: null`, which the
    // server coerced to tier FREE — silently wiping a paid track's price.)
    if (!hasMountedRef.current) {
      hasMountedRef.current = true
      return
    }

    // Only auto-persist the switch to FREE (which clears the price). Switching
    // to PAID is persisted by the normal autosave (onSubmit) once the artist
    // enters a price, so we never write a PAID track with a null/unpurchasable
    // price.
    if (tier !== 'PAID') {
      setValue('price', null)
      updateTrack({ variables: { id: track.id, input: { tier, price: null } } })
    }
  }, [tier])

  useEffect(() => {
    if (price !== null) {
      setValue('tier', 'PAID')
    }
  }, [price])

  useEffect(() => {
    reset({
      title: track.title,
      sortOrder: track.sortOrder,
      type: track.type ?? 'MASTER',
      caption: track.caption,
      tier: track.tier,
      price: track.price || null,
    })
  }, [track, reset])

  const onSubmit: SubmitHandler<TrackFormData> = async (
    data: TrackFormData
  ) => {
    if (!isDirty) return

    await updateTrack({ variables: { id: track.id, input: data } })
  }

  return (
    <form
      className="sm:basis-1/3 lg:basis-1/4 2xl:basis-[16%]"
      onSubmit={handleSubmit(onSubmit)}
      onBlur={handleSubmit(onSubmit)}
    >
      <div className="mt-10 grid grid-cols-1 gap-x-6 gap-y-8">
        <Field label="Title" htmlFor="title" error={errors.title?.message}>
          <Input
            id="title"
            {...register('title', {
              required: false,
            })}
            placeholder={track.filename}
          />
        </Field>
        <div>
          <label
            htmlFor="type"
            className="block pb-2 text-sm font-medium leading-6 text-foreground"
          >
            Type
          </label>
          <select
            className="mt-2 block w-full rounded-md border border-border bg-card py-1.5 pl-3 pr-10 text-foreground focus:ring-2 focus:ring-ring sm:text-sm sm:leading-6"
            {...register('type')}
          >
            <option value="MASTER">Track</option>
            <option value="VOICE_MEMO">Voice Memo</option>
            <option value="COMMENTARY">Lyric Commentary</option>
          </select>
        </div>
        <div>
          <label
            htmlFor="sortOrder"
            className="block pb-2 text-sm font-medium leading-6 text-foreground"
          >
            Order
          </label>
          <select
            className="mt-2 block rounded-md border border-border bg-card py-1.5 pl-3 pr-10 text-foreground focus:ring-2 focus:ring-ring sm:text-sm sm:leading-6"
            {...register('sortOrder', {
              required: false,
              setValueAs: (value) => parseInt(value),
            })}
          >
            <option value={1}>1</option>
            <option value={2}>2</option>
            <option value={3}>3</option>
            <option value={4}>4</option>
            <option value={5}>5</option>
            <option value={6}>6</option>
            <option value={7}>7</option>
            <option value={8}>8</option>
            <option value={9}>9</option>
            <option value={10}>10</option>
            <option value={11}>11</option>
            <option value={12}>12</option>
            <option value={13}>13</option>
            <option value={14}>14</option>
            <option value={15}>15</option>
          </select>
        </div>
        <Field
          label="Caption"
          htmlFor="caption"
          error={errors.caption?.message}
        >
          <textarea
            id="caption"
            {...register('caption', {
              required: false,
            })}
            placeholder="Caption"
            rows={5}
            className="block w-full rounded-md border border-border bg-card py-1.5 text-foreground placeholder:text-muted-foreground focus:ring-2 focus:ring-ring sm:text-sm sm:leading-6"
          />
        </Field>

        <SellToggle
          kind="track"
          value={tier === 'PAID'}
          onChange={(value) => setValue('tier', value ? 'PAID' : 'FREE')}
        />

        <div className={classNames(tier !== 'PAID' ? 'hidden' : '')}>
          <label
            htmlFor="price"
            className="block text-sm font-medium leading-6 text-foreground"
          >
            Price
          </label>
          <div className="relative mt-2 rounded-md">
            <div className="pointer-events-none absolute inset-y-0 left-0 z-10 flex items-center pl-3">
              <span className="text-muted-foreground sm:text-sm">$</span>
            </div>
            <Input
              id="price"
              type="text"
              {...register('price')}
              className="pl-7 pr-12"
              placeholder="0.00"
              aria-describedby="price-currency"
            />
            <div className="pointer-events-none absolute inset-y-0 right-0 z-10 flex items-center pr-3">
              <span
                className="text-muted-foreground sm:text-sm"
                id="price-currency"
              >
                USD
              </span>
            </div>
          </div>
        </div>
        <div>
          <DeleteTrackButton track={track} onDelete={onClose} />
        </div>
        <div>
          <span className="text-xs font-light text-muted-foreground">
            ✅ Autosaved
          </span>
        </div>
      </div>
    </form>
  )
}

export default TrackForm
