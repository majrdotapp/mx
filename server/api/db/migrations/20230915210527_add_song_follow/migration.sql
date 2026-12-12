-- CreateTable
CREATE TABLE "song_follow" (
  "song_id" UUID NOT NULL,
  "fan_profile_id" UUID NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3),
  "deleted_at" TIMESTAMP(3),
  CONSTRAINT "song_follow_pkey" PRIMARY KEY ("song_id", "fan_profile_id")
);

-- AddForeignKey
ALTER TABLE
  "song_follow"
ADD
  CONSTRAINT "song_follow_song_id_fkey" FOREIGN KEY ("song_id") REFERENCES "song"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE
  "song_follow"
ADD
  CONSTRAINT "song_follow_fan_profile_id_fkey" FOREIGN KEY ("fan_profile_id") REFERENCES "fan_profile"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
