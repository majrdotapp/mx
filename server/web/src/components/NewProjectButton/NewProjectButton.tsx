import dayjs from 'dayjs'

import { navigate, routes } from '@redwoodjs/router'
import { useMutation } from '@redwoodjs/web'

import { Button } from 'src/ui/button'

interface NewProjectButtonProps {
  artistSlug: string
}

const CREATE_PROJECT = gql`
  mutation CreateProject($artistSlug: String!, $input: SongInput!) {
    project: createSong(artistSlug: $artistSlug, input: $input) {
      id
      title
      slug
    }
  }
`

const NewProjectButton = ({ artistSlug }: NewProjectButtonProps) => {
  const [createProject] = useMutation(CREATE_PROJECT, {
    refetchQueries: ['FindArtistsListQuery'],
  })

  return (
    <Button
      type="button"
      className="mb-6"
      onClick={async () => {
        await createProject({
          variables: {
            artistSlug,
            input: {
              title: `Untitled ${dayjs().format('YYYY-MM-DD-HH-mm-s')}`,
            },
          },
          onCompleted: ({ project }) => {
            navigate(
              routes.projects_artist_project({
                artistSlug,
                projectSlug: project.slug,
              })
            )
          },
        })
      }}
    >
      New Project
    </Button>
  )
}

export default NewProjectButton
