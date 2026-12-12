-- CreateIndex
CREATE INDEX "artist_analytics_summary_artist_id_created_at_idx" ON "artist_analytics_summary"("artist_id", "created_at" DESC);
