import { useState, useEffect } from 'react'

import dayjs from 'dayjs'
import utc from 'dayjs/plugin/utc'
import { useForm, SubmitHandler } from 'react-hook-form'

import { navigate, routes, useParams } from '@redwoodjs/router'
import { useMutation } from '@redwoodjs/web'

import SellToggle from 'src/components/SellToggle/SellToggle'
import Toggle from 'src/components/Toggle'
import { MEDIA_BASE_URL } from 'src/lib/env'
import { classNames } from 'src/lib/util'

dayjs.extend(utc)

type PostFormData = {
  title: string
  tier: 'FREE' | 'PAID'
  price: string
  status: 'DRAFT' | 'RELEASED'
}

// Shared by the cover image and its stand-in so the two cannot drift apart.
const coverClassName =
  'pointer-events-none relative mr-2 block aspect-square h-12 w-12 rounded-md border border-border object-cover'

// Also the <object> fallback: it renders when the cover URL itself fails to load.
const CoverPlaceholder = () => (
  <div className="col flex h-full w-full rounded-md bg-muted text-muted-foreground">
    <svg
      xmlns="http://www.w3.org/2000/svg"
      fill="none"
      viewBox="0 0 24 24"
      strokeWidth={1.5}
      stroke="currentColor"
      className="m-auto h-1/2 w-1/2 "
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M12 9v3.75m9-.75a9 9 0 1 1-18 0 9 9 0 0 1 18 0Zm-9 3.75h.008v.008H12v-.008Z"
      />
    </svg>
  </div>
)

const UPDATE_PROJECT = gql`
  mutation UpdateProject($id: UUID!, $input: UpdateSongInput!) {
    project: updateSong(id: $id, input: $input) {
      id
      title
      slug
      tier
      price
      status
    }
  }
`

interface ProjectFormProps {
  project: any
}

function ProjectForm({ project }: ProjectFormProps) {
  const { artistSlug } = useParams()

  const [isEditingTitle, setIsEditingTitle] = useState(false)
  const [newTitle, setNewTitle] = useState(project.title)

  const [updateProject] = useMutation(UPDATE_PROJECT, {
    onCompleted: ({ project }) => {
      navigate(
        routes.projects_artist_project({
          artistSlug,
          projectSlug: project.slug,
        }),
        { replace: true }
      )
    },
  })

  const { reset, handleSubmit, setValue, watch } = useForm<PostFormData>({
    defaultValues: {
      title: project.title,
      tier: project.tier,
      price: project.price,
      status: project.status,
    },
  })

  const status = watch('status')
  const tier = watch('tier')

  useEffect(() => {
    if (tier !== 'PAID') {
      setValue('price', null)
    }
  }, [tier])

  useEffect(() => {
    reset({
      title: project.title,
      tier: project.tier,
      price: project.price,
      status: project.status,
    })
  }, [project, reset])

  const onSubmit: SubmitHandler<PostFormData> = async (data: PostFormData) => {
    await updateProject({ variables: { id: project.id, input: data } })
  }

  return (
    <form className="my-4" onSubmit={handleSubmit(onSubmit)}>
      <div className="flex w-full flex-col justify-between lg:flex-row">
        <div
          className={classNames(
            isEditingTitle && 'flex-1',
            'flex flex-row justify-between'
          )}
        >
          {isEditingTitle ? (
            <>
              <input
                onChange={(e) => setNewTitle(e.currentTarget.value)}
                value={newTitle}
                placeholder="Title"
                className="flex-1 rounded-md border-border text-3xl font-semibold tracking-tight focus:outline-none focus:ring-0"
              />
              <div className="flex flex-col justify-between">
                <button
                  type="button"
                  onClick={() => {
                    setValue('title', newTitle)
                    setIsEditingTitle(false)
                    handleSubmit(onSubmit)()
                  }}
                  className="text-xs font-semibold text-muted-foreground hover:text-foreground"
                >
                  <svg
                    xmlns="http://www.w3.org/2000/svg"
                    fill="none"
                    viewBox="0 0 24 24"
                    strokeWidth={1.5}
                    stroke="currentColor"
                    className="h-6 w-6"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      d="m4.5 12.75 6 6 9-13.5"
                    />
                  </svg>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setNewTitle(project.title)
                    setIsEditingTitle(false)
                  }}
                  className="text-xs font-semibold text-muted-foreground hover:text-destructive"
                >
                  <svg
                    xmlns="http://www.w3.org/2000/svg"
                    fill="none"
                    viewBox="0 0 24 24"
                    strokeWidth={1.5}
                    stroke="currentColor"
                    className="h-6 w-6"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      d="M6 18 18 6M6 6l12 12"
                    />
                  </svg>
                </button>
              </div>
            </>
          ) : (
            <>
              {project.coverImage ? (
                <object
                  className={coverClassName}
                  data={`${MEDIA_BASE_URL}/${project.coverImage.path}`}
                  type="image/webp"
                >
                  <CoverPlaceholder />
                </object>
              ) : (
                // A project can have no cover at all — `coverImage` is nullable in
                // the SDL and `cover_image_id` is nullable in the database. Reading
                // `.path` off it threw during render, and because ProjectForm sits
                // at the top of every project page the whole page died at the fatal
                // boundary.
                <div className={coverClassName}>
                  <CoverPlaceholder />
                </div>
              )}
              <h1 className="flex-1 text-3xl font-semibold tracking-tight focus:outline-none focus:ring-0">
                {project.title}
              </h1>
              <div className="flex flex-col justify-between">
                <button
                  type="button"
                  onClick={() => setIsEditingTitle(true)}
                  className="-my-2 text-xs font-semibold text-muted-foreground hover:text-foreground"
                >
                  <svg
                    xmlns="http://www.w3.org/2000/svg"
                    fill="none"
                    viewBox="0 0 24 24"
                    strokeWidth={1.5}
                    stroke="currentColor"
                    className="h-5 w-5"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      d="m16.862 4.487 1.687-1.688a1.875 1.875 0 1 1 2.652 2.652L6.832 19.82a4.5 4.5 0 0 1-1.897 1.13l-2.685.8.8-2.685a4.5 4.5 0 0 1 1.13-1.897L16.863 4.487Zm0 0L19.5 7.125"
                    />
                  </svg>
                </button>
              </div>
            </>
          )}
        </div>

        <div
          className={classNames(
            isEditingTitle && 'hidden',
            'max-w-[160px] flex-1 flex-col space-y-2'
          )}
        >
          <Toggle
            value={status === 'RELEASED'}
            onChange={(value) => {
              setValue('status', value ? 'RELEASED' : 'DRAFT')
              handleSubmit(onSubmit)()
            }}
          >
            Release
          </Toggle>

          <div className="flex">
            <SellToggle
              kind="project"
              value={tier === 'PAID'}
              onChange={(value) => {
                setValue('tier', value ? 'PAID' : 'FREE')
                handleSubmit(onSubmit)()
              }}
            />
          </div>
        </div>
      </div>
    </form>
  )
}

export default ProjectForm
