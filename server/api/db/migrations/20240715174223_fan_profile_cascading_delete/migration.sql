-- DropForeignKey
ALTER TABLE "fan_profile" DROP CONSTRAINT "fan_profile_user_id_fkey";

-- AddForeignKey
ALTER TABLE "fan_profile" ADD CONSTRAINT "fan_profile_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user_"("id") ON DELETE CASCADE ON UPDATE CASCADE;
