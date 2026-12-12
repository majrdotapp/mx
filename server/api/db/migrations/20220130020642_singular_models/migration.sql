ALTER TABLE app_user RENAME COLUMN image_media_id TO image_file_id;
ALTER TABLE artist RENAME COLUMN image_media_id TO image_file_id;
ALTER TABLE asset_version_media RENAME COLUMN media_id TO file_id;
ALTER TABLE lyrics_version RENAME COLUMN lyrics_id TO lyric_id;

ALTER TABLE app_user RENAME CONSTRAINT "app_user_image_media_id_fkey" TO "app_user_image_file_id_fkey";
ALTER TABLE artist RENAME CONSTRAINT "artist_image_media_id_fkey" TO "artist_image_file_id_fkey";
ALTER TABLE asset_version_media RENAME CONSTRAINT "asset_version_media_asset_version_id_fkey" TO "asset_version_file_asset_version_id_fkey";
-- ALTER TABLE asset_version_media RENAME CONSTRAINT "asset_version_media_media_id_fkey" TO "asset_version_file_file_id_fkey";
ALTER TABLE lyrics RENAME CONSTRAINT "lyrics_current_version_id_fkey" TO "lyric_current_version_id_fkey";
ALTER TABLE lyrics RENAME CONSTRAINT "lyrics_song_id_fkey" TO "lyric_song_id_fkey";
ALTER TABLE lyrics RENAME CONSTRAINT "lyrics_pkey" TO "lyric_pkey";
ALTER TABLE lyrics_version RENAME CONSTRAINT "lyrics_version_created_by_id_fkey" TO "lyric_version_created_by_id_fkey";

-- ALTER TABLE lyrics_version RENAME CONSTRAINT "lyrics_version_lyrics_id_fkey" TO "lyric_version_lyric_id_fkey";
ALTER TABLE lyrics_version RENAME CONSTRAINT "lyrics_version_updated_by_id_fkey" TO "lyric_version_updated_by_id_fkey";
ALTER TABLE media RENAME CONSTRAINT "media_created_by_id_fkey" TO "file_created_by_id_fkey";
ALTER TABLE media RENAME CONSTRAINT "media_updated_by_id_fkey" TO "file_updated_by_id_fkey";
ALTER TABLE media RENAME CONSTRAINT "media_pkey" TO "file_pkey";

ALTER TABLE asset_version_media RENAME TO asset_version_file;
ALTER TABLE lyrics RENAME TO lyric;
ALTER TABLE lyrics_version RENAME TO lyric_version;
ALTER TABLE media RENAME TO file;


ALTER TABLE "artist_follow" DROP CONSTRAINT "artist_follow_pkey",
ADD COLUMN     "id" SERIAL NOT NULL,
ADD CONSTRAINT "artist_follow_pkey" PRIMARY KEY ("id");

-- AlterTable
ALTER TABLE "artist_member" DROP CONSTRAINT "artist_member_pkey",
ADD COLUMN     "id" SERIAL NOT NULL,
ADD CONSTRAINT "artist_member_pkey" PRIMARY KEY ("id");

-- CreateIndex
CREATE UNIQUE INDEX "lyric_song_id_key" ON "lyric"("song_id");

ALTER TABLE "asset_version_file" DROP CONSTRAINT "asset_version_media_media_id_fkey";
ALTER TABLE "asset_version_file" ADD CONSTRAINT "asset_version_file_file_id_fkey" FOREIGN KEY ("file_id") REFERENCES "file"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "lyric_version" DROP CONSTRAINT "lyrics_version_lyrics_id_fkey";
ALTER TABLE "lyric_version" ADD CONSTRAINT "lyric_version_lyric_id_fkey" FOREIGN KEY ("lyric_id") REFERENCES "lyric"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


ALTER TABLE "asset_version_file" DROP CONSTRAINT "asset_version_media_pkey",
ADD COLUMN     "id" SERIAL NOT NULL,
ADD CONSTRAINT "asset_version_file_pkey" PRIMARY KEY ("id");

ALTER TABLE "lyric_version" RENAME CONSTRAINT "lyrics_version_pkey" TO "lyric_version_pkey";
