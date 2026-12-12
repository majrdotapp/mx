/*
  Warnings:

  - You are about to drop the column `email` on the `user_` table. All the data in the column will be lost.

*/
-- AlterTable
ALTER TABLE "artist" ADD COLUMN     "active_campaign_contact_id" TEXT;

-- AlterTable
ALTER TABLE "fan_profile" ADD COLUMN     "active_campaign_contact_id" TEXT;

-- AlterTable
ALTER TABLE "user_" DROP COLUMN "email";
