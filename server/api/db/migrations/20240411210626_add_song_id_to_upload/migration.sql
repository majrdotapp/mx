-- AlterTable
ALTER TABLE "upload" ADD COLUMN     "song_id" UUID;

-- AddForeignKey
ALTER TABLE "upload" ADD CONSTRAINT "upload_song_id_fkey" FOREIGN KEY ("song_id") REFERENCES "song"("id") ON DELETE CASCADE ON UPDATE CASCADE;
