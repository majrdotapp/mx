-- CreateTable
CREATE TABLE "artist_follower" (
    "artist_id" UUID NOT NULL,
    "fan_profile_id" UUID NOT NULL,
    "assigned_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "artist_follower_pkey" PRIMARY KEY ("artist_id","fan_profile_id")
);

-- AddForeignKey
ALTER TABLE "artist_follower" ADD CONSTRAINT "artist_follower_artist_id_fkey" FOREIGN KEY ("artist_id") REFERENCES "artist"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "artist_follower" ADD CONSTRAINT "artist_follower_fan_profile_id_fkey" FOREIGN KEY ("fan_profile_id") REFERENCES "fan_profile"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
