-- CreateTable
CREATE TABLE "artist_member" (
    "id" SERIAL NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3),
    "deleted_at" TIMESTAMP(3),
    "artist_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,

    CONSTRAINT "artist_member_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "artist_member_artist_id_user_id_key" ON "artist_member"("artist_id", "user_id");

-- AddForeignKey
ALTER TABLE "artist_member" ADD CONSTRAINT "artist_member_artist_id_fkey" FOREIGN KEY ("artist_id") REFERENCES "artist"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "artist_member" ADD CONSTRAINT "artist_member_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user_"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
