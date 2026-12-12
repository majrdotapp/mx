-- AlterTable
ALTER TABLE "artist_analytics_summary" ADD COLUMN     "artist_id" INTEGER;

-- AddForeignKey
ALTER TABLE "artist_analytics_summary" ADD CONSTRAINT "artist_analytics_summary_artist_id_fkey" FOREIGN KEY ("artist_id") REFERENCES "artist"("id") ON DELETE SET NULL ON UPDATE CASCADE;
