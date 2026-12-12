import { useEffect } from 'react'

import dayjs from 'dayjs'
import utc from 'dayjs/plugin/utc'
import { useFieldArray, useForm, SubmitHandler } from 'react-hook-form'

import { Field } from 'src/ui/field'
import { Textarea } from 'src/ui/textarea'

import CommentaryAudioTable from './CommentaryAudioTable'
import DeleteCommentaryButton from './DeleteCommentaryButton'

dayjs.extend(utc)

type CommentaryFormData = {
  text: string
  tracks: { audioId: string; title: string }[]
}

interface CommentaryFormProps {
  initialValue?: CommentaryFormData
  tracks: any
  onClose: () => void
}

function CommentaryForm({
  initialValue,
  tracks,
  onClose,
}: CommentaryFormProps) {
  const {
    control,
    register,
    reset,
    handleSubmit,
    formState: { errors },
  } = useForm<CommentaryFormData>({
    defaultValues: {
      text: '',
      tracks: initialValue?.tracks || [],
    },
  })

  const trackFieldArray = useFieldArray({
    control,
    name: 'tracks',
  })

  const onSubmit: SubmitHandler<CommentaryFormData> = async (
    data: CommentaryFormData
  ) => {
    window.editor?.chain().setCommentary(data).run()
  }

  const onDelete = () => {
    window.editor?.chain().unsetCommentary().run()
    onClose()
  }

  useEffect(() => {
    reset(initialValue)
  }, [initialValue])

  return (
    <form
      className="sm:basis-1/3 lg:basis-1/4 2xl:basis-[16%]"
      onSubmit={handleSubmit(onSubmit)}
      onBlur={handleSubmit(onSubmit)}
    >
      <div className="mt-10 grid grid-cols-1 gap-x-6 gap-y-8">
        <Field label="Commentary" htmlFor="text" error={errors.text?.message}>
          <Textarea
            {...register('text', {
              required: false,
            })}
            id="text"
            rows={5}
          />
        </Field>
        <CommentaryAudioTable
          {...trackFieldArray}
          tracks={tracks}
          onSubmit={handleSubmit(onSubmit)}
        />
        <div>
          <DeleteCommentaryButton onDelete={onDelete} />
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

export default CommentaryForm
