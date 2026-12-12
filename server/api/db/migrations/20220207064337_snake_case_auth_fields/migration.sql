/*
  Warnings:

  - You are about to drop the column `hashedPassword` on the `app_user` table. All the data in the column will be lost.
  - You are about to drop the column `resetToken` on the `app_user` table. All the data in the column will be lost.
  - You are about to drop the column `resetTokenExpiresAt` on the `app_user` table. All the data in the column will be lost.

*/
-- AlterTable
ALTER TABLE "app_user" DROP COLUMN "hashedPassword",
DROP COLUMN "resetToken",
DROP COLUMN "resetTokenExpiresAt",
ADD COLUMN     "hashed_password" TEXT NOT NULL DEFAULT E'',
ADD COLUMN     "reset_token" TEXT,
ADD COLUMN     "reset_token_expires_at" TIMESTAMP(3);
