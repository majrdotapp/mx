#!/bin/sh

set -ex

PRISMA_SCHEMA=/home/node/app/api/db/schema.prisma

# Prefer a local Prisma binary when present. In the production-focused image,
# Prisma CLI may be absent, so fall back to a pinned major that matches the
# existing schema format.
if [ -x ./node_modules/.bin/prisma ]; then
  ./node_modules/.bin/prisma migrate deploy --schema "$PRISMA_SCHEMA"
else
  npx -y prisma@5.2.0 migrate deploy --schema "$PRISMA_SCHEMA"
fi
