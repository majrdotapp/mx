-- CreateEnum
CREATE TYPE "project_feed_event_type" AS ENUM ('CREATE', 'UPDATE');

-- CreateTable
CREATE TABLE "project_feed_event" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "user_id" UUID NOT NULL,
    "artist_id" UUID NOT NULL,
    "song_id" UUID NOT NULL,
    "post_id" UUID,
    "track_id" UUID,
    "eventType" "project_feed_event_type" NOT NULL,

    CONSTRAINT "project_feed_event_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "project_feed_event_artist_id_updated_at_idx" ON "project_feed_event"("artist_id", "updated_at");

-- CreateIndex
CREATE INDEX "project_feed_event_song_id_updated_at_idx" ON "project_feed_event"("song_id", "updated_at");

-- AddForeignKey
ALTER TABLE "project_feed_event" ADD CONSTRAINT "project_feed_event_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user_"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_feed_event" ADD CONSTRAINT "project_feed_event_artist_id_fkey" FOREIGN KEY ("artist_id") REFERENCES "artist"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_feed_event" ADD CONSTRAINT "project_feed_event_song_id_fkey" FOREIGN KEY ("song_id") REFERENCES "song"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_feed_event" ADD CONSTRAINT "project_feed_event_post_id_fkey" FOREIGN KEY ("post_id") REFERENCES "post"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_feed_event" ADD CONSTRAINT "project_feed_event_track_id_fkey" FOREIGN KEY ("track_id") REFERENCES "track"("id") ON DELETE CASCADE ON UPDATE CASCADE;
