# Rarity calculator: design

Date: 2026-12-03 · Status: **draft, waiting for the owner's approval**.

## Intent

A player wants an equipment piece at a given rarity (for example a **Rare Sturdy Woven Shorts**) and asks: *how much do I have to make to get it, with a chance I choose?* The game rolls the rarity at random, so the answer is a quantity tied to a chance, not an exact number. The app already plans exact quantities (calculator and plans), but it treats every rarity of a piece as the same item (`rarityFloor` in `src/services/calculator/recipe_graph.ts`). This feature adds the part that depends on luck and hands the exact part to the existing plan.

## How rarity works in the game data

Checked on 2026-12-02 in the BitCraft_GameData tables (`crafting_recipe_desc`, `item_list_desc`, `item_desc`, `traveler_trade_order_desc`). The rules are the same for clothing, armor, tools and weapons.

- **Each rarity is its own item row** (same `name` and `tag`, different `rarity`). Crafting outputs a "box" item whose item list rolls the rarity.
- **The rarity comes from the previous tier's piece.** Crafting tier T from a tier T-1 piece of rarity X rolls X or X+1, never lower and never two steps up:

  | Input rarity | Goes up | Stays |
  |---|---|---|
  | Common | 30% → Uncommon | 70% |
  | Uncommon | 15% → Rare | 85% |
  | Rare | 7.5% → Epic | 92.5% |
  | Epic | 3.75% → Legendary | 96.25% |
  | Legendary | 1.875% → Mythic | 98.125% |
  | Mythic | | 100% |

  The tier 1 piece has no roll (always Common).
- **Rarity cap per tier:** T2 up to Uncommon, T3 up to Rare, T4 up to Epic, T5 up to Legendary, T6 and above up to Mythic. A Rare Sturdy Woven Shorts (T3) needs an Uncommon Simple Woven Shorts (T2) as input.
- **Recraft** (verb `Recraft`, Scrap Bench, Smithing 1): rolls the same piece again with the same table. It costs tier scrap plus Reforging Solvent of the tier (2 for Legendary). **A failed Recraft does not lose the piece**: it comes back at the same rarity and can be rolled again. There is no Recraft for a rarity that would pass the tier cap (no Recraft of a Rare T3).
- **Scrap** (verb `Scrap`, same bench): turns a piece into tier scrap. There is one scrap per tier and category: `<Tier> Armor Scrap` (armor and clothing), `<Tier> Tool Scrap`, `<Tier> Weapon Scrap`. Yields and Recraft costs depend on the piece, for example:
  - Woven Shorts: Scrap 3 / 9 / 45 / 150 / 450 / 1500 (Common to Mythic), Recraft 9 / 15 / 45 / 90 / 150 + 2 solvents;
  - tools: Scrap 1 / 3 / 15 / 50 / 150 / 500, Recraft 3 / 5 / 15 / 30 / 50.

  Always read the numbers from the data, never from this table.
- **Scrap only comes from Scrap.** No other recipe, gathering or shop gives it.
- **Reforging Solvent** = the tier's Chemical Catalyst + Reforging Stabilizer (bought for 75 Hex Coin from Rumbagh). The T3 one is named "Infused Reforging Solvent". The calculator already plans both.
- No data changes these chances by character level or stats.

## Decisions by the owner (2026-12-03)

1. **Chance means confidence:** "how much to make to have X% chance of getting at least one". The page also shows the average. 100% does not exist (luck always remains): the options go up to 99%.
2. **Batches with scrap:** the player makes a batch. If the rarity doesn't come out, failures become scrap and rerolls, and if that also fails, another batch.
3. **Where:** a new tab plus a "Criar plano" button that creates a normal plan (option A below).
4. **Two strategies side by side**, each with its raw materials, and the player picks (below).
5. **The plan gets only batch 1.** A "Mais um lote" button adds the next batch to the same plan.
6. **Batches are chance steps:** batch 1 reaches 50%, then 75%, 90%, 95% and 99%, up to the chosen chance (not a count the player types).
7. **The scrap the player already has counts,** and the number is frozen in the plan when it is created.

## Approaches considered (placement)

| Option | What the player sees | Trade-off |
|---|---|---|
| **A. New "Raridade" tab + "Criar plano"** (chosen) | Pick item, rarity, chance; see each tier's crafts, Recrafts, Scraps and chance; create a plan with the quantities | The probability lives in its own service; the plan stays exact and reuses materials, inventory, professions and sharing |
| B. Inside the plan and the calculator | A plan target gets rarity and chance; the Steps show Recraft and Scrap | Changes the recipe graph that collapses rarities for every plan; high risk |
| C. Only on the item page | A table of chances, no plan | Doesn't tell the player what to make |

## Goals

- For any equipment item and target rarity the item can reach: how much to craft, Recraft and Scrap, per tier, for each chance step, under each of the two strategies.
- Raw materials per strategy, so the player sees which one is cheaper for them.
- Create a plan with batch 1; add the next batch later.

## Non-goals (v1)

- Starting from a piece the player already has (for example an Uncommon Simple Woven Shorts in a chest). *Proposal by Claude, not yet confirmed by the owner.*
- An "optimal" strategy that weighs material costs: the app has no prices.
- Recraft and Scrap lines inside the plan's Steps.

## Anti-goals

- Never show or imply 100%.
- Never let the planner "make" scrap by crafting pieces just to scrap them (scrap comes from the failures).
- Never change how existing plans and the calculator count rarities.

## The two strategies

Both follow the same two rules, so the player can repeat them at the bench:

- **Keep one piece, scrap the rest.** At a tier, keep the best piece below the rarity needed there and scrap every other failure. When the scrap pays a Recraft of the kept piece, roll it. A better piece replaces the kept one, which goes to scrap.
- **Stop as soon as the target comes out.**

The strategies differ in what goes up a tier:

1. **"Só no tier final"** (only at the final tier): every piece goes up, whatever its rarity, from T1 to the target tier. Keeping, scrapping and Recraft happen only at the target tier.
2. **"Degrau por degrau"** (step by step): at each tier below the target, the needed rarity is the lowest of the target and the tier cap. Only pieces at that rarity go up. The others are kept or scrapped, and Recraft happens at that tier.

Average results for Woven Shorts (simulated, 5,000 to 40,000 runs):

| Target | Strategy | Crafts per tier (T1, T2, T3...) | Recrafts per tier (T2, T3...) |
|---|---|---|---|
| Rare T3 | final | 11, 11, 11 | 0, 3.4 |
| Rare T3 | step by step | 14, 14, 5 | 2.5, 1.7 |
| Rare T5 | final | 4.4 at each tier | 1 at T5 |
| Rare T5 | step by step | 14, 14, 5, 1, 1 | 2.5, 1.7 |
| Epic T4 | final | 53 at each tier | 13 at T4 |
| Epic T4 | step by step | 94, 94, 34, 7 | 20, 15, 6 |
| Mythic T6 | final | 439 at each tier | 74 at T6 |
| Mythic T6 | step by step | 13,289, ..., 14 | thousands |

Step by step only saves top-tier crafts when the target rarity is the highest one the tier allows (Rare at T3). For higher rarities the final-tier strategy needs far fewer crafts in total. This is why the page shows both, with their raw materials.

## The page

Route `/rarity`, tab "Raridade" in the top nav (`src/components/layout/app_shell.tsx`), and a "Calcular raridade" link next to "Calcular custo" on equipment item pages (`src/components/items/item_details.tsx`).

```
Raridade
Item [Sturdy Woven Shorts]  Raridade [Rare]  Chance [90%]
                            (you have 0 Sturdy Armor Scrap)

             Só no tier final        Degrau por degrau
Lote 1 (50%) 8 Rough, 8 Simple,      11 Rough, 11 Simple,
             8 Sturdy                até 4 Sturdy
             Recraft T3: até 2       Recraft T2: até 2, T3: até 1
Lote 2 (75%) +...                    +...
Lote 3 (90%) +...  ✅                +...  ✅
Média        11 cadeias              14 Simple, 5 Sturdy
Materiais    [raw materials]         [raw materials]
             [Criar plano]           [Criar plano]

How to do it: 1. Fabrique ... 2. Guarde 1 ..., desmanche ... 3. Recraft ...
```

(The numbers in the sketch are only illustrative.)

- **Inputs:** item (search like the calculator's `ItemPicker`), target rarity (only rarities the item's tier allows, above Common), chance (50 / 75 / 90 / 95 / 99%, default 90%).
- **Batches are chance steps** (decision 6): batch 1 reaches 50%, then 75%, 90%, 95% and 99%, up to the chosen chance.
- **Each batch shows** crafts per tier, Recrafts per tier with their scrap and solvents, Scraps, and the cumulative chance.
- **Raw materials** for each strategy come from the existing calculator (`calculate`) fed with the strategy's targets (see "Plan").
- **A short how-to** in Portuguese describes the strategy's rules for the chosen item.
- **Too unlikely:** when a strategy needs more than a set number of crafts (Mythic step by step, for example), the column says so instead of a number.
- **Scrap the player already has counts first** (decision 7): the scrap of each tier of the ladder, read with `stockTotals` over the account's inventory scope outside a plan (`inventoryScope(userId)`: the character and its counted claims). The page says how much it used ("considerando 120 Sturdy Armor Scrap que você tem"), runs the usual inventory sync (`SyncControls`, `inventoryFreshness`) and shows `NoCharacterNotice` without a character (then the starting scrap is 0).

## Simulation

- **A pure module** in `src/services/rarity/` simulates a strategy for a "ladder": the item at each tier from T1 to the target, the up chance of each craft and Recraft by input rarity, the scrap yield and Recraft cost (scrap and solvents) by rarity, and the starting scrap.
- **Deterministic:** a fixed seed, so the page and the action that creates the plan get the same numbers.
- **Bounded:** a cap on runs and on steps per run, so the page answers quickly on Vercel. Past the cap, the strategy is "too unlikely".
- **The chance of a batch is joint.** It must be the share of runs that finish within *all* the quantities of the batches up to it, measured by the simulation. Separate per-column percentiles are not joint and overstate the chance.
- **Tests** (Vitest, unit, no database):
  - the no-scrap case against the closed form (Rare T3 by chains: 4.5% per chain, 22.2 on average, 51 for 90%);
  - the ladder built from hand-made rows, as `tests/unit/calculator/rarity_floor.test.ts` does for the graph.

## Data

- **The recipe graph and its snapshot do not keep item-list probabilities.** They fold them into expected yields. Read the ladder with its own small query: the target item's crafting recipe, its input piece of the same tag in the tier below, walking down to T1; the box item lists (probabilities per rarity); and the `Scrap` and `Recraft` recipes of each rarity of each piece. Use `select` and active rows only (`removedAt: null`).
- No new tables for the data itself.

## Plan

- **"Criar plano"** (server action, `requireUser`) creates a normal plan with `insertPlan` with batch 1:
  - targets that make the counted crafts happen, without double counting, because crafting tier T consumes a tier T-1 piece. Example: 4 Sturdy + 7 Simple make 11 Simple crafts, 4 of which go up;
  - the solvents of batch 1's Recrafts as targets (the calculator plans catalyst and stabilizer);
  - never scrap as a target.
- **Plan notes** get the how-to and the goal ("Raridade: Rare Sturdy Woven Shorts, só no tier final, lote 1 de 3").
- **Batches continue the same run.** The kept piece and the scrap left from one batch carry into the next (the owner's model: "se não veio, faço mais"). A batch's increments are the cumulative quantities of its chance step minus those of the step before, from one simulation of a continuing run.
- **No double counting of leftovers.** The simulation already counts the pieces and scrap a batch leaves behind, so the plan sets "já tenho" to 0 for the ladder's pieces (the existing `owned` override, which wins over the inventory). Solvents keep the normal inventory netting. *Claude's call.*
- **"Mais um lote"** adds the next batch's increments to the same plan (the `QuickPlans.add` pattern: `findPlanFor`, sum by item, `validateState`, `savePlanState`). The plan must remember its rarity goal (item, rarity, strategy, chance, the starting scrap per tier frozen at creation, and batches added), so every batch comes from the same simulation even after the inventory changes. Proposal: a `plan_rarity_goals` table (one row per plan, one migration). The plan page shows the goal and the button. *Claude's call.*
- Plan limits apply: 30 targets, quantity 1 to 100,000.

## Conventions

Resource folder `src/app/(app)/rarity/` with `actions.ts` (`createRarityPlan`, `addRarityBatch`), Zod schema in `src/validators/rarity.ts`, model queries in `src/models/`, services in `src/services/rarity/`, components in `src/components/rarity/`. Interface in pt-BR, code in English, item names as in the game.

## Constraints

- Neon free plan: one small ladder query per page view, plus the calculator's usual snapshot read. No timers.
- Vercel: the simulation must stay well under a second per strategy.
- Login: every page and action checks `requireUser()`.

## Left to the builder

- RNG, run and step caps, and the "too unlikely" threshold.
- Whether the simulation runs on the server or also on the client.
- How to pick each batch's quantities so the joint chance reaches the step.
- Component layout, as long as it follows the sketch.

## Open questions

None. Both were answered by the owner on 2026-12-03 (decisions 6 and 7).
