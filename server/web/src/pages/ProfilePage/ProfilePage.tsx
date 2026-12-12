import { routes } from '@redwoodjs/router'
import { MetaTags } from '@redwoodjs/web'

import ArtistProfile from 'src/components/ArtistProfile/ArtistProfile'
import { useArtist, useRedirectToFirstArtist } from 'src/contexts/ArtistContext'
import { Skeleton } from 'src/ui/skeleton'

const ProfilePage = () => {
  const { artist } = useArtist()
  useRedirectToFirstArtist(routes.profile_artist)

  return (
    <>
      <MetaTags title="Profile" description="Profile page" />

      <div className="mx-auto w-full max-w-4xl">
        <header className="mb-6">
          <p className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground">
            Profile
          </p>
        </header>

        {artist ? (
          <ArtistProfile artist={artist} />
        ) : (
          <Skeleton className="h-96 rounded-none" />
        )}
      </div>
    </>
  )
}

export default ProfilePage
