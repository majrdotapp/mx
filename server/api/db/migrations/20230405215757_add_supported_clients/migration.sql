-- CreateTable
CREATE TABLE "supported_client" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3),
    "deleted_at" TIMESTAMP(3),
    "endpoint" TEXT NOT NULL,
    "version" TEXT NOT NULL,

    CONSTRAINT "supported_client_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "supported_client_endpoint_idx" ON "supported_client"("endpoint");

-- CreateIndex
CREATE UNIQUE INDEX "supported_client_endpoint_version_key" ON "supported_client"("endpoint", "version");
