import { useEffect, useState } from 'react'

import { navigate, routes } from '@redwoodjs/router'
import { MetaTags, useMutation } from '@redwoodjs/web'

import ArtistsListCell from 'src/components/ArtistsListCell'
import CommentaryFormCell from 'src/components/CommentaryFormCell'
import LyricsCell from 'src/components/LyricsCell'
import LyricsEditor from 'src/components/LyricsEditor/LyricsEditor'
import NewProjectButton from 'src/components/NewProjectButton'
import PostForm from 'src/components/PostForm'
import PostsList from 'src/components/PostsList/PostsList'
import PostsListCell from 'src/components/PostsListCell'
import ProjectFormCell from 'src/components/ProjectFormCell'
import ProjectMediaTabs from 'src/components/ProjectMediaTabs/ProjectMediaTabs'
import ProjectSelector from 'src/components/ProjectSelector'
import ProjectSetupChecklistCell from 'src/components/ProjectSetupChecklistCell'
import TrackForm from 'src/components/TrackForm'
import TracksList from 'src/components/TracksList/TracksList'
import TracksListCell from 'src/components/TracksListCell'
import Uploader from 'src/components/Uploader'
import UploadForm from 'src/components/UploadForm'

import CommentaryForm from '../../components/CommentaryForm/CommentaryForm'
import ProjectForm from '../../components/ProjectForm/ProjectForm'

const CREATE_POST = gql`
  mutation CreatePost($songSlug: String, $input: CreatePostInput!) {
    createPost(songSlug: $songSlug, input: $input) {
      id
      title
      caption
      takenAt
      price
      tier
      images {
        id
        path
      }
      videos {
        id
        poster {
          id
          path
        }
      }
    }
  }
`

const CREATE_TRACK = gql`
  mutation CreateTrack($songSlug: String, $input: CreateTrackInput!) {
    createTrack(songSlug: $songSlug, input: $input) {
      id
      title
      caption
      sortOrder
      price
      tier
      audio {
        id
        path
        duration
      }
    }
  }
`

// Left rail: project navigation for the current artist. Preserves the old
// auto-select-first-artist behavior that used to live in ArtistSelector (the
// artist switcher itself now lives in the shell sidebar).
const ProjectsRail = ({ artists, artistSlug }) => {
  useEffect(() => {
    if (!artistSlug && artists?.length) {
      navigate(routes.projects_artist({ artistSlug: artists[0].slug }), {
        replace: true,
      })
    }
  }, [artists, artistSlug])

  const songs = artists?.find((a) => a.slug === artistSlug)?.songs ?? []

  return (
    <>
      <NewProjectButton artistSlug={artistSlug} />
      <ProjectSelector projects={songs} />
    </>
  )
}

const ProjectsPage = ({ artistSlug, projectSlug }) => {
  const [selectedUpload, setSelectedUpload] = useState()
  const [selectedPost, setSelectedPost] = useState()
  const [selectedTrack, setSelectedTrack] = useState()
  const [selectedCommentary, setSelectedCommentary] = useState()
  const [activeTabId, setActiveTabId] = useState('posts')

  useEffect(() => {
    switch (activeTabId) {
      case 'posts':
        setSelectedTrack(null)
        setSelectedCommentary(null)
        break
      case 'tracks':
        setSelectedCommentary(null)
        setSelectedPost(null)
        break
      case 'notes':
        setSelectedTrack(null)
        setSelectedCommentary(null)
        break
    }
  }, [activeTabId])

  const selectUpload = (upload) => {
    setActiveTabId('posts')
    setSelectedPost(null)
    setSelectedTrack(null)
    setSelectedUpload(upload)
  }

  const selectCommentary = (commentary) => {
    setActiveTabId('notes')
    setSelectedPost(null)
    setSelectedTrack(null)
    setSelectedUpload(null)
    setSelectedCommentary(commentary)
  }

  const selectTrack = (track) => {
    setActiveTabId('tracks')
    setSelectedCommentary(null)
    setSelectedPost(null)
    setSelectedUpload(null)
    setSelectedTrack(track)
  }

  const selectPost = (post) => {
    setActiveTabId('posts')
    setSelectedCommentary(null)
    setSelectedTrack(null)
    setSelectedUpload(null)
    setSelectedPost(post)
  }

  const [createPost] = useMutation(CREATE_POST, {
    refetchQueries: ['GetPostsQuery'],
    onCompleted(data) {
      setSelectedPost(data.createPost)
    },
  })

  const [createTrack] = useMutation(CREATE_TRACK, {
    refetchQueries: ['GetPostsQuery', 'GetTracksQuery'],
    onCompleted(data) {
      setSelectedTrack(data.createTrack)
    },
  })

  useEffect(() => {
    setSelectedPost(null)
    setSelectedTrack(null)
    setSelectedCommentary(null)
  }, [artistSlug, projectSlug])

  const onUploadFinished = async (upload) => {
    if (!upload) return

    if (
      upload.contentType?.startsWith('image') ||
      upload.contentType?.startsWith('video')
    ) {
      await createPost({
        variables: {
          songSlug: projectSlug,
          input: {
            uploadIds: [upload.id],
          },
        },
      })
    } else if (upload.contentType?.startsWith('audio')) {
      await createTrack({
        variables: {
          songSlug: projectSlug,
          input: {
            title: upload.filename,
            uploadId: upload.id,
          },
        },
      })
    }
  }

  return (
    <>
      <MetaTags title="Projects" description="Projects page" />

      <div className="mx-auto flex w-full max-w-[1400px] flex-col items-stretch gap-6 lg:flex-row lg:items-start">
        <aside className="w-full shrink-0 lg:sticky lg:top-2 lg:w-48">
          <ArtistsListCell>
            {(artists) => (
              <ProjectsRail artists={artists} artistSlug={artistSlug} />
            )}
          </ArtistsListCell>
        </aside>

        <main className="min-w-0 flex-1">
          <div className="sticky top-0 z-10 bg-background pt-2">
            {projectSlug ? (
              <ProjectFormCell slug={projectSlug}>
                {(project) => (
                  <ProjectForm artistSlug={artistSlug} project={project} />
                )}
              </ProjectFormCell>
            ) : null}

            {projectSlug ? (
              <a
                href={`https://getmx.app/${artistSlug}/${projectSlug}`}
                target="_blank"
                rel="noreferrer"
                className="mb-3 inline-block font-mono text-[11px] uppercase tracking-wider text-muted-foreground hover:text-foreground"
              >
                getmx.app/{artistSlug}/{projectSlug} ↗
              </a>
            ) : null}

            <ProjectMediaTabs
              activeTabId={activeTabId}
              onChange={setActiveTabId}
            />
          </div>

          {projectSlug ? (
            <div className="pt-4">
              {activeTabId === 'posts' ? (
                <PostsListCell slug={projectSlug}>
                  {(projectId, posts, uploads) => (
                    <PostsList
                      artistSlug={artistSlug}
                      projectId={projectId}
                      posts={posts}
                      uploads={uploads}
                      onSelect={selectPost}
                      onSelectUpload={selectUpload}
                      selectedPost={selectedPost}
                      selectedUpload={selectedUpload}
                    />
                  )}
                </PostsListCell>
              ) : activeTabId === 'tracks' ? (
                <TracksListCell slug={projectSlug}>
                  {(tracks) => (
                    <TracksList
                      tracks={tracks}
                      onSelect={selectTrack}
                      selectedTrack={selectedTrack}
                    />
                  )}
                </TracksListCell>
              ) : activeTabId === 'notes' ? (
                <LyricsCell slug={projectSlug}>
                  {(song, onUpdate) => (
                    <LyricsEditor
                      song={song}
                      onUpdate={onUpdate}
                      onSelectionChange={selectCommentary}
                    />
                  )}
                </LyricsCell>
              ) : null}
            </div>
          ) : (
            <div className="flex min-h-[40vh] flex-col items-center justify-center gap-2 text-center">
              <p className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground">
                No project selected
              </p>
              <h1 className="text-lg font-medium text-foreground">
                Select a project or create a new one.
              </h1>
            </div>
          )}
        </main>

        <aside className="w-full shrink-0 lg:sticky lg:top-2 lg:w-72 xl:w-80">
          <Uploader onFinished={onUploadFinished}>
            <span className="inline-flex w-full cursor-pointer select-none items-center justify-center bg-primary px-3 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90">
              Add media
            </span>
          </Uploader>

          <p className="mt-2 text-xs text-muted-foreground">
            Supported: mpeg, wav, aiff, m4a, mp3, jpeg, png, webp, heic, mov,
            mp4
          </p>

          <div className="mt-4">
            {selectedPost ? (
              <PostForm
                songSlug={projectSlug}
                post={selectedPost}
                onClose={() => setSelectedPost(null)}
              />
            ) : selectedTrack ? (
              <TrackForm
                songSlug={projectSlug}
                track={selectedTrack}
                onClose={() => setSelectedTrack(null)}
              />
            ) : selectedCommentary ? (
              <CommentaryFormCell slug={projectSlug}>
                {(tracks) => (
                  <CommentaryForm
                    initialValue={selectedCommentary}
                    tracks={tracks}
                    onClose={() => {
                      setSelectedCommentary(null)
                    }}
                  />
                )}
              </CommentaryFormCell>
            ) : selectedUpload ? (
              <UploadForm
                upload={selectedUpload}
                onClose={() => setSelectedUpload(null)}
              />
            ) : projectSlug ? (
              // Nothing is being edited: the rail says what the project still
              // needs, ending in selling. It hides itself once all steps are done.
              <ProjectSetupChecklistCell slug={projectSlug} />
            ) : null}
          </div>
        </aside>
      </div>
    </>
  )
}

export default ProjectsPage
