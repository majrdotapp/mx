-- CreateEnum
CREATE TYPE "SongStatus" AS ENUM ('DRAFT', 'RELEASED');

-- AlterTable
ALTER TABLE "song" ADD COLUMN     "status" "SongStatus" NOT NULL DEFAULT 'RELEASED';

-- AlterTable
ALTER TABLE "song" ADD COLUMN     "released_at" TIMESTAMP(3);
