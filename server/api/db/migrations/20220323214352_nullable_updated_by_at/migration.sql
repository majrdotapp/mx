-- DropForeignKey
ALTER TABLE "file" DROP CONSTRAINT "file_updated_by_id_fkey";

-- DropForeignKey
ALTER TABLE "image" DROP CONSTRAINT "image_updated_by_id_fkey";

-- DropForeignKey
ALTER TABLE "liner" DROP CONSTRAINT "liner_updated_by_id_fkey";

-- DropForeignKey
ALTER TABLE "lyric_version" DROP CONSTRAINT "lyric_version_updated_by_id_fkey";

-- DropForeignKey
ALTER TABLE "video" DROP CONSTRAINT "video_updated_by_id_fkey";

-- AlterTable
ALTER TABLE "app_user" ALTER COLUMN "updated_at" DROP NOT NULL;

-- AlterTable
ALTER TABLE "artist" ALTER COLUMN "updated_at" DROP NOT NULL;

-- AlterTable
ALTER TABLE "file" ALTER COLUMN "updated_at" DROP NOT NULL,
ALTER COLUMN "updated_by_id" DROP NOT NULL;

-- AlterTable
ALTER TABLE "image" ALTER COLUMN "updated_at" DROP NOT NULL,
ALTER COLUMN "updated_by_id" DROP NOT NULL;

-- AlterTable
ALTER TABLE "liner" ALTER COLUMN "updated_at" DROP NOT NULL,
ALTER COLUMN "updated_by_id" DROP NOT NULL;

-- AlterTable
ALTER TABLE "lyric_version" ALTER COLUMN "updated_at" DROP NOT NULL,
ALTER COLUMN "updated_by_id" DROP NOT NULL;

-- AlterTable
ALTER TABLE "song" ALTER COLUMN "updated_at" DROP NOT NULL;

-- AlterTable
ALTER TABLE "video" ALTER COLUMN "updated_at" DROP NOT NULL,
ALTER COLUMN "updated_by_id" DROP NOT NULL;

-- AddForeignKey
ALTER TABLE "lyric_version" ADD CONSTRAINT "lyric_version_updated_by_id_fkey" FOREIGN KEY ("updated_by_id") REFERENCES "app_user"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "file" ADD CONSTRAINT "file_updated_by_id_fkey" FOREIGN KEY ("updated_by_id") REFERENCES "app_user"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "liner" ADD CONSTRAINT "liner_updated_by_id_fkey" FOREIGN KEY ("updated_by_id") REFERENCES "app_user"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "image" ADD CONSTRAINT "image_updated_by_id_fkey" FOREIGN KEY ("updated_by_id") REFERENCES "app_user"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "video" ADD CONSTRAINT "video_updated_by_id_fkey" FOREIGN KEY ("updated_by_id") REFERENCES "app_user"("id") ON DELETE SET NULL ON UPDATE CASCADE;
