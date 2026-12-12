-- CreateTable
CREATE TABLE "social" (
    "id" SERIAL NOT NULL,
    "artist_id" INTEGER NOT NULL,
    "discord" TEXT,
    "instagram" TEXT,
    "twitter" TEXT,
    "tiktok" TEXT,

    CONSTRAINT "social_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "social_artist_id_key" ON "social"("artist_id");

-- AddForeignKey
ALTER TABLE "social" ADD CONSTRAINT "social_artist_id_fkey" FOREIGN KEY ("artist_id") REFERENCES "artist"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
