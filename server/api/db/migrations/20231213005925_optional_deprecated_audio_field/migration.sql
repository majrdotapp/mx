-- DropForeignKey
ALTER TABLE "track" DROP CONSTRAINT "track_audio_id_fkey";

-- AlterTable
ALTER TABLE "track" ALTER COLUMN "audio_id" DROP NOT NULL;

-- AddForeignKey
ALTER TABLE "track" ADD CONSTRAINT "track_audio_id_fkey" FOREIGN KEY ("audio_id") REFERENCES "audio"("id") ON DELETE SET NULL ON UPDATE CASCADE;
