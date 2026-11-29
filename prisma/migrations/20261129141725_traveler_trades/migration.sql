-- CreateTable
CREATE TABLE "traveler_trades" (
    "id" SERIAL NOT NULL,
    "game_id" INTEGER NOT NULL,
    "traveler" TEXT NOT NULL,
    "item_id" INTEGER NOT NULL,
    "quantity" INTEGER NOT NULL,
    "skill_id" INTEGER,
    "min_level" INTEGER,
    "needs_quest" BOOLEAN NOT NULL,
    "removed_at" TIMESTAMPTZ(3),
    "last_import_id" INTEGER,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "traveler_trades_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "traveler_trade_costs" (
    "id" SERIAL NOT NULL,
    "traveler_trade_id" INTEGER NOT NULL,
    "item_id" INTEGER NOT NULL,
    "quantity" INTEGER NOT NULL,

    CONSTRAINT "traveler_trade_costs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "traveler_trades_game_id_key" ON "traveler_trades"("game_id");

-- CreateIndex
CREATE INDEX "traveler_trades_item_id_idx" ON "traveler_trades"("item_id");

-- CreateIndex
CREATE INDEX "traveler_trade_costs_traveler_trade_id_idx" ON "traveler_trade_costs"("traveler_trade_id");

-- AddForeignKey
ALTER TABLE "traveler_trades" ADD CONSTRAINT "traveler_trades_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "traveler_trades" ADD CONSTRAINT "traveler_trades_skill_id_fkey" FOREIGN KEY ("skill_id") REFERENCES "skills"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "traveler_trade_costs" ADD CONSTRAINT "traveler_trade_costs_traveler_trade_id_fkey" FOREIGN KEY ("traveler_trade_id") REFERENCES "traveler_trades"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "traveler_trade_costs" ADD CONSTRAINT "traveler_trade_costs_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
