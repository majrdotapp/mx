-- CreateIndex
CREATE INDEX "artist_stripe_customer_id_idx" ON "artist"("stripe_customer_id");

-- CreateIndex
CREATE INDEX "artist_stripe_account_id_idx" ON "artist"("stripe_account_id");
