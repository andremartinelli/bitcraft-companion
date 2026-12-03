import { insertPlan, toCalculatorState, type PlanWithState } from '@/models/plan'
import { findRarityGoal, saveRarityBatch } from '@/models/plan_rarity_goal'
import { findLadder } from '@/models/rarity_ladder'
import { withRecipeChoices } from '@/models/user_recipe_choice'
import { calculate } from '@/services/calculator/calculate'
import { getRecipeGraph } from '@/services/calculator/recipe_graph'
import { emptyState, validateState } from '@/services/calculator/state_params'
import { inventoryScope, type InventoryScope } from '@/services/inventory/scope'
import { stockTotals } from '@/services/inventory/stock'
import { averages, batchesFor, CHANCE_STEPS, type Batch } from '@/services/rarity/batches'
import type { Ladder } from '@/services/rarity/ladder'
import {
  addBatch,
  clearWinner,
  goalLine,
  howTo,
  rarityName,
  STRATEGY_LABELS,
} from '@/services/rarity/plan_state'
import { simulate, STRATEGIES, type Strategy } from '@/services/rarity/simulate'

/**
 * The rarity calculator (/rarity): for a piece and a rarity, how much to make
 * under each strategy, batch by batch, and the plan of a strategy. The page
 * and the actions run the same seeded simulation.
 */

const SEED = 20261203
const RUNS = 4000

export interface StrategyReport {
  strategy: Strategy
  label: string
  /** Over 1% of the runs need more than simulate's cap: no numbers */
  tooUnlikely: boolean
  /** Cumulative, one per chance step up to the chosen chance */
  batches: Batch[]
  average: Omit<Batch, 'chance'> | null
  solventIds: number[]
  howTo: string[]
}

export function strategyReport(
  ladder: Ladder,
  target: number,
  strategy: Strategy,
  startingScrap: number[],
  chance: number
): StrategyReport {
  const simulation = simulate({ ladder, target, strategy, startingScrap, runs: RUNS, seed: SEED })
  return {
    strategy,
    label: STRATEGY_LABELS[strategy],
    tooUnlikely: simulation === null,
    batches: simulation ? batchesFor(simulation, chance) : [],
    average: simulation ? averages(simulation) : null,
    solventIds: simulation?.solventIds ?? [],
    howTo: howTo(ladder, target, strategy),
  }
}

/** The scrap they have of each tier of the ladder (decided 2026-12-03: it counts first) */
export function startingScrapOf(ladder: Ladder, totals: Map<number, number>) {
  return ladder.tiers.map((tier) => (tier.scrapItemId ? (totals.get(tier.scrapItemId) ?? 0) : 0))
}

async function scrapAndScope(ladder: Ladder, userId: number) {
  // Outside a plan: the account's character and its counted claims
  const scope = await inventoryScope(userId)
  return { scope, startingScrap: startingScrapOf(ladder, await stockTotals(scope)) }
}

/** The raw materials of a strategy's batches up to the chosen chance, from the calculator */
async function materialsOf(
  ladder: Ladder,
  report: StrategyReport,
  userId: number,
  scope: InventoryScope
) {
  const last = report.batches.at(-1)
  if (!last) return []
  const state = addBatch(emptyState(), ladder, report.solventIds, null, last)
  const panel = await calculate(await withRecipeChoices(state, userId), scope)
  return panel.materials.map((m) => ({
    itemId: m.itemId,
    name: m.item.name,
    iconAssetName: m.item.iconAssetName,
    needed: m.needed,
    missing: m.missing,
    approximate: m.approximate,
    /** Hex Coin to buy what is missing, at the cheapest traveler ("Outras fontes") */
    cost: m.cost,
  }))
}

/**
 * What each strategy is clearly better at (decided 2026-12-03 with the owner),
 * at the chosen chance: "Menos matéria-prima" (raw material units, Hex Coin
 * left out), "Menos Hex Coin" (to buy what is missing plus what the recipes
 * ask for), "Menos esforço nos crafts" (Crafts, Recrafts and Scraps) and
 * "Menos crafts no T<n>" (crafts at the target's tier). Each
 * goes to the one at least 10% below the other (clearWinner).
 */
function badgesOf(
  strategies: (StrategyReport & { materials: Awaited<ReturnType<typeof materialsOf>> })[],
  hexCoinId: number | null,
  topTier: number
) {
  const sum = (values: number[]) => values.reduce((a, b) => a + b, 0)
  const measures: [string, (s: (typeof strategies)[number]) => number][] = [
    [
      'Menos matéria-prima',
      (s) => sum(s.materials.filter((m) => m.itemId !== hexCoinId).map((m) => m.needed)),
    ],
    [
      'Menos Hex Coin',
      (s) =>
        sum(s.materials.map((m) => m.cost)) +
        (s.materials.find((m) => m.itemId === hexCoinId)?.needed ?? 0),
    ],
    [
      'Menos esforço nos crafts',
      (s) => {
        const last = s.batches.at(-1)!
        return sum(last.crafts) + sum(last.recrafts) + sum(last.scraps)
      },
    ],
    // The top tier's crafts take its scarcest materials and highest skill level
    [`Menos crafts no T${topTier}`, (s) => s.batches.at(-1)!.crafts.at(-1)!],
  ]
  const badges = strategies.map((): string[] => [])
  for (const [label, measure] of measures) {
    const winner = clearWinner(strategies.map((s) => (s.tooUnlikely ? null : measure(s))))
    if (winner !== null) badges[winner].push(label)
  }
  return badges
}

/** GET /rarity: null when the item has no rarity to roll */
export async function rarityPage(userId: number, itemId: number, target: number, chance: number) {
  const ladder = await findLadder(itemId)
  if (!ladder) return null
  if (!ladder.targetRarities.includes(target)) target = ladder.targetRarities.at(-1)!
  const { scope, startingScrap } = await scrapAndScope(ladder, userId)
  const strategies = await Promise.all(
    STRATEGIES.map(async (strategy) => {
      const report = strategyReport(ladder, target, strategy, startingScrap, chance)
      return { ...report, materials: await materialsOf(ladder, report, userId, scope) }
    })
  )
  const badges = badgesOf(strategies, (await getRecipeGraph()).hexCoinId, ladder.tiers.at(-1)!.tier)
  return {
    ladder,
    target,
    startingScrap,
    scope,
    strategies: strategies.map((s, index) => ({ ...s, badges: badges[index] })),
  }
}

export type RarityPage = NonNullable<Awaited<ReturnType<typeof rarityPage>>>

/** The plan's notes: the goal line, then the how-to */
function notesFor(ladder: Ladder, report: StrategyReport, target: number, batch: number) {
  const { name } = ladder.tiers.at(-1)!
  const { length } = report.batches
  const line = goalLine(
    name,
    target,
    report.strategy,
    batch,
    length,
    report.batches[batch - 1].chance
  )
  const steps = report.howTo.map((step, index) => `${index + 1}. ${step}`)
  return { line, notes: [line, 'Como fazer:', ...steps].join('\n') }
}

/**
 * "Criar plano": a normal plan with batch 1 of the strategy, and its goal.
 * The plan's id, or the message to show.
 */
export async function createRarityPlan(
  userId: number,
  input: { itemId: number; rarity: number; strategy: Strategy; chance: number }
): Promise<{ planId: number } | { error: string }> {
  const ladder = await findLadder(input.itemId)
  if (!ladder || !ladder.targetRarities.includes(input.rarity))
    return { error: 'Esse item não chega a essa raridade.' }
  const { startingScrap } = await scrapAndScope(ladder, userId)
  const report = strategyReport(ladder, input.rarity, input.strategy, startingScrap, input.chance)
  if (report.tooUnlikely) return { error: 'Essa estratégia é improvável demais para um plano.' }

  const { state, errors } = validateState(
    addBatch(emptyState(), ladder, report.solventIds, null, report.batches[0])
  )
  if (errors.length) return { error: errors.join(' ') }
  const top = ladder.tiers.at(-1)!
  const plan = await insertPlan({
    name: `${top.name} (${rarityName(input.rarity)})`,
    notes: notesFor(ladder, report, input.rarity, 1).notes,
    state,
    userId,
    rarityGoal: {
      itemId: top.pieces[0],
      rarity: input.rarity,
      strategy: input.strategy,
      chance: input.chance,
      startingScrap,
      batches: 1,
    },
  })
  return { planId: plan.id }
}

/** The plan's goal and its batches, for the plan page; null for a plan that has none */
export async function rarityGoalSummary(planId: number) {
  const goal = await findRarityGoal(planId)
  if (!goal) return null
  // A batch per chance step up to the chosen chance: no need to simulate
  const steps = CHANCE_STEPS.filter((step) => step <= goal.chance)
  const nextChance = steps[goal.batches]
  return {
    line: goalLine(
      goal.item.name,
      goal.rarity,
      goal.strategy,
      goal.batches,
      steps.length,
      steps[goal.batches - 1] ?? goal.chance
    ),
    next: nextChance ? { batch: goal.batches + 1, chance: nextChance } : null,
    href: `/rarity?item=${goal.itemId}&rarity=${goal.rarity}&chance=${goal.chance}`,
  }
}

/**
 * "Mais um lote": the next batch's increments, summed into the plan. The
 * message to show, or null once it saved.
 */
export async function addRarityBatch(
  plan: Pick<PlanWithState, 'id' | 'notes' | 'items' | 'buildings' | 'choices' | 'ownedItems'>,
  userId: number
): Promise<string | null> {
  const goal = await findRarityGoal(plan.id)
  if (!goal) return 'Este plano não tem meta de raridade.'
  const ladder = await findLadder(goal.itemId)
  if (!ladder) return 'Esse item não existe mais no jogo.'
  const report = strategyReport(ladder, goal.rarity, goal.strategy, goal.startingScrap, goal.chance)
  const [previous, next] = [report.batches[goal.batches - 1], report.batches[goal.batches]]
  if (!previous || !next) return `O plano já tem todos os lotes até ${goal.chance}%.`

  const { state, errors } = validateState(
    addBatch(toCalculatorState(plan), ladder, report.solventIds, previous, next)
  )
  if (errors.length) return errors.join(' ')
  // The goal line moves to the new batch; notes the owner rewrote stay as they are
  const before = notesFor(ladder, report, goal.rarity, goal.batches).line
  const after = notesFor(ladder, report, goal.rarity, goal.batches + 1).line
  const notes = plan.notes?.includes(before) ? plan.notes.replace(before, after) : undefined
  const saved = await saveRarityBatch(plan.id, goal.batches, state, userId, notes)
  return saved ? null : 'Outro lote acabou de entrar neste plano.'
}
