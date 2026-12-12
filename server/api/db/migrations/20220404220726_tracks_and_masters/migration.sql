-- CreateEnum
CREATE TYPE "track_type" AS ENUM ('VOICE_MEMO', 'VOCALS', 'DEMO', 'MASTER');

-- -- DropForeignKey
-- ALTER TABLE "app_user" DROP CONSTRAINT "app_user_image_file_id_fkey";

-- -- DropForeignKey
-- ALTER TABLE "artist" DROP CONSTRAINT "artist_image_file_id_fkey";

-- CreateTable
CREATE TABLE "track" (
    "id" SERIAL NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3),
    "deleted_at" TIMESTAMP(3),
    "created_by_id" INTEGER NOT NULL,
    "updated_by_id" INTEGER,
    "song_id" INTEGER NOT NULL,
    "type" "track_type" NOT NULL,
    "notes" TEXT,
    "file_id" INTEGER NOT NULL,
    "is_ready" BOOLEAN DEFAULT false,

    CONSTRAINT "track_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "master" (
    "id" SERIAL NOT NULL,
    "title" TEXT NOT NULL,
    "user_owns_copyright" BOOLEAN NOT NULL,
    "user_has_permission_to_use_artist_name" BOOLEAN NOT NULL,
    "genre" TEXT,
    "is_explicit" BOOLEAN NOT NULL,
    "is_previously_released" BOOLEAN NOT NULL,
    "release_date" TIMESTAMP(3),
    "track_id" INTEGER,

    CONSTRAINT "master_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "master_track_id_key" ON "master"("track_id");

-- AddForeignKey
ALTER TABLE "track" ADD CONSTRAINT "track_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "app_user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "track" ADD CONSTRAINT "track_updated_by_id_fkey" FOREIGN KEY ("updated_by_id") REFERENCES "app_user"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "track" ADD CONSTRAINT "track_song_id_fkey" FOREIGN KEY ("song_id") REFERENCES "song"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "track" ADD CONSTRAINT "track_file_id_fkey" FOREIGN KEY ("file_id") REFERENCES "file"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "master" ADD CONSTRAINT "master_track_id_fkey" FOREIGN KEY ("track_id") REFERENCES "track"("id") ON DELETE SET NULL ON UPDATE CASCADE;
