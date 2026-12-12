-- CreateEnum
CREATE TYPE "client_version_rule_kind" AS ENUM ('BLOCKED_VERSION', 'BLOCKED_RANGE', 'MINIMUM');

-- CreateTable
CREATE TABLE "client_version_rule" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3),
    "deleted_at" TIMESTAMP(3),
    "platform" TEXT NOT NULL,
    "kind" "client_version_rule_kind" NOT NULL,
    "version" TEXT,
    "min_version" TEXT,
    "max_version" TEXT,
    "reason" TEXT,

    CONSTRAINT "client_version_rule_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "client_version_rule_platform_idx" ON "client_version_rule"("platform");
