#!/usr/bin/env sh
# Makes the local MinIO buckets and the upload webhook. docker-compose.yml runs
# it once, in the miniosetup service. It is safe to run again.

MINIO_ADDRESS=${MINIO_ADDRESS:-http://localhost:9000}

S3_UPLOAD_BUCKET_NAME=${S3_UPLOAD_BUCKET_NAME:-uploads}
S3_MEDIA_BUCKET_PUBLIC=${S3_MEDIA_BUCKET_PUBLIC:-public}
S3_MEDIA_BUCKET_PRIVATE=${S3_MEDIA_BUCKET_PRIVATE:-private}

# Wait until MinIO accepts connections.
until mc alias set local "$MINIO_ADDRESS" "$MINIO_ROOT_USER" "$MINIO_ROOT_PASSWORD" >/dev/null; do
  echo "waiting for minio"
  sleep 1
done

set -e

mc mb -p "local/$S3_UPLOAD_BUCKET_NAME"
mc mb -p "local/$S3_MEDIA_BUCKET_PUBLIC"
mc mb -p "local/$S3_MEDIA_BUCKET_PRIVATE"

# Anyone can read an object in the public bucket if they know its path. Nobody
# can list the bucket anonymously, so the paths stay unknown. (The canned
# "download" policy also allows a list.) Only the encoder writes to it.
cat > /tmp/public-read.json <<POLICY
{"Version":"2012-10-17","Statement":[{"Effect":"Allow","Principal":{"AWS":["*"]},"Action":["s3:GetObject"],"Resource":["arn:aws:s3:::$S3_MEDIA_BUCKET_PUBLIC/*"]}]}
POLICY
mc anonymous set-json /tmp/public-read.json "local/$S3_MEDIA_BUCKET_PUBLIC"

# The API gives each new artist, project, and project post one of these images
# until the artist adds a photo (api/src/services/artists, api/src/services/songs).
# One neutral image serves for all three.
for name in artist project post; do
  mc cp /app/majr/default.webp "local/$S3_MEDIA_BUCKET_PUBLIC/defaults/$name.webp"
done

# The demo pictures and sounds (see server/scripts/demo-media.sh). The demo data in
# api/db/seed/demo.ts points at these paths.
mc cp --recursive /app/majr/demo/ "local/$S3_MEDIA_BUCKET_PUBLIC/demo/"

# Send each new upload to the MX API (api/src/functions/filedrop).
mc event add --ignore-existing --event put "local/$S3_UPLOAD_BUCKET_NAME" arn:minio:sqs:us-west-2:filedrop:webhook
