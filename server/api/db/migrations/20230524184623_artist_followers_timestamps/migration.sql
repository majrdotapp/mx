/*
  Warnings:

  - You are about to drop the column `assigned_at` on the `artist_follower` table. All the data in the column will be lost.

*/
-- AlterTable
ALTER TABLE "artist_follower" DROP COLUMN "assigned_at",
ADD COLUMN     "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "deleted_at" TIMESTAMP(3),
ADD COLUMN     "updated_at" TIMESTAMP(3);
