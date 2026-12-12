/*
  Warnings:

  - You are about to drop the column `is_admin` on the `app_user` table. All the data in the column will be lost.

*/
-- CreateEnum
CREATE TYPE "user_type" AS ENUM ('FAN', 'ARTIST', 'ADMIN');

-- CreateEnum
CREATE TYPE "EmailInviteStatus" AS ENUM ('ALLOCATED', 'SENT', 'REGISTERED', 'LOGGED_IN');

-- AlterTable
ALTER TABLE "app_user" DROP COLUMN "is_admin",
ADD COLUMN     "email_verified" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "type" "user_type" NOT NULL DEFAULT E'ARTIST';

-- AlterTable
ALTER TABLE "file" ADD COLUMN     "is_public" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "email_invite" (
    "id" SERIAL NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3),
    "deleted_at" TIMESTAMP(3),
    "artist_id" INTEGER,
    "fan_email" TEXT,
    "status" "EmailInviteStatus" NOT NULL DEFAULT E'ALLOCATED',
    "code" TEXT NOT NULL,
    "is_claimed" BOOLEAN NOT NULL DEFAULT false,
    "sent_at" TIMESTAMP(3),
    "claimed_at" TIMESTAMP(3),
    "claimed_by_user_id" INTEGER,

    CONSTRAINT "email_invite_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "email_invite_fan_email_key" ON "email_invite"("fan_email");

-- CreateIndex
CREATE UNIQUE INDEX "email_invite_code_key" ON "email_invite"("code");

-- AddForeignKey
ALTER TABLE "email_invite" ADD CONSTRAINT "email_invite_claimed_by_user_id_fkey" FOREIGN KEY ("claimed_by_user_id") REFERENCES "app_user"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "email_invite" ADD CONSTRAINT "email_invite_artist_id_fkey" FOREIGN KEY ("artist_id") REFERENCES "artist"("id") ON DELETE SET NULL ON UPDATE CASCADE;
