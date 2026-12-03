# Rarity plans by rung: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A rarity plan shows its Steps rung by rung ("Por degrau"), explains its chance batch by batch and piece by piece, says how it works, and can take back a batch.

**Architecture:** Pure helpers in `src/services/rarity/` build the texts (chance lines, rung rules, how-to) and the rung grouping of an existing calculator panel; the plan page passes the rungs to `CalculatorResult`, which gains a third view. The undo reads a new `plan_rarity_batches` history and reverses `addBatch`. Simulations are cached in memory.

**Tech Stack:** Next.js 16 (App Router), TypeScript, Prisma 7 on Postgres, Chakra UI 3, Zod, Vitest.

**Spec:** [`2026-12-03-rarity-plan-by-rung.md`](2026-12-03-rarity-plan-by-rung.md) (approved). It builds on [`2026-12-03-rarity-calculator.md`](2026-12-03-rarity-calculator.md).

## Global Constraints

- Interface in pt-BR; code, comments, commits in English; item names as in the game.
- Never show or imply 100%.
- Every page and action checks `requireUser()`; a plan the account can't open answers "Este plano não existe mais. Ele pode ter sido apagado."
- One migration, never edit an applied one (`prisma migrate dev --create-only`, then add the backfill SQL).
- Plan limits stay: 60 targets for these sets (`MAX_TARGETS`), quantity 1 to 100,000 (`validateState`).
- No timers or polling (Neon free plan); queries use `select`.
- After code changes: `graphify update .`.

## Review Focus

- A set where some pieces are "já saiu" and others not: chance marker and "Mais um lote"/"Voltar um lote" must stay coherent (marker = lowest batch among pieces not done; undo follows the history row).
- A plan whose targets were edited by hand after a batch: undo never leaves a quantity ≤ 0 nor throws on a missing target.
- Two tabs click "Voltar um lote" at once: exactly one undo happens, the other gets "Outro lote acabou de mudar neste plano."
- "Concluídos: Esconder" on the rung view: done piece lines and complete rungs hide like rounds do.
- A rarity plan that also has normal targets the owner added (a Rough Loom): those steps stay in the "Preparar" part.

---

### Task 1: Chance in words (pure)

**Files:**
- Create: `src/services/rarity/chance_text.ts`
- Test: `tests/unit/rarity/chance_text.test.ts`

**Interfaces:**
- Produces:
  - `pieceChance(step: number, pieces: number): number` — percent, `100 * (step/100)^(1/pieces)`.
  - `pieceChanceText(step: number, pieces: number): string` — "cerca de 94% (0,944¹² ≈ 50%)".
  - `chanceLines(input: { steps: number[]; pieces: number; noun: 'ferramenta' | 'peça'; rarity: number; pieceName: string }): string[]` — one line per step.
  - `introPieceChance(input: { chance: number; pieces: number; noun: 'ferramenta' | 'peça'; rarity: number }): string | null` — null for one piece.
  - `rarityFeminine(rarity: number, plural: boolean): string` — Incomum/Incomuns, Rara/Raras, Épica/Épicas, Lendária/Lendárias, Mítica/Míticas.

- [ ] **Step 1: Write the failing tests**

```ts
test('the owner\'s two lines, 12 tools, Rare', () => {
  const lines = chanceLines({ steps: [50, 75, 90, 95], pieces: 12, noun: 'ferramenta', rarity: 2, pieceName: 'Emarium Axe' })
  expect(lines[0]).toBe('Depois do lote 1: 50% de chance de as 12 ferramentas saírem Raras. Cada ferramenta sozinha tem cerca de 94% (0,944¹² ≈ 50%).')
  expect(lines[1]).toBe('Depois dos 2 lotes: 75% de chance de as 12 saírem Raras. Cada uma sozinha tem cerca de 98% (0,976¹² ≈ 75%).')
  expect(lines[3]).toBe('Depois dos 4 lotes: 95% de chance de as 12 saírem Raras. Cada uma sozinha tem cerca de 99,6% (0,9957¹² ≈ 95%).')
})
test('one piece: no per-piece part', () => {
  expect(chanceLines({ steps: [50], pieces: 1, noun: 'peça', rarity: 2, pieceName: 'Emarium Axe' }))
    .toEqual(['Depois do lote 1: 50% de chance de a Emarium Axe sair Rara.'])
})
test('decimals grow near 100%, never 100%', () => {
  expect(pieceChanceText(99, 12)).toBe('cerca de 99,9% (0,9992¹² ≈ 99%)')
  expect(pieceChanceText(99, 60)).toBe('cerca de 99,98% (0,99983⁶⁰ ≈ 99%)')
})
test('intro sentence for a set at 90%', () => {
  expect(introPieceChance({ chance: 90, pieces: 12, noun: 'ferramenta', rarity: 2 }))
    .toBe('Para isso, cada ferramenta sozinha precisa sair Rara com cerca de 99,1% de chance (0,9913¹² ≈ 90%).')
  expect(introPieceChance({ chance: 90, pieces: 1, noun: 'peça', rarity: 2 })).toBeNull()
})
```

The rule: percent decimals are 0 below 99, 1 from 99, 2 when 1 decimal would print 100,0; the base has (percent decimals + 3) decimals.

- [ ] **Step 2: Run** `npx vitest run tests/unit/rarity/chance_text.test.ts` — expect FAIL (module missing).
- [ ] **Step 3: Implement** the module. Superscripts from a digit map (`⁰¹²³⁴⁵⁶⁷⁸⁹`); numbers with `Intl.NumberFormat('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d })`.
- [ ] **Step 4: Run** the test — expect PASS.
- [ ] **Step 5: Commit** "Explain a rarity goal's chance batch by batch and piece by piece".

### Task 2: Shorter how-to and rung rules (pure)

**Files:**
- Modify: `src/services/rarity/plan_state.ts` (`howTo`, new `rungRule`)
- Test: `tests/unit/rarity/plan_state.test.ts` (`describe('texts')`)

**Interfaces:**
- Consumes: `Ladder`, `Strategy`, `rarityFeminine` (Task 1).
- Produces: `rungRule(ladder: Ladder, index: number, target: number, strategy: Strategy): string[]` — the rule lines of the rung at `ladder.tiers[index]`; `howTo(ladder, target, strategy): string[]` keeps its signature, shorter.

- [ ] **Step 1: Write the failing tests** (ladder from `tests/unit/rarity/fixtures.ts`, 3 tiers, target Rare):
  - `rungRule(…, 0, 2, 'ladder')[0]` contains "todas sobem";
  - `rungRule(…, 1, 2, 'ladder')` mentions "só sobe a que sair Incomum" and "Recraft";
  - `rungRule(…, 1, 2, 'final')` contains "todas sobem, qualquer raridade" and not "Recraft";
  - `rungRule(…, 2, 2, 'ladder')[0]` contains "só com as <T2 name> que saíram Incomuns" and "pare quando sair Rara";
  - `howTo(…, 2, 'ladder')` has the keep/scrap/Recraft sentence exactly once (`filter(s => s.includes('Recraft')).length === 1`).
- [ ] **Step 2: Run** `npx vitest run tests/unit/rarity/plan_state.test.ts` — expect FAIL.
- [ ] **Step 3: Implement.** `howTo`: one line per tier with only what differs, then one line with the keep/scrap/Recraft rule, then "Acabou o lote sem ela? Use \"Mais um lote\" no plano." Remove `keepAndRecraft`'s repetition.
- [ ] **Step 4: Run** — expect PASS (update the old `texts` expectations that matched the long paragraph).
- [ ] **Step 5: Commit** "Write the rarity how-to once and each rung's rule".

### Task 3: Rung grouping of a panel (pure)

**Files:**
- Modify: `src/services/calculator/presenter.ts` (extract the round loop into an exported `groupRounds`)
- Create: `src/services/rarity/rung_view.ts`
- Test: `tests/unit/rarity/rung_view.test.ts`

**Interfaces:**
- Produces:
  - `groupRounds<S extends { round: number; done: boolean; ready: boolean; recipe: { skillName: string | null } | null }>(steps: S[], roundOf?: (s: S) => number)` returning today's `rounds` shape; `present` uses it (no behavior change).
  - `type RungInput = { tier: number; name: string; itemIds: number[]; rule: string[]; numbers: string | null }`
  - `rungView(panel: Pick<CalculatorPanel, 'rounds'>, rungs: RungInput[]): { prepRounds: CalculatorPanel['rounds']; rungs: (RungInput & { steps: Step[]; countLabel: string; complete: boolean })[] }` — a step whose `itemId` is in a rung's `itemIds` goes to that rung (in rung order, keeping the panel's order inside); the rest are regrouped with `groupRounds`, rounds renumbered 2, 3, … (round 1 stays gathering); empty rounds drop.

- [ ] **Step 1: Write the failing tests** with hand-made steps (only the fields above): two rungs (T1 ids [10], T2 ids [20]) and steps in rounds 9, 10 plus a material in round 3 → `prepRounds` has one round numbered 2 with the material; rung T1 holds the round-9 step; `complete` true only when every step is done; a step of an item in no rung stays in prep.
- [ ] **Step 2: Run** `npx vitest run tests/unit/rarity/rung_view.test.ts tests/unit/calculator` — expect FAIL only in the new file.
- [ ] **Step 3: Implement** `groupRounds` (moved loop; `countLabel` moves with it) and `rungView`.
- [ ] **Step 4: Run** the same command — expect PASS (calculator unit tests prove `present` unchanged).
- [ ] **Step 5: Commit** "Group a rarity plan's steps by rung".

### Task 4: Undo history (migration, model, service, action)

**Files:**
- Modify: `prisma/schema.prisma` (model `PlanRarityBatch`, relation on `PlanRarityGoal`)
- Create: `prisma/migrations/<timestamp>_plan_rarity_batches/migration.sql` (table + backfill)
- Modify: `src/models/plan_rarity_goal.ts` (`saveRarityBatch` inserts the row; new `lastRarityBatch`, `undoRarityBatchRow`)
- Modify: `src/services/rarity/rarity_calculator.ts` (new `undoRarityBatch`)
- Modify: `src/app/(app)/rarity/actions.ts` (new `destroyRarityBatch`)
- Test: `tests/integration/rarity/rarity_calculator.test.ts`

**Interfaces:**
- Produces:
  - table `plan_rarity_batches(id serial pk, plan_id int → plan_rarity_goals.plan_id on delete cascade, item_ids int[] not null, created_at timestamptz(3) default now())`, index on `plan_id`. Prisma model `PlanRarityBatch { id, planId, itemIds Int[], createdAt }`, `PlanRarityGoal.batchHistory PlanRarityBatch[]`.
  - Backfill: for each goal, `k` from 2 to `max(batches)`, insert `item_ids = array_agg(item_id where batches >= k order by item_id)`, ordered by `plan_id, k`.
  - `lastRarityBatch(planId: number): Promise<{ id: number; itemIds: number[] } | null>`
  - `undoRarityBatchRow(planId: number, row: { id: number; itemIds: number[] }, batches: Map<number, number>, state: CalculatorState, userId: number, notes?: string): Promise<boolean>` — one transaction: delete the row only if it is still the latest (`id = max(id)` for the plan), decrement each piece only where `batches` still matches, write the state; false on a lost race.
  - `undoRarityBatch(plan: Pick<PlanWithState, 'id' | 'notes' | 'items' | 'buildings' | 'choices' | 'ownedItems'>, userId: number): Promise<string | null>` — the message, or null when saved. Uses `addBatch(state, ladder, solventIds, batches[b - 1], batches[b - 2])` per piece of the row; moves the goal line back like `addRarityBatch`.
  - `destroyRarityBatch(id: number): Promise<RarityFormState>` — `requireUser`, `findPlanFor`, `saveErrorMessage`, `refresh()`.
- Messages: "Este plano não tem lote para voltar." (no row), "Outro lote acabou de mudar neste plano." (race).

- [ ] **Step 1: Write the failing integration tests:**
  - add a batch, then undo → targets equal the state after creation; piece `batches` back to 1; no history row;
  - add two batches, undo twice → back to batch 1; a third undo answers "Este plano não tem lote para voltar.";
  - a set: mark one piece "já saiu" after batch 2, undo → that piece also back to 1 and still `done`;
  - a target edited down to 1 after the batch → undo drops it, no error;
  - race: call `undoRarityBatchRow` twice with the same row → first true, second false;
  - backfill: insert a goal with pieces at batches 3, 3, 2 (raw SQL), run the backfill SQL from the migration file → rows `[a,b,c]`, `[a,b]` in that order.
- [ ] **Step 2: Run** `npx vitest run tests/integration/rarity/rarity_calculator.test.ts` — expect FAIL.
- [ ] **Step 3: Implement** schema, `npx prisma migrate dev --create-only --name plan_rarity_batches`, append the backfill SQL with a comment, `npx prisma migrate dev`, then the model, service and action.
- [ ] **Step 4: Run** the test file — expect PASS; `npm run typecheck`.
- [ ] **Step 5: Commit** "Take back a rarity plan's last batch".

### Task 5: Plan page data (summary, rungs, simulation cache)

**Files:**
- Modify: `src/services/rarity/rarity_calculator.ts` (`rarityGoalSummary`, `strategyReport`'s default memo)
- Test: `tests/integration/rarity/rarity_calculator.test.ts`

**Interfaces:**
- Consumes: `chanceLines` (Task 1), `rungRule` (Task 2), `RungInput` (Task 3), `lastRarityBatch` (Task 4).
- Produces: `rarityGoalSummary(planId)` adds:
  - `chance: { lines: string[]; current: number }` — `current` is the 0-based index of the lowest batch among pieces not done (the last one if all done);
  - `rungs: RungInput[]` — one per tier number (union of the pieces' tiers), `itemIds` = each piece's `tiers[i].pieces[0]` at that tier, `rule` from `rungRule` (first piece that has the tier), `numbers` = "Neste plano: até N Recrafts e M Scraps de cada ferramenta." from each piece's batch at its current `batches` (per piece when equal, else "no total"), null when both are 0;
  - `canUndo: boolean`.
- Cache: a module-level `Map<string, Simulation | null>` (insertion order, at most 64 entries, oldest dropped) is `strategyReport`'s default `memo`.

- [ ] **Step 1: Write the failing test:** create a set plan (2-piece fixture ladder) → `summary.rungs.map(r => r.tier)` equals the ladder tiers; `summary.chance.lines.length` equals the steps up to the chance; `canUndo` false, then true after "Mais um lote".
- [ ] **Step 2: Run** — expect FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** — expect PASS; time a cached second call of `rarityGoalSummary` under 50 ms in a quick script (not a test).
- [ ] **Step 5: Commit** "Give the plan page its rarity rungs, chance lines and undo".

### Task 6: "Por degrau" in the Steps

**Files:**
- Modify: `src/components/calculator/calculator_result.tsx` (`VIEWS`, rung rendering)
- Modify: `src/components/calculator/calculator_view.tsx`, `src/components/plans/plan_calculator.tsx` (pass `rungs?: RungInput[]`)
- Modify: `src/app/(app)/plans/[id]/page.tsx`

**Interfaces:**
- Consumes: `rungView` (Task 3), `rarityGoalSummary().rungs` (Task 5).
- Produces: `CalculatorResult` prop `rungs?: RungInput[]`. With it, `VIEWS` is `['rung', 'round', 'profession']`, the fallback view `'rung'`, label "Por degrau"; without it, nothing changes.

- [ ] **Step 1: Implement.** Rung view = "Outras fontes" (as today) + "Rodada 1 · Coletar" + `prepRounds` titled `Preparar · Rodada N` + one `RoundBox` per rung titled `Degrau ${i + 1} · T${tier} ${name}` (`rememberKey` `${storageKey}:rung:${tier}`, `complete`), with the rule lines (`Hint`) and `numbers`, then its `StepRow`s; then "Construir" as today. Hint text for the view: "Primeiro, preparar os materiais. Depois, cada degrau sobe as peças um tier, seguindo a regra dele."
- [ ] **Step 2: Verify** `npm run typecheck && npm run lint`; in the browser (dev login), open a "Ferramentas T3 (Raro)" degrau plan: "Por degrau" is selected, three rungs with 12 lines each, no tool line left in "Preparar"; "Concluídos: Esconder" hides done lines; "Por rodada" unchanged. Screenshot at deviceScaleFactor 2.
- [ ] **Step 3: Commit** "Show a rarity plan's Steps rung by rung".

### Task 7: Explanations on /rarity and in the goal panel

**Files:**
- Create: `src/components/rarity/rarity_explainer.tsx` ("Como funciona", `RememberedDetails`, `rememberKey="rarity:how-it-works"`, closed by default)
- Modify: `src/components/rarity/rarity_calculator.tsx` (intro + `introPieceChance`, chance lines above the columns, explainer)
- Modify: `src/components/rarity/rarity_goal_panel.tsx` (chance lines with "← o plano está aqui", explainer, "Como fazer" folded, "Voltar um lote")
- Modify: `src/services/rarity/rarity_calculator.ts` (`rarityPage` returns `chanceLines`, `introPieceChance`, `howTo`; `createRarityPlan` notes = only the goal line)
- Test: `tests/integration/rarity/rarity_calculator.test.ts` (new plan's notes equal the goal line)

**Interfaces:**
- Consumes: Tasks 1, 4, 5.
- Produces: `RarityGoalPanel` props add `chance: { lines: string[]; current: number }`, `canUndo: boolean`, `howTo: string[]`.

- [ ] **Step 1: Write the failing test** (notes = goal line only), run, implement the service change, run — PASS.
- [ ] **Step 2: Implement** the components. "Como funciona" points (pt-BR, from the spec): the rarity goes up crafting the next tier (Comum 30%, Incomum 15%, Raro 7,5%, Épico 3,75%, Lendário 1,875%; caps T2 Incomum, T3 Raro, T4 Épico, T5 Lendário, T6+ Mítico); Scrap gives tier scrap, Recraft rolls again with scrap + Reforging Solvent and a failed one keeps the piece; batches are chance steps (50, 75, 90, 95, 99%) and luck never goes away; the two strategies in one line each. "Voltar um lote" button next to "Mais um lote", only when `canUndo`, calls `destroyRarityBatch`.
- [ ] **Step 3: Verify** typecheck, lint; browser: `/rarity?set=tools&tier=3&rarity=2&chance=90` shows "cada ferramenta sozinha precisa sair Rara com cerca de 99,1%…" and 3 chance lines; in a plan, add a batch, the marker moves, "Voltar um lote" brings it back.
- [ ] **Step 4: Commit** "Explain how rarity plans work, on the page and in the plan".

### Task 8: Preview account's rarity plan

**Files:**
- Modify: `src/services/preview/preview_account.ts`
- Test: `tests/integration/preview/preview_session.test.ts`

**Interfaces:**
- Consumes: `createRarityPlan(userId, { subject: { set: { key: 'tools', tier: 4, style: METAL_STYLES[0] } }, rarity: 3, strategy: 'ladder', chance: 90 })`.

- [ ] **Step 1: Write the failing test:** with the tools T4 fixture absent, `preparePreviewAccount` returns a warning "Plano de raridade das ferramentas T4: <motivo>" and no throw (the existing tests have no game data). If the fixtures make a T4 set cheap to insert, also assert a plan with a rarity goal exists.
- [ ] **Step 2: Run, implement** (after the quick plans; `{ error }` → warning), **run** — PASS.
- [ ] **Step 3: Commit** "Give the preview account a rarity plan of T4 tools".

### Task 9: Docs, full check, PR, preview link

- [ ] `CLAUDE.md` rarity section: "Por degrau" view, chance lines, "Voltar um lote" with `plan_rarity_batches`, notes only the goal line, the preview's T4 plan.
- [ ] `npm run typecheck && npm run lint && npm test` — all green; `graphify update .`.
- [ ] Push; open the PR (template headings if any) with the design link; wait for the branch's Vercel preview of the last commit and send the owner its link (`bitcraft-companion-git-claude-f75295-andremartinellis-projects.vercel.app`) with the T4 plan to look at.
