-- CreateEnum
CREATE TYPE "upload_status" AS ENUM ('PENDING', 'UPLOADED', 'PROCESSING', 'PROCESSED', 'FAILED');

-- CreateTable
CREATE TABLE "upload" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3),
    "deleted_at" TIMESTAMP(3),
    "user_id" UUID,
    "status" "upload_status" NOT NULL DEFAULT 'PENDING',
    "filename" TEXT NOT NULL,
    "file_extension" TEXT NOT NULL,
    "content_type" TEXT NOT NULL,
    "source_path" TEXT NOT NULL DEFAULT '',

    CONSTRAINT "upload_pkey" PRIMARY KEY ("id")
);

-- AddForeignKey
ALTER TABLE "upload" ADD CONSTRAINT "upload_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user_"("id") ON DELETE CASCADE ON UPDATE CASCADE;
