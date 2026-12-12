-- CreateTable
CREATE TABLE "product" (
    "id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "name" TEXT NOT NULL,
    "marketing_features" TEXT[],
    "default_price" INTEGER NOT NULL,
    "default_price_id" TEXT NOT NULL,
    "feature_id" TEXT NOT NULL,
    "entitlement_id" TEXT NOT NULL,
    "entitlement_lookup_key" TEXT NOT NULL,
    "recurring_interval" TEXT,

    CONSTRAINT "product_pkey" PRIMARY KEY ("id")
);
