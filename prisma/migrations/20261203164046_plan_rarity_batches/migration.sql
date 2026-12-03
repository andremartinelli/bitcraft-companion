-- CreateTable
CREATE TABLE "plan_rarity_batches" (
    "id" SERIAL NOT NULL,
    "plan_id" INTEGER NOT NULL,
    "item_ids" INTEGER[],
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "plan_rarity_batches_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "plan_rarity_batches_plan_id_idx" ON "plan_rarity_batches"("plan_id");

-- AddForeignKey
ALTER TABLE "plan_rarity_batches" ADD CONSTRAINT "plan_rarity_batches_plan_id_fkey" FOREIGN KEY ("plan_id") REFERENCES "plan_rarity_goals"("plan_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Backfill
-- Plans made before this table have batches but no history: one row per batch from 2 up, with the pieces that reached it
INSERT INTO "plan_rarity_batches" ("plan_id", "item_ids")
SELECT p."plan_id", array_agg(p."item_id" ORDER BY p."item_id")
FROM "plan_rarity_pieces" p
JOIN (
  SELECT "plan_id", generate_series(2, max("batches")) AS k
  FROM "plan_rarity_pieces"
  GROUP BY "plan_id"
) ks ON ks."plan_id" = p."plan_id" AND p."batches" >= ks.k
GROUP BY p."plan_id", ks.k
ORDER BY p."plan_id", ks.k;
