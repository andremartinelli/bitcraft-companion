-- A rarity goal can now hold a set of pieces (a quick plan of rarity): each piece gets its own
-- row with its starting scrap, its batches and whether it already came out.

-- CreateTable
CREATE TABLE "plan_rarity_pieces" (
    "plan_id" INTEGER NOT NULL,
    "item_id" INTEGER NOT NULL,
    "starting_scrap" INTEGER[],
    "batches" INTEGER NOT NULL DEFAULT 1,
    "done" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "plan_rarity_pieces_pkey" PRIMARY KEY ("plan_id","item_id")
);

-- CreateIndex
CREATE INDEX "plan_rarity_pieces_item_id_idx" ON "plan_rarity_pieces"("item_id");

-- AddForeignKey
ALTER TABLE "plan_rarity_pieces" ADD CONSTRAINT "plan_rarity_pieces_plan_id_fkey" FOREIGN KEY ("plan_id") REFERENCES "plan_rarity_goals"("plan_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "plan_rarity_pieces" ADD CONSTRAINT "plan_rarity_pieces_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- The goals made before: their piece moves to the new table
INSERT INTO "plan_rarity_pieces" ("plan_id", "item_id", "starting_scrap", "batches")
SELECT "plan_id", "item_id", "starting_scrap", "batches" FROM "plan_rarity_goals";

-- DropForeignKey
ALTER TABLE "plan_rarity_goals" DROP CONSTRAINT "plan_rarity_goals_item_id_fkey";

-- DropIndex
DROP INDEX "plan_rarity_goals_item_id_idx";

-- AlterTable
ALTER TABLE "plan_rarity_goals" DROP COLUMN "batches",
DROP COLUMN "item_id",
DROP COLUMN "starting_scrap",
ADD COLUMN     "quick_plan" VARCHAR(20),
ADD COLUMN     "quick_plan_style" VARCHAR(20),
ADD COLUMN     "quick_plan_tier" INTEGER;
