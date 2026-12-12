-- One live entitlement per (buyer, item).
--
-- Two concurrent first purchases for the same item could each pass the
-- "do you already own this?" check in createTransactionPaymentIntent, open
-- their own PaymentIntent, and both settle — minting two entitlements for two
-- charges. That check is a read, so no amount of application ordering closes
-- the window; only the database can. These indexes are that constraint.
--
-- They are PARTIAL (`WHERE deleted_at IS NULL`) because entitlements are
-- revoked by soft delete: a refunded buyer's row stays for audit, and they must
-- be able to buy the item again afterwards. Prisma cannot express a partial
-- unique index, so these are managed here in SQL. `@@unique` must NOT be added
-- to the Entitlement model — that would create a TOTAL unique index and
-- permanently block re-purchase after a refund. See the note on the model.

-- Existing duplicates would make the index creation fail. Soft-delete the
-- extras, keeping the earliest grant per (buyer, item): access is granted by
-- ANY live entitlement, so every buyer keeps exactly the access they had.
WITH ranked AS (
  SELECT id,
         row_number() OVER (
           PARTITION BY user_id, song_id
           ORDER BY created_at ASC, id ASC
         ) AS rn
    FROM "entitlement"
   WHERE deleted_at IS NULL AND song_id IS NOT NULL
)
UPDATE "entitlement" e
   SET deleted_at = now()
  FROM ranked
 WHERE e.id = ranked.id AND ranked.rn > 1;

WITH ranked AS (
  SELECT id,
         row_number() OVER (
           PARTITION BY user_id, track_id
           ORDER BY created_at ASC, id ASC
         ) AS rn
    FROM "entitlement"
   WHERE deleted_at IS NULL AND track_id IS NOT NULL
)
UPDATE "entitlement" e
   SET deleted_at = now()
  FROM ranked
 WHERE e.id = ranked.id AND ranked.rn > 1;

WITH ranked AS (
  SELECT id,
         row_number() OVER (
           PARTITION BY user_id, post_id
           ORDER BY created_at ASC, id ASC
         ) AS rn
    FROM "entitlement"
   WHERE deleted_at IS NULL AND post_id IS NOT NULL
)
UPDATE "entitlement" e
   SET deleted_at = now()
  FROM ranked
 WHERE e.id = ranked.id AND ranked.rn > 1;

-- CreateIndex
CREATE UNIQUE INDEX "entitlement_user_song_live_key"
    ON "entitlement" ("user_id", "song_id")
 WHERE "deleted_at" IS NULL AND "song_id" IS NOT NULL;

-- CreateIndex
CREATE UNIQUE INDEX "entitlement_user_track_live_key"
    ON "entitlement" ("user_id", "track_id")
 WHERE "deleted_at" IS NULL AND "track_id" IS NOT NULL;

-- CreateIndex
CREATE UNIQUE INDEX "entitlement_user_post_live_key"
    ON "entitlement" ("user_id", "post_id")
 WHERE "deleted_at" IS NULL AND "post_id" IS NOT NULL;
