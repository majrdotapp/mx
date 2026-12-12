ALTER TABLE
  "artist_follower" RENAME TO "artist_follow";

-- AlterTable
ALTER TABLE
  "artist_follow" RENAME CONSTRAINT "artist_follower_pkey" TO "artist_follow_pkey";

-- RenameForeignKey
ALTER TABLE
  "artist_follow" RENAME CONSTRAINT "artist_follower_artist_id_fkey" TO "artist_follow_artist_id_fkey";

-- RenameForeignKey
ALTER TABLE
  "artist_follow" RENAME CONSTRAINT "artist_follower_fan_profile_id_fkey" TO "artist_follow_fan_profile_id_fkey";
