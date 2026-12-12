/*
  Warnings:

  - You are about to drop the column `image_id` on the `post` table. All the data in the column will be lost.
  - You are about to drop the column `video_id` on the `post` table. All the data in the column will be lost.
  - You are about to drop the column `audio_id` on the `track` table. All the data in the column will be lost.

*/
-- CreateEnum
CREATE TYPE "post_status" AS ENUM ('PENDING', 'PROCESSING', 'READY', 'FAILED');

-- CreateEnum
CREATE TYPE "track_status" AS ENUM ('PENDING', 'PROCESSING', 'READY', 'FAILED');

-- DropForeignKey
ALTER TABLE "post" DROP CONSTRAINT "post_image_id_fkey";

-- DropForeignKey
ALTER TABLE "post" DROP CONSTRAINT "post_video_id_fkey";

-- DropForeignKey
ALTER TABLE "track" DROP CONSTRAINT "track_audio_id_fkey";

-- DropIndex
DROP INDEX "post_image_id_key";

-- DropIndex
DROP INDEX "post_video_id_key";

-- AlterTable
ALTER TABLE "post" DROP COLUMN "image_id",
DROP COLUMN "video_id",
ADD COLUMN     "status" "post_status" NOT NULL DEFAULT 'PENDING',
ADD COLUMN     "user_id" UUID;

-- AlterTable
ALTER TABLE "track" DROP COLUMN "audio_id",
ADD COLUMN     "status" "track_status" NOT NULL DEFAULT 'PENDING',
ADD COLUMN     "user_id" UUID;

-- AddForeignKey
ALTER TABLE "post" ADD CONSTRAINT "post_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user_"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "track" ADD CONSTRAINT "track_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user_"("id") ON DELETE CASCADE ON UPDATE CASCADE;
