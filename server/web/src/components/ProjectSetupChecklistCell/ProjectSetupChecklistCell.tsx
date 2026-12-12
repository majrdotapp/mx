import { Check } from 'lucide-react'

import { Link, routes } from '@redwoodjs/router'
import type { CellSuccessProps } from '@redwoodjs/web'

import { useArtist } from 'src/contexts/ArtistContext'
import { dollars, useSellingTerms } from 'src/lib/earnings'

// adminPosts and adminTracks return READY rows only (the postsBySong and
// tracksBySong loaders), so work still encoding is read from the project's
// uploads instead. Refetched each time the checklist shows, since it is hidden
// while the artist edits the post or track an upload just created.
export const QUERY = gql`
  query GetProjectSetupQuery($slug: String!) {
    project: adminGetSong(slug: $slug) {
      id
      tier
      posts: adminPosts {
        id
        images {
          id
          path
        }
        videos {
          id
        }
      }
      tracks: adminTracks {
        id
      }
      uploads {
        id
        status
        contentType
      }
    }
  }
`

export const beforeQuery = (props) => ({
  variables: props,
  fetchPolicy: 'cache-and-network',
})

// A checklist is a nudge, not a page: it never shows a spinner or an error.
export const Loading = () => null
export const Empty = () => null
export const Failure = () => null

// Every new project starts with a placeholder post whose only image is a stock
// default, so "has a post" alone is always true.
const isPlaceholderPost = (post) =>
  post.videos.length === 0 &&
  post.images.length > 0 &&
  post.images.every((image) => /(^|\/)defaults\//.test(image.path))

// An upload still encoding. Once it finishes it is a READY post or track and is
// counted there, so a finished upload is not counted again here (and a deleted
// post's upload never counts at all).
// An upload the sweeper finds stuck is failed within its SLA, so this cannot
// hold a step open forever.
const ENCODING = ['PENDING', 'UPLOADED', 'PROCESSING']
const isEncoding = (upload, kinds: string[]) =>
  ENCODING.includes(upload.status) &&
  kinds.some((kind) => upload.contentType?.startsWith(`${kind}/`))

type Step = { title: string; done: boolean; hint: React.ReactNode }

export const Success = ({ project }: CellSuccessProps) => {
  const { artist } = useArtist()
  const terms = useSellingTerms()
  const uploads = project.uploads ?? []

  const selling = Boolean(artist?.commerceEnabled) && project.tier === 'PAID'
  const steps: Step[] = [
    {
      title: 'Add your song',
      done:
        project.tracks.length > 0 ||
        uploads.some((upload) => isEncoding(upload, ['audio'])),
      hint: 'Upload the audio with Add media.',
    },
    {
      title: 'Add behind-the-scenes posts',
      done:
        project.posts.some((post) => !isPlaceholderPost(post)) ||
        uploads.some((upload) => isEncoding(upload, ['image', 'video'])),
      hint: 'Photos and videos from making it. Add them with Add media.',
    },
    {
      title: 'Start selling',
      done: selling,
      hint: artist?.commerceEnabled ? (
        'Turn on Sell at the top of this project.'
      ) : (
        <>
          {terms
            ? `Fans pay ${dollars(terms.songPrice)} and you keep ${dollars(
                terms.artistEarningsPerSong
              )} per sale. `
            : null}
          <Link
            className="font-semibold text-foreground underline"
            to={
              artist?.slug
                ? routes.account_artist({
                    artistSlug: artist.slug,
                    tab: 'subscriptions',
                  })
                : routes.account({ tab: 'subscriptions' })
            }
          >
            Start selling
          </Link>
        </>
      ),
    },
  ]

  if (steps.every((step) => step.done)) return null

  return (
    <section
      aria-labelledby="project-setup-title"
      className="rounded-md border border-border p-4"
    >
      <h2 id="project-setup-title" className="text-sm font-semibold">
        Set up this project
      </h2>
      <ol className="mt-3 space-y-3">
        {steps.map((step, index) => (
          <li key={step.title} className="flex gap-3">
            <span
              className={
                step.done
                  ? 'flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground'
                  : 'flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-border text-xs text-muted-foreground'
              }
            >
              {step.done ? (
                <Check className="h-3 w-3" aria-label="Done" />
              ) : (
                <span aria-label={`Step ${index + 1}, not done`}>
                  {index + 1}
                </span>
              )}
            </span>
            <div className="min-w-0">
              <p
                className={
                  step.done
                    ? 'text-sm text-muted-foreground line-through'
                    : 'text-sm font-medium'
                }
              >
                {step.title}
              </p>
              {step.done ? null : (
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {step.hint}
                </p>
              )}
            </div>
          </li>
        ))}
      </ol>
    </section>
  )
}
