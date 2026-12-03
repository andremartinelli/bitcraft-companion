# Rarity plans by rung: design

Date: 2026-12-03 · Status: **approved on 2026-12-03**. Follows `docs/design/2026-12-03-rarity-calculator.md`.

## Intent

The owner found the rarity plan confusing. A plan made on `/rarity` (for example "Ferramentas T3 (Raro)", degrau por degrau, 95%) is a normal plan, and its Steps show it like any other plan:

- 11 rounds, with the 12 tools mixed among ingots, ropes, planks and solvents. The page is about 10,000 px tall.
- The targets read "26 Pyrelite Axe + 13 Emarium Axe". Nothing says that only the Uncommon Pyrelite Axes go up, nor how many Recrafts and Scraps to do: those numbers only exist on `/rarity`.
- The how-to, in the plan's notes, repeats the same long paragraph at every tier.

The owner asked for four things (2026-12-03):

1. A new view of the Steps for this kind of plan that follows the ladder, tier by tier (the "degrau por degrau" idea).
2. Better explanations of how it works.
3. A way to take a batch back after an accidental click on "Mais um lote".
4. The chance explained batch by batch, in the plan and on `/rarity`, like this:
   - "Depois do lote 1: 50% de chance de as 12 ferramentas saírem Raras. Cada ferramenta sozinha tem cerca de 94% (0,944¹² ≈ 50%)."
   - "Depois dos 4 lotes: 95% de chance de as 12 saírem Raras. Cada uma sozinha tem cerca de 99,6% (0,9957¹² ≈ 95%)."

## Decisions by the owner (2026-12-03)

1. **Where the view goes:** a third button in the Steps, "Por degrau", next to "Por rodada | Por profissão". It is the default on a rarity plan. First come the materials (ingots, ropes, solvents...), then one box per rung (tier) with that tier's piece crafts and its rule (what goes up, what to keep, scrap and Recraft). The have/need cards stay.
2. **Both strategies** get the view. The rungs are the same; only the rule text changes. Under "Só no tier final" everything goes up, and keeping, scrapping and Recrafting happen only at the last rung.
3. **"Voltar um lote" goes back to batch 1:** each click undoes the last "Mais um lote", as many times as wanted, never batch 1. On a set, it undoes exactly the pieces that click added. It needs a history of batches (one migration).

## Goals

- A rarity plan reads as the bench work, rung by rung, with the numbers of the plan's current batch.
- The chance of each batch is explained in words, with each piece's own chance for a set.
- A short "Como funciona" in both places.
- An accidental "Mais um lote" can be undone.

## Non-goals

- Recraft and Scrap as Steps lines with have/need cards (still a non-goal of the calculator's design). The rung box says how many, in text.
- Changing how normal plans and the quick calculator show their Steps.
- Rewriting the notes of plans that already exist.

## Anti-goals

- Never show or imply 100%.
- Never leave a target with a negative or zero quantity after an undo (drop it, as `addBatch` already does).
- Never undo a batch some other click added (a double click, two people on a shared plan).

## Approaches considered (placement of the view)

| Option | What the player sees | Trade-off |
|---|---|---|
| **A. Third button "Por degrau" in the Steps** (chosen) | The plan's own Steps, grouped as materials first and then one box per tier, with each rung's rule | Reuses the Steps cards, "Concluídos" and remembered boxes; the rounds view stays one click away |
| B. A separate "Roteiro do lote" panel above the Steps | Numbers and rules per tier, no cards | Smaller, but the confusing Steps stay right below |
| C. Replace the Steps on rarity plans | Only the rung view | Loses the grouping by profession and the gathering list |

## The rung view

Shown only when the plan has a rarity goal (`rarityGoalSummary` not null). `VIEWS` gains `'rung'` only then; the browser's remembered view (`steps-view:<storageKey>`) still applies, with `'rung'` as the fallback on these plans.

Sketch (Ferramentas T3 Raro, degrau por degrau, lote 1):

```
Etapas   [Por degrau] [Por rodada] [Por profissão]

Outras fontes · ...                         (as today)
Preparar · Rodada 1 · Coletar               (as today)
Preparar · Rodada 2 ... Rodada 8            (today's rounds without the pieces)

Degrau 1 · T1 Ferralith                     12 itens
  Fabrique. No T1 toda peça sai Comum: todas sobem para o degrau 2.
  [156 Ferralith Ingot] + [78 Rough Rope] + ... → [0/39 Ferralith Axe]   (one line per tool)

Degrau 2 · T2 Pyrelite                      12 itens
  Fabrique a partir das Ferralith. Só sobe a que sair Incomum.
  Das outras: guarde a melhor e desmanche o resto (Scrap). Quando a sucata
  pagar, faça Recraft da guardada (sucata + Simple Reforging Solvent).
  Neste plano: até 8 Recrafts e 37 Scraps de cada ferramenta.
  [39 Ferralith Axe] + [156 Pyrelite Ingot] + ... → [0/39 Pyrelite Axe]

Degrau 3 · T3 Emarium                       12 itens
  Fabrique só com as Pyrelite que saíram Incomuns. Pare quando sair Rara.
  Das outras: guarde a melhor ... Neste plano: até 7 Recrafts ...
  [13 Pyrelite Axe] + ... → [0/13 Emarium Axe]

Rodada N · Construir                        (as today, if any)
```

(The numbers in the sketch are only illustrative.)

- **Which steps are a rung's:** a step whose output is the Common piece of a ladder tier (`ladder.tiers[i].pieces[0]`, the item the plan makes, `rarityFloor`). Every other step stays in the materials part. Materials never depend on the pieces, so all of them can come first.
- **The materials part** is today's "Por rodada" rendering without the piece steps. A round left empty disappears and the rest are renumbered from 1, prefixed "Preparar ·". Gathering and "Outras fontes" stay as they are.
- **Rule text per rung** (pt-BR, from the strategy and the ladder, like `howTo`):
  - bottom tier: everything goes up (T1 always comes out Common);
  - "Degrau por degrau", middle tiers: only the piece at `min(target, tier.cap)` goes up; keep the best below, scrap the rest, Recraft when the scrap pays;
  - "Só no tier final", middle tiers: everything goes up, whatever its rarity; don't scrap here;
  - top tier: stop when the target comes out; keep the best below, scrap the rest, Recraft.
  - The craft rule of a tier above the bottom says which pieces of the tier below to use ("só com as Pyrelite que saíram Incomuns" under "Degrau por degrau").
- **Rungs are tiers by number:** a set whose pieces start at different tiers (`tiersOf`) gets the union of their tiers; a rung lists the pieces that have that tier, and the bottom rule applies to each piece's own bottom tier.
- **Numbers per rung:** the plan's Recrafts and Scraps at that tier, up to each piece's current batch (cumulative, from the simulation on today's game data, like "Mais um lote"), with the solvent named. For a set, "de cada ferramenta/peça" when all pieces have the same numbers, otherwise the total.
- **The crafts themselves** are the plan's Steps lines (`StepRow`), so they show what they have / what it takes, "Trocar receita", done state and the tooltips, as today.
- "Concluídos" (Mostrar, Colapsar, Esconder) and the remembered open/closed boxes work on the rung boxes like on rounds (`rememberKey` `${storageKey}:rung:<tier>`).

## Chance in words

A pure helper builds one line per batch, up to the goal's chance, the same for both strategies:

- a set of `n` pieces: "Depois do lote 1: 50% de chance de as 12 ferramentas saírem Raras. Cada ferramenta sozinha tem cerca de 94% (0,944¹² ≈ 50%)." The later lines: "Depois dos 2 lotes: 75% de chance de as 12 saírem Raras. Cada uma sozinha tem cerca de 98% (0,976¹² ≈ 75%)." (the owner's example);
- one piece: "Depois do lote 1: 50% de chance de a Emarium Axe sair Rara." (no per-piece part).

Formatting (Claude's call, matching the owner's example):

- each piece's chance is `step^(1/n)` (what `batchesFor` already uses);
- its percent has no decimals below 99%, one from 99% (two if one would round to 100%): 94%, 99,6%, 99,92%... never 100%;
- the base of the power has three more decimals than that percent (0,944 for 94%; 0,9957 for 99,6%), with the exponent in superscript digits;
- the noun is "ferramentas"/"ferramenta" for the tools set and "peças"/"peça" otherwise; rarities in the feminine (Incomuns, Raras, Épicas, Lendárias, Míticas).

Where:

- **`/rarity`:** once above the two strategy columns (the batches' chances are the same for both), under the intro text.
- **`/rarity`'s intro text, for a set** (the owner's request, 2026-12-03): after "…todas elas." it adds each piece's chance at the chosen chance, with the same formatting: "Quanto fabricar para ter 90% de chance de tirar as 12 peças de Ferramentas T3 em Raro, todas elas. Para isso, cada ferramenta sozinha precisa sair Rara com cerca de 99,1% de chance (0,9913¹² ≈ 90%). Cada lote leva a chance ao próximo degrau; …". A single piece's text doesn't change.
- **The plan:** in the goal panel (`RarityGoalPanel`), with the line of the plan's current batch marked ("← o plano está aqui"). The current batch is the lowest batch among the pieces not marked "já saiu".
- The lines always use the goal's full set size (12), done pieces included: they describe what the plan's quantities were built for. *Claude's call.*

## "Como funciona" and "Como fazer"

- A short "Como funciona", folded by default (`RememberedDetails`), on `/rarity` and in the plan's goal panel, in four points: the rarity goes up when crafting the next tier (the up chances by rarity, and each tier's cap); Scrap gives tier scrap and Recraft rolls the piece again with scrap + Reforging Solvent, and a failed Recraft keeps the piece; batches are chance steps and luck never goes away; the two strategies in one line each.
- "Como fazer" (`howTo`) gets shorter: one line per tier with only what differs there, and the keep / scrap / Recraft rule written once. Today it repeats a long paragraph per tier.
- **Notes of new rarity plans** keep only the goal line. The how-to lives in the goal panel and the rung view, so it improves for every plan when the app changes. Notes of existing plans are left as they are. *Claude's call.*

## "Voltar um lote"

- **History:** a new table `plan_rarity_batches` (one row per "Mais um lote" click): `id`, `plan_id` (→ `plan_rarity_goals`, cascade), `item_ids Int[]` (the pieces that click added a batch to), `created_at`. `saveRarityBatch` inserts the row in its transaction.
- **Backfill in the same migration:** for each goal and each batch `k` from 2 to its pieces' highest `batches`, one row with the pieces whose `batches >= k`, in order of `k`. Exact for a single piece; for a set it assumes no piece was marked "já saiu" between two batches, which is the normal case. *Claude's call.*
- **Undo** (server action `destroyRarityBatch`, `requireUser`, `findPlanFor`; the owner and the accounts it was shared with can, like "Mais um lote"):
  1. take the goal's latest history row;
  2. for each piece in it, at `b` batches: subtract what batch `b` added over batch `b - 1` (`addBatch` with the two batches swapped already does this, dropping quantities that reach 0);
  3. in one transaction: delete that row only if it is still the latest, decrement each piece only if it still has `b` batches, and write the plan's state; a lost race answers "Outro lote acabou de mudar neste plano." and changes nothing;
  4. the goal line of the notes moves back, like "Mais um lote" moves it forward (only when the notes still have it).
- The history row drives the undo, not the "já saiu" marks: every piece of that click goes back one batch, a piece marked "já saiu" after it too, and its mark stays as it is. The click is undone whole. *Claude's call.*
- Targets the player edited by hand after the batch: the undo subtracts the batch's increments from whatever is there, never below 0.
- The increments come from today's game data, like "Mais um lote". If an import changed the ladder since the batch was added, the undo can subtract a slightly different amount; it never goes below 0. Accepted, like the same risk in "Mais um lote". *Claude's call.*
- The button ("Voltar um lote") shows in the goal panel only when there is a history row. No confirmation: "Mais um lote" adds the same batch again (seeded simulation).

## Simulation on the plan page

The rung numbers need the strategy's simulation, about 250–300 ms for 12 tools. The plan page re-renders after every saved change (`refresh()`), so results are kept in a small in-memory cache keyed like `simulationKey` (same ladder numbers, target, strategy and starting scrap → same runs), bounded in entries. A cold instance pays it once. *Claude's call.*

## Preview account

Every preview build gives the test account (`src/services/preview/preview_account.ts`) a rarity plan, next to its quick plans: the 12 tools of T4 (Elenvar), Epic, "Degrau por degrau", 90% (the owner's choice, 2026-12-03). It goes through every rung with a different rule (T2 only the Uncommon goes up, T3 only the Rare, T4 stops at Epic). Batch 1 is large (about 3,360 T1 crafts, 264 at T4 and 1,500 Recrafts for the 12 tools), within the plan limits (51 targets out of 60). Like the quick plans, a failure becomes a build warning, not a failed deploy.

## Data

- One migration: `plan_rarity_batches` plus the backfill.
- No change to the game data, the recipe graph or its snapshot.

## Tests

- Unit: the chance lines (the owner's two example lines exactly, one piece, rounding near 100%); the rung grouping from a panel and ladders (piece steps out of the rounds, renumbering, empty rounds dropped); the rule text per strategy; the undo's state math (add then undo returns the targets; quantities never below 0).
- Integration: undo with a history row; two undos down to batch 1; a race (the row is no longer the latest); the backfill on a set.

## Conventions

Resource actions in `src/app/(app)/rarity/actions.ts` (`destroyRarityBatch`), model queries in `src/models/plan_rarity_goal.ts`, services in `src/services/rarity/`, components in `src/components/rarity/` and `src/components/calculator/`. Interface in pt-BR, code in English, item names as in the game. `CLAUDE.md`'s rarity section gets the new decisions.

## Left to the builder

- The exact Portuguese wording, as long as it says what this document says.
- How the rung data reaches `CalculatorResult` (a prop through `PlanCalculator` and `CalculatorView` is fine).
- The cache's size and eviction.
- Layout details of the rung boxes and the chance lines.
