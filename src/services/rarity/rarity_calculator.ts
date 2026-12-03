import { insertPlan, toCalculatorState, type PlanWithState } from '@/models/plan'
import { findRarityGoal, saveRarityBatch } from '@/models/plan_rarity_goal'
import { findLadder } from '@/models/rarity_ladder'
import { withRecipeChoices } from '@/models/user_recipe_choice'
import { calculate } from '@/services/calculator/calculate'
import { emptyState, validateState } from '@/services/calculator/state_params'
import { inventoryScope, type InventoryScope } from '@/services/inventory/scope'
import { stockTotals } from '@/services/inventory/stock'
import { averages, batchesFor, CHANCE_STEPS, type Batch } from '@/services/rarity/batches'
import type { Ladder } from '@/services/rarity/ladder'
import {
  addBatch,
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
  }))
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
  // "(Mais eficiente)" (decided 2026-12-03): the fewest raw material units up to the chance;
  // a strategy too unlikely loses, and a tie marks none
  const units = strategies.map((s) =>
    s.tooUnlikely ? Infinity : s.materials.reduce((sum, m) => sum + m.needed, 0)
  )
  const best = Math.min(...units)
  const efficient =
    best < Infinity && units.filter((u) => u === best).length === 1
      ? strategies[units.indexOf(best)].strategy
      : null
  return {
    ladder,
    target,
    startingScrap,
    scope,
    strategies: strategies.map((s) => ({ ...s, efficient: s.strategy === efficient })),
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
