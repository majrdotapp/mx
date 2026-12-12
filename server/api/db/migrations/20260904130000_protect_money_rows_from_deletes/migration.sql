-- Money rows outlive the content they were paid for.
--
-- Transaction and Entitlement pointed at song/track/post with ON DELETE
-- CASCADE, so deleting a song deleted every purchase of it: the revenue
-- disappeared from revenueReport, refunds had nothing left to reconcile
-- against, and buyers lost content they had paid for — silently, from one
-- artist-role click.
--
-- RESTRICT makes that impossible at the level where it can't be forgotten.
-- The delete resolvers now soft-delete (see songs/tracks/posts/artists
-- services), so ordinary deletion is unaffected; this is the floor under them,
-- and it also stops a cascade arriving from a parent — deleting an artist can
-- no longer reach through their songs to the sales.
--
-- Only the content FKs change. Transaction.user and Entitlement.user stay
-- CASCADE: account deletion is a legal obligation, and deleteUser already soft-
-- deletes rather than hard-deleting. Entitlement.transaction stays CASCADE too
-- — an entitlement without its transaction is meaningless.

-- Entitlement
ALTER TABLE "entitlement" DROP CONSTRAINT "entitlement_song_id_fkey";
ALTER TABLE "entitlement" ADD CONSTRAINT "entitlement_song_id_fkey" FOREIGN KEY ("song_id") REFERENCES "song"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "entitlement" DROP CONSTRAINT "entitlement_track_id_fkey";
ALTER TABLE "entitlement" ADD CONSTRAINT "entitlement_track_id_fkey" FOREIGN KEY ("track_id") REFERENCES "track"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "entitlement" DROP CONSTRAINT "entitlement_post_id_fkey";
ALTER TABLE "entitlement" ADD CONSTRAINT "entitlement_post_id_fkey" FOREIGN KEY ("post_id") REFERENCES "post"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Transaction
ALTER TABLE "transaction" DROP CONSTRAINT "transaction_song_id_fkey";
ALTER TABLE "transaction" ADD CONSTRAINT "transaction_song_id_fkey" FOREIGN KEY ("song_id") REFERENCES "song"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "transaction" DROP CONSTRAINT "transaction_track_id_fkey";
ALTER TABLE "transaction" ADD CONSTRAINT "transaction_track_id_fkey" FOREIGN KEY ("track_id") REFERENCES "track"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "transaction" DROP CONSTRAINT "transaction_post_id_fkey";
ALTER TABLE "transaction" ADD CONSTRAINT "transaction_post_id_fkey" FOREIGN KEY ("post_id") REFERENCES "post"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
