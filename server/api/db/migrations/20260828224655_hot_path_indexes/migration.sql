-- CreateIndex
CREATE INDEX "artist_updated_at_idx" ON "artist"("updated_at");

-- CreateIndex
CREATE INDEX "commentary_section_id_idx" ON "commentary"("section_id");

-- CreateIndex
CREATE INDEX "post_artist_id_idx" ON "post"("artist_id");

-- CreateIndex
CREATE INDEX "song_status_updated_at_idx" ON "song"("status", "updated_at");

-- CreateIndex
CREATE INDEX "song_updated_at_idx" ON "song"("updated_at");

-- CreateIndex
CREATE INDEX "song_released_at_idx" ON "song"("released_at");

-- CreateIndex
CREATE INDEX "transaction_song_id_idx" ON "transaction"("song_id");

-- CreateIndex
CREATE INDEX "transaction_post_id_idx" ON "transaction"("post_id");

-- CreateIndex
CREATE INDEX "transaction_track_id_idx" ON "transaction"("track_id");

-- CreateIndex
CREATE INDEX "user__phone_idx" ON "user_"("phone");
