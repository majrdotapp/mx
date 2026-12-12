import { useEffect } from 'react'

import { navigate, routes } from '@redwoodjs/router'
import { useParams } from '@redwoodjs/router'

import { classNames } from 'src/lib/util'

import DeleteProjectButton from '../DeleteProjectButton/DeleteProjectButton'

const ProjectSelector = ({ projects }) => {
  const { artistSlug, projectSlug } = useParams()

  useEffect(() => {
    if (!projectSlug && projects.length > 0) {
      navigate(
        routes.projects_artist_project({
          artistSlug,
          projectSlug: projects[0].slug,
        }),
        { replace: true }
      )
    }
  }, [projects, artistSlug, projectSlug])

  return (
    <div className="mt-12">
      {projects.length !== 0 ? (
        <div className="font-mono text-[11px] uppercase leading-6 tracking-wider text-muted-foreground">
          Projects
        </div>
      ) : (
        <div className="text-sm text-muted-foreground">No projects</div>
      )}
      <ul className="-mx-2 mt-2 space-y-1">
        {projects.map((project) => (
          <li
            key={project.slug}
            className={classNames(
              projectSlug === project.slug ? 'bg-muted' : 'hover:bg-muted',
              'group relative'
            )}
          >
            <a
              href={routes.projects_artist_project({
                artistSlug,
                projectSlug: project.slug,
              })}
              className={classNames(
                projectSlug === project.slug
                  ? 'font-medium text-foreground'
                  : 'text-muted-foreground hover:bg-muted hover:text-foreground',
                'flex flex-1 items-center gap-x-1 truncate rounded-md p-1 text-sm font-semibold leading-6'
              )}
            >
              {project.title}
            </a>
            <div className="absolute right-2 top-2 hidden bg-muted group-hover:block">
              <DeleteProjectButton projectId={project.id} />
            </div>
          </li>
        ))}
      </ul>
    </div>
  )
}

export default ProjectSelector
