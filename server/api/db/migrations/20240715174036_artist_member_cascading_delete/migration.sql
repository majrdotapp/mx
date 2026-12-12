-- DropForeignKey
ALTER TABLE "artist_member" DROP CONSTRAINT "artist_member_user_id_fkey";

-- AddForeignKey
ALTER TABLE "artist_member" ADD CONSTRAINT "artist_member_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user_"("id") ON DELETE CASCADE ON UPDATE CASCADE;
