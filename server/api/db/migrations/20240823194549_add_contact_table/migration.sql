/*
  Warnings:

  - You are about to drop the column `active_campaign_contact_id` on the `artist` table. All the data in the column will be lost.
  - You are about to drop the column `active_campaign_contact_id` on the `fan_profile` table. All the data in the column will be lost.
  - A unique constraint covering the columns `[contact_id]` on the table `artist` will be added. If there are existing duplicate values, this will fail.
  - A unique constraint covering the columns `[contact_id]` on the table `fan_profile` will be added. If there are existing duplicate values, this will fail.

*/
-- CreateEnum
CREATE TYPE "contact_type" AS ENUM ('ARTIST', 'FAN');

-- AlterTable
ALTER TABLE "artist" DROP COLUMN "active_campaign_contact_id",
ADD COLUMN     "contact_id" UUID;

-- AlterTable
ALTER TABLE "fan_profile" DROP COLUMN "active_campaign_contact_id",
ADD COLUMN     "contact_id" UUID;

-- CreateTable
CREATE TABLE "contact" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "firstName" TEXT,
    "lastName" TEXT,
    "company" TEXT,
    "title" TEXT,
    "email" TEXT,
    "phone" TEXT,
    "country" TEXT,
    "street" TEXT,
    "city" TEXT,
    "state" TEXT,
    "zip" TEXT,
    "birthday" DATE,
    "type" "contact_type" NOT NULL,
    "active_campaign_id" TEXT,

    CONSTRAINT "contact_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "artist_contact_id_key" ON "artist"("contact_id");

-- CreateIndex
CREATE UNIQUE INDEX "fan_profile_contact_id_key" ON "fan_profile"("contact_id");

-- AddForeignKey
ALTER TABLE "fan_profile" ADD CONSTRAINT "fan_profile_contact_id_fkey" FOREIGN KEY ("contact_id") REFERENCES "contact"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "artist" ADD CONSTRAINT "artist_contact_id_fkey" FOREIGN KEY ("contact_id") REFERENCES "contact"("id") ON DELETE SET NULL ON UPDATE CASCADE;
