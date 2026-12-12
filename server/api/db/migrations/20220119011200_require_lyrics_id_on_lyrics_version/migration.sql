/*
  Warnings:

  - Made the column `lyricsId` on table `LyricsVersion` required. This step will fail if there are existing NULL values in that column.

*/
-- DropForeignKey
ALTER TABLE "LyricsVersion" DROP CONSTRAINT "LyricsVersion_lyricsId_fkey";

-- AlterTable
ALTER TABLE "LyricsVersion" ALTER COLUMN "lyricsId" SET NOT NULL;

-- AddForeignKey
ALTER TABLE "LyricsVersion" ADD CONSTRAINT "LyricsVersion_lyricsId_fkey" FOREIGN KEY ("lyricsId") REFERENCES "Lyrics"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
