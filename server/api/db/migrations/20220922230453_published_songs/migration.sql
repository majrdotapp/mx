-- CreateTable
CREATE TABLE "published_song" (
    "id" SERIAL NOT NULL,
    "title" TEXT NOT NULL,
    "song_slug" TEXT NOT NULL,
    "artist_slug" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3),
    "deleted_at" TIMESTAMP(3),
    "created_by_id" INTEGER NOT NULL,
    "song_id" INTEGER NOT NULL,
    "artist_id" INTEGER NOT NULL,
    "content" JSONB NOT NULL,
    "image_url" TEXT,

    CONSTRAINT "published_song_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "published_song_song_id_key" ON "published_song"("song_id");

-- CreateIndex
CREATE UNIQUE INDEX "published_song_song_slug_artist_slug_key" ON "published_song"("song_slug", "artist_slug");

-- AddForeignKey
ALTER TABLE "published_song" ADD CONSTRAINT "published_song_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "app_user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "published_song" ADD CONSTRAINT "published_song_artist_id_fkey" FOREIGN KEY ("artist_id") REFERENCES "artist"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "published_song" ADD CONSTRAINT "published_song_song_id_fkey" FOREIGN KEY ("song_id") REFERENCES "song"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
