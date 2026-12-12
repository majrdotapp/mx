-- CreateEnum
CREATE TYPE "payment_rail" AS ENUM ('STOREKIT', 'STRIPE');

-- AlterTable
ALTER TABLE "transaction" ADD COLUMN     "payment_rail" "payment_rail",
ADD COLUMN     "stripe_fee_cents" INTEGER;
