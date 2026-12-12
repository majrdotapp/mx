-- DropForeignKey
ALTER TABLE "Lyrics" DROP CONSTRAINT "Lyrics_currentVersionId_fkey";

-- AlterTable
ALTER TABLE "Lyrics" ALTER COLUMN "currentVersionId" DROP NOT NULL;

-- AddForeignKey
ALTER TABLE "Lyrics" ADD CONSTRAINT "Lyrics_currentVersionId_fkey" FOREIGN KEY ("currentVersionId") REFERENCES "LyricsVersion"("id") ON DELETE SET NULL ON UPDATE CASCADE;
