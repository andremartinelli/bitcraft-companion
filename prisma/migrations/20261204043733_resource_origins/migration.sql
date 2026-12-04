-- CreateEnum
CREATE TYPE "resource_origin_cause" AS ENUM ('depletion', 'growth');

-- CreateTable
CREATE TABLE "resource_origins" (
    "id" SERIAL NOT NULL,
    "resource_id" INTEGER NOT NULL,
    "origin_id" INTEGER NOT NULL,
    "cause" "resource_origin_cause" NOT NULL,
    "chance" DOUBLE PRECISION NOT NULL,

    CONSTRAINT "resource_origins_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "resource_origins_resource_id_origin_id_cause_key" ON "resource_origins"("resource_id", "origin_id", "cause");
