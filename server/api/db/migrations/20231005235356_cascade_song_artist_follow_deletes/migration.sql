-- DropForeignKey
ALTER TABLE "artist_follow" DROP CONSTRAINT "artist_follow_artist_id_fkey";

-- DropForeignKey
ALTER TABLE "artist_follow" DROP CONSTRAINT "artist_follow_fan_profile_id_fkey";

-- DropForeignKey
ALTER TABLE "song_follow" DROP CONSTRAINT "song_follow_fan_profile_id_fkey";

-- DropForeignKey
ALTER TABLE "song_follow" DROP CONSTRAINT "song_follow_song_id_fkey";

-- AddForeignKey
ALTER TABLE "artist_follow" ADD CONSTRAINT "artist_follow_artist_id_fkey" FOREIGN KEY ("artist_id") REFERENCES "artist"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "artist_follow" ADD CONSTRAINT "artist_follow_fan_profile_id_fkey" FOREIGN KEY ("fan_profile_id") REFERENCES "fan_profile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "song_follow" ADD CONSTRAINT "song_follow_song_id_fkey" FOREIGN KEY ("song_id") REFERENCES "song"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "song_follow" ADD CONSTRAINT "song_follow_fan_profile_id_fkey" FOREIGN KEY ("fan_profile_id") REFERENCES "fan_profile"("id") ON DELETE CASCADE ON UPDATE CASCADE;
