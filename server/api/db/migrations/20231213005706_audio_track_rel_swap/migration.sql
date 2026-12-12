/*
  Warnings:

  - A unique constraint covering the columns `[track_id]` on the table `audio` will be added. If there are existing duplicate values, this will fail.

*/
-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "track_type" ADD VALUE 'DEMO';
ALTER TYPE "track_type" ADD VALUE 'COMMENTARY';

-- AlterTable
ALTER TABLE "audio" ADD COLUMN     "track_id" UUID;

-- CreateIndex
CREATE UNIQUE INDEX "audio_track_id_key" ON "audio"("track_id");

-- AddForeignKey
ALTER TABLE "audio" ADD CONSTRAINT "audio_track_id_fkey" FOREIGN KEY ("track_id") REFERENCES "track"("id") ON DELETE SET NULL ON UPDATE CASCADE;
