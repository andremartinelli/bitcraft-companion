# Rarity calculator: implementation plan

Date: 2026-12-03 · Design: [`2026-12-03-rarity-calculator.md`](2026-12-03-rarity-calculator.md) (approved).

Each step is test first (Vitest), then the code, then `npm run typecheck`.

## What the game data looks like (checked in the dev database)

For each tier of a piece (Woven Shorts):

- **Real pieces:** one item per rarity, with no item list (`Sturdy Woven Shorts` Common 7783, Uncommon 2854, Rare 5704).
- **Boxes:** what a Craft or a Recraft outputs: an item with the same name and an item list that rolls the rarity (`1314` → 70% Common 7783, 30% Uncommon 2854). T1 crafts output the real piece directly.
- **Craft:** one recipe per input rarity: `1 Simple Woven Shorts [Uncommon] + cloth + leather → box [Uncommon]`.
- **Recraft:** `1 piece [r] + N scrap + 1 solvent → box [r]`; none at the tier cap.
- **Scrap:** `1 piece [r] → N scrap`.

## Steps

1. **Ladder model (pure).** `src/services/rarity/ladder.ts`: `buildLadder(rows, tierCount)` turns the queried recipes into a `Ladder`: per tier, the piece name, the real item per rarity, the cap, the up chance of each Craft by input rarity, Scrap yield by rarity, and Recraft cost (scrap, solvents, up chance) by rarity, plus the scrap item. Tests with hand-made rows (Woven Shorts T1–T3), as `rarity_floor.test.ts` does.
2. **Simulation (pure).** `src/services/rarity/simulate.ts`: the design's policy, both strategies, a seeded RNG (mulberry32), a cap on actions per run (a run past it makes the strategy "too unlikely"). Each run returns crafts per tier, Recrafts per tier, Scraps per tier and solvents by item. Tests:
   - no scrap at all, Rare T3 final tier = chains: 4.5% each, 22.2 on average, 51 for 90%;
   - the design's averages for the shorts (Rare T3 both strategies, Epic T4 final), within a tolerance;
   - same seed, same numbers.
3. **Batches (pure).** `src/services/rarity/batches.ts`: chance steps 50/75/90/95/99 up to the chosen one. For each step, the smallest common quantile level whose per-dimension quantiles (crafts per tier, solvents per item) cover the step jointly (share of runs within all of them). Increments between steps. Averages. Test: the measured joint chance of each step is at least the step, steps nest.
4. **Plan state (pure).** `src/services/rarity/plan_state.ts`: crafts per tier → targets (tier T piece × c_T, and the pieces that stay at tier t × c_t − c_{t+1}), solvents as targets, "já tenho" 0 for the ladder's pieces, never scrap. Adding a batch to a state sums by item. How-to and goal text in Portuguese. Tests.
5. **Ladder query.** `src/models/rarity_ladder.ts`: one recursive SQL query for the piece names down to T1, one Prisma query (with `select`, active rows) for their Craft, Recraft and Scrap recipes with the boxes' lists. `searchRarityItems(q)`: items that have a Recraft. Integration test with rows inserted in the test database.
6. **Migration and model.** `plan_rarity_goals` (one per plan, cascade on delete): item, rarity, strategy, chance, starting scrap per item (JSON), batches added. `src/models/plan_rarity_goal.ts`: create it with the plan (in `insertPlan`'s transaction) and add a batch (conditional on the batch count, with the plan state, in one transaction). Integration tests.
7. **Service.** `src/services/rarity/rarity_calculator.ts`: ladder + scrap from `stockTotals(inventoryScope)` + both simulations + raw materials of each strategy at the chosen chance (`calculate`). `createPlan` and `addBatch`. Integration test with the ladder rows.
8. **Validator, actions, page.** `src/validators/rarity.ts` (pt-BR messages), `src/app/(app)/rarity/page.tsx` and `actions.ts` (`createRarityPlan`, `addRarityBatch`), `src/components/rarity/*`: search, rarity and chance, two columns, batches, averages, raw materials, how-to, "Criar plano". Tab "Raridade", link "Calcular raridade" on item pages that have a Recraft, the goal and "Mais um lote" on the plan page.
9. **Check.** typecheck, lint, all tests, `graphify update .`, the page in the browser: Rare Sturdy Woven Shorts and Epic Fine Woven Shorts in both strategies, create a plan, add a batch.

## Builder's calls

- **Runs and caps:** 4,000 runs per strategy, at most 50,000 actions per run; the first run past it makes the strategy "too unlikely" (Mythic step by step). Measured to stay under a second.
- **Server only:** the page and the actions run the same seeded simulation; nothing runs in the browser.
- **Batch quantities:** one common quantile level for every dimension, the smallest whose joint coverage reaches the step (binary search). Dimensions are crafts per tier and solvents per item, the only things the plan buys. Recrafts and Scraps are shown at the same level.
- **Items in the list:** the real Common piece of each tier (what the calculator already makes from one craft).
