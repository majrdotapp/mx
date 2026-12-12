/*
  Warnings:

  - A unique constraint covering the columns `[place_id]` on the table `location` will be added. If there are existing duplicate values, this will fail.

*/
-- AlterTable
ALTER TABLE "location" ADD COLUMN     "description" TEXT,
ADD COLUMN     "place_id" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "location_place_id_key" ON "location"("place_id");
