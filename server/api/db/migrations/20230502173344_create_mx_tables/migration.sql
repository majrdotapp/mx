/*
  Warnings:

  - The primary key for the `fan_profile` table will be changed. If it partially fails, the table could be left without primary key constraint.
  - A unique constraint covering the columns `[user_id]` on the table `fan_profile` will be added. If there are existing duplicate values, this will fail.
  - Made the column `updated_at` on table `account_deletion_request` required. This step will fail if there are existing NULL values in that column.

*/
-- CreateEnum
CREATE TYPE "track_type" AS ENUM ('MASTER', 'VOICE_MEMO');

-- CreateEnum
CREATE TYPE "lyric_section_type" AS ENUM ('VERSE', 'CHORUS');

-- CreateEnum
CREATE TYPE "user_role" AS ENUM ('ADMIN', 'ARTIST', 'FAN');

-- AlterTable
ALTER TABLE "_redwood_data_migration" RENAME CONSTRAINT "RW_DataMigration_pkey" TO "_redwood_data_migration_pkey";

-- AlterTable
ALTER TABLE "account_deletion_request" ALTER COLUMN "updated_at" SET NOT NULL;

-- AlterTable
ALTER TABLE "fan_profile" DROP CONSTRAINT "fan_profile_pkey",
ADD COLUMN     "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "deleted_at" TIMESTAMP(3),
ADD COLUMN     "id" UUID NOT NULL DEFAULT gen_random_uuid(),
ADD COLUMN     "updated_at" TIMESTAMP(3),
ADD CONSTRAINT "fan_profile_pkey" PRIMARY KEY ("id");

-- CreateTable
CREATE TABLE "image" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),
    "path" TEXT NOT NULL,
    "aspect_ratio" DOUBLE PRECISION NOT NULL DEFAULT 1.0,

    CONSTRAINT "image_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "video" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),
    "path" TEXT NOT NULL,
    "aspect_ratio" DOUBLE PRECISION NOT NULL DEFAULT 1.0,
    "duration" INTEGER NOT NULL,
    "poster_image_id" UUID NOT NULL,

    CONSTRAINT "video_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "post" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "taken_at" TIMESTAMP(3),
    "deleted_at" TIMESTAMP(3),
    "title" TEXT NOT NULL DEFAULT '',
    "caption" TEXT NOT NULL DEFAULT '',
    "image_id" UUID,
    "video_id" UUID,
    "song_id" UUID NOT NULL,

    CONSTRAINT "post_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audio" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),
    "path" TEXT NOT NULL,
    "duration" INTEGER NOT NULL,

    CONSTRAINT "audio_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "track" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),
    "title" TEXT NOT NULL,
    "caption" TEXT NOT NULL DEFAULT '',
    "type" "track_type" NOT NULL,
    "sort_order" INTEGER,
    "audio_id" UUID NOT NULL,
    "cover_image_id" UUID,
    "song_id" UUID NOT NULL,

    CONSTRAINT "track_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "commentary_audio" (
    "audio_id" UUID NOT NULL,
    "commentary_id" UUID NOT NULL,

    CONSTRAINT "commentary_audio_pkey" PRIMARY KEY ("audio_id","commentary_id")
);

-- CreateTable
CREATE TABLE "commentary" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),
    "start" INTEGER NOT NULL,
    "length" INTEGER NOT NULL,
    "text" TEXT NOT NULL,
    "section_id" UUID NOT NULL,

    CONSTRAINT "commentary_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "lyric_section" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),
    "type" "lyric_section_type" NOT NULL,
    "text" TEXT NOT NULL,
    "sort_order" INTEGER NOT NULL,
    "songId" UUID NOT NULL,

    CONSTRAINT "lyric_section_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "song" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),
    "title" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "cover_image_id" UUID,
    "cover_video_id" UUID,
    "artist_id" UUID NOT NULL,

    CONSTRAINT "song_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "published_song" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3),
    "deleted_at" TIMESTAMP(3),
    "published_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "song_id" UUID NOT NULL,
    "content" JSONB NOT NULL,

    CONSTRAINT "published_song_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "artist" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "cover_image_id" UUID,
    "cover_video_id" UUID,

    CONSTRAINT "artist_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3),
    "deleted_at" TIMESTAMP(3),
    "roles" "user_role",

    CONSTRAINT "user__pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "post_song_id_idx" ON "post"("song_id");

-- CreateIndex
CREATE INDEX "track_song_id_idx" ON "track"("song_id");

-- CreateIndex
CREATE INDEX "lyric_section_songId_idx" ON "lyric_section"("songId");

-- CreateIndex
CREATE UNIQUE INDEX "song_slug_key" ON "song"("slug");

-- CreateIndex
CREATE INDEX "song_artist_id_slug_idx" ON "song"("artist_id", "slug");

-- CreateIndex
CREATE INDEX "published_song_song_id_created_at_idx" ON "published_song"("song_id", "created_at" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "artist_slug_key" ON "artist"("slug");

-- CreateIndex
CREATE INDEX "artist_slug_idx" ON "artist"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "fan_profile_user_id_key" ON "fan_profile"("user_id");

-- AddForeignKey
ALTER TABLE "video" ADD CONSTRAINT "video_poster_image_id_fkey" FOREIGN KEY ("poster_image_id") REFERENCES "image"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "post" ADD CONSTRAINT "post_image_id_fkey" FOREIGN KEY ("image_id") REFERENCES "image"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "post" ADD CONSTRAINT "post_video_id_fkey" FOREIGN KEY ("video_id") REFERENCES "video"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "post" ADD CONSTRAINT "post_song_id_fkey" FOREIGN KEY ("song_id") REFERENCES "song"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "track" ADD CONSTRAINT "track_audio_id_fkey" FOREIGN KEY ("audio_id") REFERENCES "audio"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "track" ADD CONSTRAINT "track_cover_image_id_fkey" FOREIGN KEY ("cover_image_id") REFERENCES "image"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "track" ADD CONSTRAINT "track_song_id_fkey" FOREIGN KEY ("song_id") REFERENCES "song"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "commentary_audio" ADD CONSTRAINT "commentary_audio_audio_id_fkey" FOREIGN KEY ("audio_id") REFERENCES "audio"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "commentary_audio" ADD CONSTRAINT "commentary_audio_commentary_id_fkey" FOREIGN KEY ("commentary_id") REFERENCES "commentary"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "commentary" ADD CONSTRAINT "commentary_section_id_fkey" FOREIGN KEY ("section_id") REFERENCES "lyric_section"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lyric_section" ADD CONSTRAINT "lyric_section_songId_fkey" FOREIGN KEY ("songId") REFERENCES "song"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "song" ADD CONSTRAINT "song_cover_image_id_fkey" FOREIGN KEY ("cover_image_id") REFERENCES "image"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "song" ADD CONSTRAINT "song_cover_video_id_fkey" FOREIGN KEY ("cover_video_id") REFERENCES "video"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "song" ADD CONSTRAINT "song_artist_id_fkey" FOREIGN KEY ("artist_id") REFERENCES "artist"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "published_song" ADD CONSTRAINT "published_song_song_id_fkey" FOREIGN KEY ("song_id") REFERENCES "song"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "artist" ADD CONSTRAINT "artist_cover_image_id_fkey" FOREIGN KEY ("cover_image_id") REFERENCES "image"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "artist" ADD CONSTRAINT "artist_cover_video_id_fkey" FOREIGN KEY ("cover_video_id") REFERENCES "video"("id") ON DELETE SET NULL ON UPDATE CASCADE;
