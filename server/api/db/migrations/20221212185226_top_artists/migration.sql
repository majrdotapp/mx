-- CreateTable
CREATE TABLE "top_artist" (
    "id" SERIAL NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3),
    "deleted_at" TIMESTAMP(3),
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "image" TEXT,
    "votes" INTEGER NOT NULL DEFAULT 0,
    "seeded_votes" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "top_artist_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "top_artist_slug_votes_idx" ON "top_artist"("slug", "votes" DESC);
