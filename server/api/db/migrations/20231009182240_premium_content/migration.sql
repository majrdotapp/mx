-- AlterTable
ALTER TABLE "entitlement" ADD COLUMN     "post_id" UUID,
ADD COLUMN     "track_id" UUID,
ALTER COLUMN "song_id" DROP NOT NULL;

-- AlterTable
ALTER TABLE "post" ADD COLUMN     "price" DECIMAL(10,2),
ADD COLUMN     "tier" "offer_tier" NOT NULL DEFAULT 'FREE';

-- AlterTable
ALTER TABLE "track" ADD COLUMN     "price" DECIMAL(10,2),
ADD COLUMN     "tier" "offer_tier" NOT NULL DEFAULT 'FREE';

-- AlterTable
ALTER TABLE "transaction" ADD COLUMN     "post_id" UUID,
ADD COLUMN     "track_id" UUID;

-- AddForeignKey
ALTER TABLE "entitlement" ADD CONSTRAINT "entitlement_track_id_fkey" FOREIGN KEY ("track_id") REFERENCES "track"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "entitlement" ADD CONSTRAINT "entitlement_post_id_fkey" FOREIGN KEY ("post_id") REFERENCES "post"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transaction" ADD CONSTRAINT "transaction_post_id_fkey" FOREIGN KEY ("post_id") REFERENCES "post"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transaction" ADD CONSTRAINT "transaction_track_id_fkey" FOREIGN KEY ("track_id") REFERENCES "track"("id") ON DELETE CASCADE ON UPDATE CASCADE;
