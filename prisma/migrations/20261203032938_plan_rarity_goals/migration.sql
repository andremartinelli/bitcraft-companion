-- CreateEnum
CREATE TYPE "RarityStrategy" AS ENUM ('final', 'ladder');

-- CreateTable
CREATE TABLE "plan_rarity_goals" (
    "plan_id" INTEGER NOT NULL,
    "item_id" INTEGER NOT NULL,
    "rarity" INTEGER NOT NULL,
    "strategy" "RarityStrategy" NOT NULL,
    "chance" INTEGER NOT NULL,
    "starting_scrap" INTEGER[],
    "batches" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "plan_rarity_goals_pkey" PRIMARY KEY ("plan_id")
);

-- CreateIndex
CREATE INDEX "plan_rarity_goals_item_id_idx" ON "plan_rarity_goals"("item_id");

-- AddForeignKey
ALTER TABLE "plan_rarity_goals" ADD CONSTRAINT "plan_rarity_goals_plan_id_fkey" FOREIGN KEY ("plan_id") REFERENCES "plans"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "plan_rarity_goals" ADD CONSTRAINT "plan_rarity_goals_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
