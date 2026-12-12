-- AlterTable
ALTER TABLE "app_user" ADD COLUMN     "email_opt_in" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "artist" ADD COLUMN     "is_band" BOOLEAN NOT NULL DEFAULT false;
