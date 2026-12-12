-- AlterTable
ALTER TABLE "app_user" ALTER COLUMN "username" SET DATA TYPE TEXT,
ALTER COLUMN "phone" SET DATA TYPE TEXT,
ALTER COLUMN "email" SET DATA TYPE TEXT;

-- CreateTable
CREATE TABLE "email_preference" (
    "id" SERIAL NOT NULL,
    "user_id" INTEGER NOT NULL,
    "digest" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "email_preference_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "email_preference_user_id_key" ON "email_preference"("user_id");

-- AddForeignKey
ALTER TABLE "email_preference" ADD CONSTRAINT "email_preference_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "app_user"("id") ON DELETE CASCADE ON UPDATE CASCADE;
