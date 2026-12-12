-- DropForeignKey
ALTER TABLE "artist_member" DROP CONSTRAINT "artist_member_artist_id_fkey";

-- AddForeignKey
ALTER TABLE "artist_member" ADD CONSTRAINT "artist_member_artist_id_fkey" FOREIGN KEY ("artist_id") REFERENCES "artist"("id") ON DELETE CASCADE ON UPDATE CASCADE;
