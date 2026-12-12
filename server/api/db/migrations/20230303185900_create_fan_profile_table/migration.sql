-- CreateTable
CREATE TABLE "fan_profile" (
    "user_id" UUID NOT NULL,
    "birthday" DATE,
    "email" TEXT,
    "location" TEXT,

    CONSTRAINT "fan_profile_pkey" PRIMARY KEY ("user_id")
);
