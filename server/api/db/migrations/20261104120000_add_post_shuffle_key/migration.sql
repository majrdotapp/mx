-- Postgres evaluates a volatile DEFAULT once PER ROW when it adds a column,
-- so every existing post gets its own random shuffle_key (not one shared
-- value). The add rewrites the table; post is small enough for that to be fast.
-- AlterTable
ALTER TABLE "post" ADD COLUMN     "shuffle_key" DOUBLE PRECISION NOT NULL DEFAULT random();

-- CreateIndex
CREATE INDEX "post_shuffle_key_id_idx" ON "post"("shuffle_key", "id");
