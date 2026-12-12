-- AlterIndex
ALTER INDEX "audio_uploadId_key" RENAME TO "audio_upload_id_key";

-- AlterIndex
ALTER INDEX "image_uploadId_key" RENAME TO "image_upload_id_key";

-- AlterIndex
ALTER INDEX "lyric_section_songId_idx" RENAME TO "lyric_section_song_id_idx";

-- AlterIndex
ALTER INDEX "video_uploadId_key" RENAME TO "video_upload_id_key";


-- AlterTable
ALTER TABLE "audio" RENAME COLUMN "uploadId" TO "upload_id";
ALTER TABLE "audio" RENAME CONSTRAINT "audio_uploadId_fkey" TO "audio_upload_id_fkey";

-- AlterTable
ALTER TABLE "contact" RENAME COLUMN "firstName" TO "first_name";
ALTER TABLE "contact" RENAME COLUMN "lastName" TO "last_name";
ALTER TABLE "contact" RENAME COLUMN "updatedAt" TO "updated_at";

-- AlterTable
ALTER TABLE "image" RENAME COLUMN "uploadId" TO "upload_id";
ALTER TABLE "image" RENAME CONSTRAINT "image_uploadId_fkey" TO "image_upload_id_fkey";

-- AlterTable
ALTER TABLE "lyric_section" RENAME COLUMN "songId" TO "song_id";
ALTER TABLE "lyric_section" RENAME CONSTRAINT "lyric_section_songId_fkey" TO "lyric_section_song_id_fkey";

-- AlterTable
ALTER TABLE "project_feed_event" RENAME COLUMN "eventType" TO "event_type";

-- AlterTable
ALTER TABLE "video" RENAME COLUMN "uploadId" TO "upload_id";
ALTER TABLE "video" RENAME CONSTRAINT "video_uploadId_fkey" TO "video_upload_id_fkey";
