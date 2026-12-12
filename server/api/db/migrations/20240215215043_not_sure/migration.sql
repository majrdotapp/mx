/*
  Warnings:

  - You are about to drop the `published_song` table. If the table is not empty, all the data it contains will be lost.

*/
-- DropForeignKey
ALTER TABLE "published_song" DROP CONSTRAINT "published_song_song_id_fkey";

-- DropTable
DROP TABLE "published_song";
