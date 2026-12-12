import { useEffect, useRef } from 'react'

import dayjs from 'dayjs'
import utc from 'dayjs/plugin/utc'
import { useForm, SubmitHandler } from 'react-hook-form'

import { useMutation } from '@redwoodjs/web'

import DeletePostButton from 'src/components/DeletePostButton'
import SellToggle from 'src/components/SellToggle/SellToggle'
import { classNames } from 'src/lib/util'
import { Field } from 'src/ui/field'
import { Input } from 'src/ui/input'
import { Label } from 'src/ui/label'
import { Textarea } from 'src/ui/textarea'

dayjs.extend(utc)

type PostFormData = {
  takenAt?: string
  title?: string
  caption?: string
  tier?: 'FREE' | 'PAID'
  price?: string
}

const UPDATE_POST = gql`
  mutation UpdatePost($id: UUID!, $input: UpdatePostInput!) {
    updatePost(id: $id, input: $input) {
      id
      takenAt
      title
      caption
      tier
      price
    }
  }
`

interface PostFormProps {
  songSlug: string
  post: any
  onClose: () => void
}

function PostForm({ post, onClose }: PostFormProps) {
  const [updatePost] = useMutation(UPDATE_POST)

  const {
    register,
    reset,
    handleSubmit,
    formState: { isDirty, errors },
    setValue,
    watch,
  } = useForm<PostFormData>({
    defaultValues: {
      takenAt: post?.takenAt
        ? dayjs.utc(post?.takenAt).local().format('YYYY-MM-DD')
        : null,
      title: post.title,
      caption: post.caption,
      tier: post.tier,
      price: post.price || null,
    },
  })

  const tier = watch('tier')
  const price = watch('price')
  const hasMountedRef = useRef(false)

  useEffect(() => {
    // Skip the initial mount so merely opening the form never mutates the post.
    // (Previously this fired on mount and persisted `price: null`, which the
    // server coerced to tier FREE — silently wiping a paid post's price.)
    if (!hasMountedRef.current) {
      hasMountedRef.current = true
      return
    }

    // Only auto-persist the switch to FREE (which clears the price). Switching
    // to PAID is persisted by the normal autosave (onSubmit) once the artist
    // enters a price, so we never write a PAID post with a null/unpurchasable
    // price.
    if (tier !== 'PAID') {
      setValue('price', null)
      updatePost({ variables: { id: post.id, input: { tier, price: null } } })
    }
  }, [tier])

  useEffect(() => {
    if (price !== null) {
      setValue('tier', 'PAID')
    }
  }, [price])

  useEffect(() => {
    reset({
      takenAt: post?.takenAt
        ? dayjs.utc(post?.takenAt).local().format('YYYY-MM-DD')
        : null,
      title: post.title,
      caption: post.caption,
      tier: post.tier,
      price: post.price || null,
    })
  }, [post, reset])

  const onSubmit: SubmitHandler<PostFormData> = async (data: PostFormData) => {
    if (!isDirty) return

    await updatePost({ variables: { id: post.id, input: data } })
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
            {...register('title', {
              required: false,
            })}
            id="title"
            placeholder="Title"
          />
        </Field>
        <Field label="Date" htmlFor="takenAt" error={errors.takenAt?.message}>
          <Input
            {...register('takenAt', {
              required: false,
              setValueAs: (value) => {
                if (!value) return

                return dayjs(value).toISOString()
              },
            })}
            id="takenAt"
            placeholder="YYYY-MM-DD"
            type="date"
          />
        </Field>
        <Field
          label="Caption"
          htmlFor="caption"
          error={errors.caption?.message}
        >
          <Textarea
            {...register('caption', {
              required: false,
            })}
            id="caption"
            placeholder="Caption"
            rows={5}
          />
        </Field>
        <SellToggle
          kind="post"
          value={tier === 'PAID'}
          onChange={(value) => setValue('tier', value ? 'PAID' : 'FREE')}
        />

        <div className={classNames(tier !== 'PAID' ? 'hidden' : '')}>
          <Label htmlFor="price">Price</Label>
          <div className="relative mt-2">
            <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3">
              <span className="text-muted-foreground sm:text-sm">$</span>
            </div>
            <Input
              type="text"
              {...register('price')}
              id="price"
              className="pl-7 pr-12"
              placeholder="0.00"
              aria-describedby="price-currency"
            />
            <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center pr-3">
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
          <DeletePostButton post={post} onDelete={onClose} />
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

export default PostForm
