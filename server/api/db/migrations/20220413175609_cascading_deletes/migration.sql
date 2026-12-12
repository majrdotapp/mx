-- DropForeignKey
ALTER TABLE "app_user" DROP CONSTRAINT "app_user_image_file_id_fkey";

-- DropForeignKey
ALTER TABLE "artist" DROP CONSTRAINT "artist_image_file_id_fkey";

-- DropForeignKey
ALTER TABLE "asset" DROP CONSTRAINT "asset_song_id_fkey";

-- DropForeignKey
ALTER TABLE "asset_version" DROP CONSTRAINT "asset_version_asset_id_fkey";

-- DropForeignKey
ALTER TABLE "asset_version_file" DROP CONSTRAINT "asset_version_file_asset_version_id_fkey";

-- DropForeignKey
ALTER TABLE "asset_version_file" DROP CONSTRAINT "asset_version_file_file_id_fkey";

-- DropForeignKey
ALTER TABLE "image" DROP CONSTRAINT "image_file_id_fkey";

-- DropForeignKey
ALTER TABLE "liner" DROP CONSTRAINT "liner_song_id_fkey";

-- DropForeignKey
ALTER TABLE "liner_image" DROP CONSTRAINT "liner_image_image_id_fkey";

-- DropForeignKey
ALTER TABLE "liner_image" DROP CONSTRAINT "liner_image_liner_id_fkey";

-- DropForeignKey
ALTER TABLE "liner_video" DROP CONSTRAINT "liner_video_liner_id_fkey";

-- DropForeignKey
ALTER TABLE "liner_video" DROP CONSTRAINT "liner_video_video_id_fkey";

-- DropForeignKey
ALTER TABLE "lyric" DROP CONSTRAINT "lyric_song_id_fkey";

-- DropForeignKey
ALTER TABLE "lyric_version" DROP CONSTRAINT "lyric_version_lyric_id_fkey";

-- DropForeignKey
ALTER TABLE "master" DROP CONSTRAINT "master_track_id_fkey";

-- DropForeignKey
ALTER TABLE "social" DROP CONSTRAINT "social_artist_id_fkey";

-- DropForeignKey
ALTER TABLE "track" DROP CONSTRAINT "track_file_id_fkey";

-- DropForeignKey
ALTER TABLE "track" DROP CONSTRAINT "track_song_id_fkey";

-- DropForeignKey
ALTER TABLE "video" DROP CONSTRAINT "video_file_id_fkey";

-- AddForeignKey
ALTER TABLE "lyric" ADD CONSTRAINT "lyric_song_id_fkey" FOREIGN KEY ("song_id") REFERENCES "song"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lyric_version" ADD CONSTRAINT "lyric_version_lyric_id_fkey" FOREIGN KEY ("lyric_id") REFERENCES "lyric"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "social" ADD CONSTRAINT "social_artist_id_fkey" FOREIGN KEY ("artist_id") REFERENCES "artist"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "liner" ADD CONSTRAINT "liner_song_id_fkey" FOREIGN KEY ("song_id") REFERENCES "song"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "liner_image" ADD CONSTRAINT "liner_image_liner_id_fkey" FOREIGN KEY ("liner_id") REFERENCES "liner"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "liner_image" ADD CONSTRAINT "liner_image_image_id_fkey" FOREIGN KEY ("image_id") REFERENCES "image"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "liner_video" ADD CONSTRAINT "liner_video_liner_id_fkey" FOREIGN KEY ("liner_id") REFERENCES "liner"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "liner_video" ADD CONSTRAINT "liner_video_video_id_fkey" FOREIGN KEY ("video_id") REFERENCES "video"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "image" ADD CONSTRAINT "image_file_id_fkey" FOREIGN KEY ("file_id") REFERENCES "file"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "video" ADD CONSTRAINT "video_file_id_fkey" FOREIGN KEY ("file_id") REFERENCES "file"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "asset" ADD CONSTRAINT "asset_song_id_fkey" FOREIGN KEY ("song_id") REFERENCES "song"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "asset_version" ADD CONSTRAINT "asset_version_asset_id_fkey" FOREIGN KEY ("asset_id") REFERENCES "asset"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "asset_version_file" ADD CONSTRAINT "asset_version_file_file_id_fkey" FOREIGN KEY ("file_id") REFERENCES "file"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "asset_version_file" ADD CONSTRAINT "asset_version_file_asset_version_id_fkey" FOREIGN KEY ("asset_version_id") REFERENCES "asset_version"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "track" ADD CONSTRAINT "track_song_id_fkey" FOREIGN KEY ("song_id") REFERENCES "song"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "track" ADD CONSTRAINT "track_file_id_fkey" FOREIGN KEY ("file_id") REFERENCES "file"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "master" ADD CONSTRAINT "master_track_id_fkey" FOREIGN KEY ("track_id") REFERENCES "track"("id") ON DELETE CASCADE ON UPDATE CASCADE;
