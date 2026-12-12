-- AlterTable
ALTER TABLE "artist" ADD COLUMN     "chartmetric_id" INTEGER,
ADD COLUMN     "spotify_id" TEXT;

-- CreateTable
CREATE TABLE "artist_analytics_summary" (
    "id" SERIAL NOT NULL,
    "chartmetric_id" INTEGER NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "stats" JSONB,

    CONSTRAINT "artist_analytics_summary_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "artist_analytics_summary_chartmetric_id_created_at_idx" ON "artist_analytics_summary"("chartmetric_id", "created_at" DESC);
