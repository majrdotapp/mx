/*
  Warnings:

  - A unique constraint covering the columns `[uploadId]` on the table `audio` will be added. If there are existing duplicate values, this will fail.
  - A unique constraint covering the columns `[uploadId]` on the table `image` will be added. If there are existing duplicate values, this will fail.
  - A unique constraint covering the columns `[image_id]` on the table `post` will be added. If there are existing duplicate values, this will fail.
  - A unique constraint covering the columns `[video_id]` on the table `post` will be added. If there are existing duplicate values, this will fail.
  - A unique constraint covering the columns `[uploadId]` on the table `video` will be added. If there are existing duplicate values, this will fail.

*/
-- AlterTable
ALTER TABLE "audio" ADD COLUMN     "metadata" JSONB,
ADD COLUMN     "uploadId" UUID;

-- AlterTable
ALTER TABLE "image" ADD COLUMN     "post_id" UUID,
ADD COLUMN     "uploadId" UUID;

-- AlterTable
ALTER TABLE "post" ADD COLUMN     "artist_id" UUID,
ADD COLUMN     "origin" "user_role" NOT NULL DEFAULT 'ARTIST',
ALTER COLUMN "song_id" DROP NOT NULL;

-- AlterTable
ALTER TABLE "upload" ADD COLUMN     "error" TEXT,
ADD COLUMN     "post_id" UUID,
ADD COLUMN     "track_id" UUID;

-- AlterTable
ALTER TABLE "video" ADD COLUMN     "post_id" UUID,
ADD COLUMN     "uploadId" UUID;

-- CreateIndex
CREATE UNIQUE INDEX "audio_uploadId_key" ON "audio"("uploadId");

-- CreateIndex
CREATE UNIQUE INDEX "image_uploadId_key" ON "image"("uploadId");

-- CreateIndex
CREATE INDEX "image_post_id_idx" ON "image"("post_id");

-- CreateIndex
CREATE UNIQUE INDEX "post_image_id_key" ON "post"("image_id");

-- CreateIndex
CREATE UNIQUE INDEX "post_video_id_key" ON "post"("video_id");

-- CreateIndex
CREATE INDEX "upload_track_id_idx" ON "upload"("track_id");

-- CreateIndex
CREATE INDEX "upload_post_id_idx" ON "upload"("post_id");

-- CreateIndex
CREATE UNIQUE INDEX "video_uploadId_key" ON "video"("uploadId");

-- CreateIndex
CREATE INDEX "video_post_id_idx" ON "video"("post_id");

-- AddForeignKey
ALTER TABLE "image" ADD CONSTRAINT "image_uploadId_fkey" FOREIGN KEY ("uploadId") REFERENCES "upload"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "image" ADD CONSTRAINT "image_post_id_fkey" FOREIGN KEY ("post_id") REFERENCES "post"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "video" ADD CONSTRAINT "video_uploadId_fkey" FOREIGN KEY ("uploadId") REFERENCES "upload"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "video" ADD CONSTRAINT "video_post_id_fkey" FOREIGN KEY ("post_id") REFERENCES "post"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "post" ADD CONSTRAINT "post_artist_id_fkey" FOREIGN KEY ("artist_id") REFERENCES "artist"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audio" ADD CONSTRAINT "audio_uploadId_fkey" FOREIGN KEY ("uploadId") REFERENCES "upload"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "upload" ADD CONSTRAINT "upload_post_id_fkey" FOREIGN KEY ("post_id") REFERENCES "post"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "upload" ADD CONSTRAINT "upload_track_id_fkey" FOREIGN KEY ("track_id") REFERENCES "track"("id") ON DELETE CASCADE ON UPDATE CASCADE;
