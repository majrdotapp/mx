/*
  Warnings:

  - You are about to drop the column `publish_url` on the `song` table. All the data in the column will be lost.

*/
-- AlterTable
ALTER TABLE "song" DROP COLUMN "publish_url",
ADD COLUMN     "slug" TEXT;
