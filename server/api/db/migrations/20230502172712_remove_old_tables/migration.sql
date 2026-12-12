/*
 Warnings:
 
 - You are about to drop the `app_user` table. If the table is not empty, all the data it contains will be lost.
 - You are about to drop the `artist` table. If the table is not empty, all the data it contains will be lost.
 - You are about to drop the `artist_analytics_summary` table. If the table is not empty, all the data it contains will be lost.
 - You are about to drop the `artist_follow` table. If the table is not empty, all the data it contains will be lost.
 - You are about to drop the `artist_member` table. If the table is not empty, all the data it contains will be lost.
 - You are about to drop the `asset` table. If the table is not empty, all the data it contains will be lost.
 - You are about to drop the `asset_version` table. If the table is not empty, all the data it contains will be lost.
 - You are about to drop the `asset_version_file` table. If the table is not empty, all the data it contains will be lost.
 - You are about to drop the `content` table. If the table is not empty, all the data it contains will be lost.
 - You are about to drop the `email_invite` table. If the table is not empty, all the data it contains will be lost.
 - You are about to drop the `email_preference` table. If the table is not empty, all the data it contains will be lost.
 - You are about to drop the `file` table. If the table is not empty, all the data it contains will be lost.
 - You are about to drop the `image` table. If the table is not empty, all the data it contains will be lost.
 - You are about to drop the `invite_code` table. If the table is not empty, all the data it contains will be lost.
 - You are about to drop the `liner` table. If the table is not empty, all the data it contains will be lost.
 - You are about to drop the `liner_image` table. If the table is not empty, all the data it contains will be lost.
 - You are about to drop the `liner_video` table. If the table is not empty, all the data it contains will be lost.
 - You are about to drop the `location` table. If the table is not empty, all the data it contains will be lost.
 - You are about to drop the `lyric` table. If the table is not empty, all the data it contains will be lost.
 - You are about to drop the `lyric_commentary` table. If the table is not empty, all the data it contains will be lost.
 - You are about to drop the `lyric_version` table. If the table is not empty, all the data it contains will be lost.
 - You are about to drop the `master` table. If the table is not empty, all the data it contains will be lost.
 - You are about to drop the `published_song` table. If the table is not empty, all the data it contains will be lost.
 - You are about to drop the `snapshot` table. If the table is not empty, all the data it contains will be lost.
 - You are about to drop the `social` table. If the table is not empty, all the data it contains will be lost.
 - You are about to drop the `song` table. If the table is not empty, all the data it contains will be lost.
 - You are about to drop the `track` table. If the table is not empty, all the data it contains will be lost.
 - You are about to drop the `video` table. If the table is not empty, all the data it contains will be lost.
 
 */
-- DropForeignKey
ALTER TABLE
  "app_user" DROP CONSTRAINT "app_user_image_id_fkey";

-- DropForeignKey
ALTER TABLE
  "app_user" DROP CONSTRAINT "app_user_location_id_fkey";

-- DropForeignKey
ALTER TABLE
  "artist" DROP CONSTRAINT "artist_image_id_fkey";

-- DropForeignKey
ALTER TABLE
  "artist" DROP CONSTRAINT "artist_location_id_fkey";

-- DropForeignKey
ALTER TABLE
  "artist_analytics_summary" DROP CONSTRAINT "artist_analytics_summary_artist_id_fkey";

-- DropForeignKey
ALTER TABLE
  "artist_follow" DROP CONSTRAINT "artist_follow_artist_id_fkey";

-- DropForeignKey
ALTER TABLE
  "artist_follow" DROP CONSTRAINT "artist_follow_user_id_fkey";

-- DropForeignKey
ALTER TABLE
  "artist_member" DROP CONSTRAINT "artist_member_artist_id_fkey";

-- DropForeignKey
ALTER TABLE
  "artist_member" DROP CONSTRAINT "artist_member_user_id_fkey";

-- DropForeignKey
ALTER TABLE
  "asset" DROP CONSTRAINT "asset_created_by_id_fkey";

-- DropForeignKey
ALTER TABLE
  "asset" DROP CONSTRAINT "asset_song_id_fkey";

-- DropForeignKey
ALTER TABLE
  "asset" DROP CONSTRAINT "asset_updated_by_id_fkey";

-- DropForeignKey
ALTER TABLE
  "asset_version" DROP CONSTRAINT "asset_version_asset_id_fkey";

-- DropForeignKey
ALTER TABLE
  "asset_version_file" DROP CONSTRAINT "asset_version_file_asset_version_id_fkey";

-- DropForeignKey
ALTER TABLE
  "asset_version_file" DROP CONSTRAINT "asset_version_file_file_id_fkey";

-- DropForeignKey
ALTER TABLE
  "content" DROP CONSTRAINT "content_created_by_id_fkey";

-- DropForeignKey
ALTER TABLE
  "content" DROP CONSTRAINT "content_song_id_fkey";

-- DropForeignKey
ALTER TABLE
  "content" DROP CONSTRAINT "content_updated_by_id_fkey";

-- DropForeignKey
ALTER TABLE
  "email_invite" DROP CONSTRAINT "email_invite_artist_id_fkey";

-- DropForeignKey
ALTER TABLE
  "email_invite" DROP CONSTRAINT "email_invite_claimed_by_user_id_fkey";

-- DropForeignKey
ALTER TABLE
  "email_preference" DROP CONSTRAINT "email_preference_user_id_fkey";

-- DropForeignKey
ALTER TABLE
  "file" DROP CONSTRAINT "file_created_by_id_fkey";

-- DropForeignKey
ALTER TABLE
  "file" DROP CONSTRAINT "file_updated_by_id_fkey";

-- DropForeignKey
ALTER TABLE
  "image" DROP CONSTRAINT "image_created_by_id_fkey";

-- DropForeignKey
ALTER TABLE
  "image" DROP CONSTRAINT "image_file_id_fkey";

-- DropForeignKey
ALTER TABLE
  "image" DROP CONSTRAINT "image_updated_by_id_fkey";

-- DropForeignKey
ALTER TABLE
  "invite_code" DROP CONSTRAINT "invite_code_claimed_by_user_id_fkey";

-- DropForeignKey
ALTER TABLE
  "liner" DROP CONSTRAINT "liner_created_by_id_fkey";

-- DropForeignKey
ALTER TABLE
  "liner" DROP CONSTRAINT "liner_song_id_fkey";

-- DropForeignKey
ALTER TABLE
  "liner" DROP CONSTRAINT "liner_updated_by_id_fkey";

-- DropForeignKey
ALTER TABLE
  "liner_image" DROP CONSTRAINT "liner_image_image_id_fkey";

-- DropForeignKey
ALTER TABLE
  "liner_image" DROP CONSTRAINT "liner_image_liner_id_fkey";

-- DropForeignKey
ALTER TABLE
  "liner_video" DROP CONSTRAINT "liner_video_liner_id_fkey";

-- DropForeignKey
ALTER TABLE
  "liner_video" DROP CONSTRAINT "liner_video_video_id_fkey";

-- DropForeignKey
ALTER TABLE
  "lyric" DROP CONSTRAINT "lyric_current_version_id_fkey";

-- DropForeignKey
ALTER TABLE
  "lyric" DROP CONSTRAINT "lyric_song_id_fkey";

-- DropForeignKey
ALTER TABLE
  "lyric_version" DROP CONSTRAINT "lyric_version_created_by_id_fkey";

-- DropForeignKey
ALTER TABLE
  "lyric_version" DROP CONSTRAINT "lyric_version_lyric_id_fkey";

-- DropForeignKey
ALTER TABLE
  "lyric_version" DROP CONSTRAINT "lyric_version_updated_by_id_fkey";

-- DropForeignKey
ALTER TABLE
  "master" DROP CONSTRAINT "master_track_id_fkey";

-- DropForeignKey
ALTER TABLE
  "published_song" DROP CONSTRAINT "published_song_artist_id_fkey";

-- DropForeignKey
ALTER TABLE
  "published_song" DROP CONSTRAINT "published_song_created_by_id_fkey";

-- DropForeignKey
ALTER TABLE
  "published_song" DROP CONSTRAINT "published_song_song_id_fkey";

-- DropForeignKey
ALTER TABLE
  "snapshot" DROP CONSTRAINT "snapshot_song_id_fkey";

-- DropForeignKey
ALTER TABLE
  "social" DROP CONSTRAINT "social_artist_id_fkey";

-- DropForeignKey
ALTER TABLE
  "song" DROP CONSTRAINT "song_artist_id_fkey";

-- DropForeignKey
ALTER TABLE
  "song" DROP CONSTRAINT "song_cover_image_id_fkey";

-- DropForeignKey
ALTER TABLE
  "song" DROP CONSTRAINT "song_updated_by_id_fkey";

-- DropForeignKey
ALTER TABLE
  "track" DROP CONSTRAINT "track_created_by_id_fkey";

-- DropForeignKey
ALTER TABLE
  "track" DROP CONSTRAINT "track_file_id_fkey";

-- DropForeignKey
ALTER TABLE
  "track" DROP CONSTRAINT "track_song_id_fkey";

-- DropForeignKey
ALTER TABLE
  "track" DROP CONSTRAINT "track_updated_by_id_fkey";

-- DropForeignKey
ALTER TABLE
  "video" DROP CONSTRAINT "video_created_by_id_fkey";

-- DropForeignKey
ALTER TABLE
  "video" DROP CONSTRAINT "video_file_id_fkey";

-- DropForeignKey
ALTER TABLE
  "video" DROP CONSTRAINT "video_updated_by_id_fkey";

-- DropTable
DROP TABLE "app_user";

-- DropTable
DROP TABLE "artist";

-- DropTable
DROP TABLE "artist_analytics_summary";

-- DropTable
DROP TABLE "artist_follow";

-- DropTable
DROP TABLE "artist_member";

-- DropTable
DROP TABLE "asset";

-- DropTable
DROP TABLE "asset_version";

-- DropTable
DROP TABLE "asset_version_file";

-- DropTable
DROP TABLE "content";

-- DropTable
DROP TABLE "email_invite";

-- DropTable
DROP TABLE "email_preference";

-- DropTable
DROP TABLE "file";

-- DropTable
DROP TABLE "image";

-- DropTable
DROP TABLE "invite_code";

-- DropTable
DROP TABLE "liner";

-- DropTable
DROP TABLE "liner_image";

-- DropTable
DROP TABLE "liner_video";

-- DropTable
DROP TABLE "location";

-- DropTable
DROP TABLE "lyric";

-- DropTable
DROP TABLE "lyric_commentary";

-- DropTable
DROP TABLE "lyric_version";

-- DropTable
DROP TABLE "master";

-- DropTable
DROP TABLE "published_song";

-- DropTable
DROP TABLE "snapshot";

-- DropTable
DROP TABLE "social";

-- DropTable
DROP TABLE "song";

-- DropTable
DROP TABLE "track";

-- DropTable
DROP TABLE "video";

-- DropEnum
DROP TYPE "EmailInviteStatus";

-- DropEnum
DROP TYPE "MediaOrientation";

-- DropEnum
DROP TYPE "asset_type";

-- DropEnum
DROP TYPE "song_status";

-- DropEnum
DROP TYPE "track_type";

ALTER TABLE
  "RW_DataMigration" RENAME TO "_redwood_data_migration";
