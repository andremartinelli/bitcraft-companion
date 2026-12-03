import { insertPlan, toCalculatorState, type PlanWithState } from '@/models/plan'
import {
  findRarityGoal,
  lastRarityBatch,
  saveRarityBatch,
  undoRarityBatchRow,
  type RarityGoal,
} from '@/models/plan_rarity_goal'
import { findLadder } from '@/models/rarity_ladder'
import { chanceLines, introPieceChance, type Noun } from '@/services/rarity/chance_text'
import type { RungInput } from '@/services/rarity/rung_view'
import { withRecipeChoices } from '@/models/user_recipe_choice'
import { calculate } from '@/services/calculator/calculate'
import { getRecipeGraph } from '@/services/calculator/recipe_graph'
import { emptyState, validateState } from '@/services/calculator/state_params'
import { inventoryScope, type InventoryScope } from '@/services/inventory/scope'
import { stockTotals } from '@/services/inventory/stock'
import QuickPlans, { quickPlanName, type MetalStyle } from '@/services/plans/quick_plans'
import { averages, batchesFor, CHANCE_STEPS, type Batch } from '@/services/rarity/batches'
import type { Ladder } from '@/services/rarity/ladder'
import {
  addBatch,
  clearWinner,
  goalLine,
  howTo,
  RARITY_SETS,
  rungRule,
  rarityName,
  STRATEGY_LABELS,
} from '@/services/rarity/plan_state'
import { simulate, STRATEGIES, type Simulation, type Strategy } from '@/services/rarity/simulate'

/**
 * The rarity calculator (/rarity): for a piece, or a set of them (a quick
 * plan: every tool of a tier, an armor set), and a rarity, how much to make
 * under each strategy, batch by batch, and the plan of a strategy. The page
 * and the actions run the same seeded simulation. A set's chance is for all
 * its pieces (decided 2026-12-03 with the owner).
 */

const SEED = 20261203
const RUNS = 4000

export interface RaritySet {
  key: (typeof RARITY_SETS)[number]
  tier: number
  style: MetalStyle
}

/** What to aim for: one piece, or a set */
export type RaritySubject = { itemId: number } | { set: RaritySet }

/** A piece of the goal and the scrap it counts first */
interface Piece {
  ladder: Ladder
  startingScrap: number[]
}

/** One piece under a strategy: its batches (each at its share of the set's chance) */
interface PieceReport extends Piece {
  batches: Batch[]
  average: Omit<Batch, 'chance'>
  solventIds: number[]
}

export interface StrategyReport {
  strategy: Strategy
  label: string
  /** Over 1% of some piece's runs need more than simulate's cap: no numbers */
  tooUnlikely: boolean
  pieces: PieceReport[]
  /** The pieces summed by tier (StrategyReport.tiers), one per chance step up to the chosen one */
  batches: Batch[]
  average: Omit<Batch, 'chance'> | null
  /** The solvents of every piece, in the order of Batch.solvents */
  solventIds: number[]
  howTo: string[]
}

/** The tiers of the pieces, bottom first (a set's pieces may start at different tiers) */
export function tiersOf(pieces: Piece[]) {
  return [...new Set(pieces.flatMap((p) => p.ladder.tiers.map((t) => t.tier)))].sort(
    (a, b) => a - b
  )
}

const KEYS = ['crafts', 'recrafts', 'scraps', 'scrapSpent'] as const

/** The pieces' quantities added up by tier and by solvent */
function sumPieces(
  parts: { ladder: Ladder; solventIds: number[]; values: Omit<Batch, 'chance'> }[],
  tiers: number[],
  solventIds: number[]
): Omit<Batch, 'chance'> {
  const total = {
    crafts: tiers.map(() => 0),
    recrafts: tiers.map(() => 0),
    scraps: tiers.map(() => 0),
    scrapSpent: tiers.map(() => 0),
    solvents: solventIds.map(() => 0),
  }
  for (const { ladder, solventIds: own, values } of parts) {
    ladder.tiers.forEach((tier, index) => {
      const at = tiers.indexOf(tier.tier)
      for (const key of KEYS) total[key][at] += values[key][index]
    })
    own.forEach((id, index) => (total.solvents[solventIds.indexOf(id)] += values.solvents[index]))
  }
  return total
}

/** Same numbers, same runs: the tools of a tier share their rolls, scrap and costs */
function simulationKey(piece: Piece, target: number, strategy: Strategy) {
  const tiers = piece.ladder.tiers.map((t) => [t.cap, t.craftUp, t.scrapYield, t.recraft])
  return JSON.stringify([tiers, target, strategy, piece.startingScrap])
}

/** The simulations the plan page asks for on every save; the oldest of 64 goes first */
class SimulationCache extends Map<string, Simulation | null> {
  override set(key: string, value: Simulation | null) {
    super.set(key, value)
    if (this.size > 64) this.delete(this.keys().next().value!)
    return this
  }
}
const simulationCache = new SimulationCache()

export function strategyReport(
  pieces: Piece[],
  target: number,
  strategy: Strategy,
  chance: number,
  memo: Map<string, Simulation | null> = simulationCache
): StrategyReport {
  const reports: PieceReport[] = []
  // The batch math of pieces with the same simulation is the same: do it once per call
  const solvents = new Map<string, number[]>()
  const math = new Map<string, { batches: Batch[]; average: Omit<Batch, 'chance'> } | null>()
  for (const piece of pieces) {
    const key = simulationKey(piece, target, strategy)
    if (!math.has(key)) {
      if (!memo.has(key))
        memo.set(key, simulate({ ...piece, target, strategy, runs: RUNS, seed: SEED }))
      const simulation = memo.get(key)!
      const batches = simulation && batchesFor(simulation, chance, pieces.length)
      math.set(key, simulation && batches ? { batches, average: averages(simulation) } : null)
      if (simulation) solvents.set(key, simulation.solventIds)
    }
    const done = math.get(key)
    if (!done) break
    reports.push({ ...piece, ...done, solventIds: solvents.get(key)! })
  }
  const tooUnlikely = reports.length < pieces.length
  const tiers = tiersOf(pieces)
  const solventIds = [...new Set(reports.flatMap((r) => r.solventIds))]
  const sum = (pick: (r: PieceReport) => Omit<Batch, 'chance'>) =>
    sumPieces(
      reports.map((r) => ({ ...r, values: pick(r) })),
      tiers,
      solventIds
    )
  const first = pieces[0].ladder
  const steps = howTo(first, target, strategy)
  return {
    strategy,
    label: STRATEGY_LABELS[strategy],
    tooUnlikely,
    pieces: reports,
    batches: tooUnlikely
      ? []
      : reports[0].batches.map((batch, index) => ({
          chance: batch.chance,
          ...sum((r) => r.batches[index]),
        })),
    average: tooUnlikely ? null : sum((r) => r.average),
    solventIds,
    howTo:
      pieces.length > 1
        ? [
            `Faça cada uma das ${pieces.length} peças assim, uma de cada vez (o exemplo é a ${first.tiers.at(-1)!.name}):`,
            ...steps,
          ]
        : steps,
  }
}

/**
 * The scrap they have counts first (decided 2026-12-03), split evenly between
 * the pieces that take the same scrap: 120 Sturdy Armor Scrap for a set of 6
 * pieces are 20 each.
 */
export function startingScrapOf(ladders: Ladder[], totals: Map<number, number>) {
  const sharing = new Map<number, number>()
  for (const ladder of ladders)
    for (const id of new Set(ladder.tiers.map((t) => t.scrapItemId)))
      if (id) sharing.set(id, (sharing.get(id) ?? 0) + 1)
  return ladders.map((ladder) =>
    ladder.tiers.map((tier) =>
      tier.scrapItemId
        ? Math.floor((totals.get(tier.scrapItemId) ?? 0) / sharing.get(tier.scrapItemId)!)
        : 0
    )
  )
}

/** The pieces' item ids: the one asked, or the set's from quick_plans */
async function itemIdsOf(subject: RaritySubject) {
  if ('itemId' in subject) return [subject.itemId]
  const { key, tier, style } = subject.set
  return (await new QuickPlans().items(key, tier, style)).map((item) => item.id)
}

const nounOf = (subject: RaritySubject): Noun =>
  'set' in subject && subject.set.key === 'tools' ? 'ferramenta' : 'peça'

/** "Ferramentas T3", or the piece's name */
function subjectName(subject: RaritySubject, ladders: Ladder[]) {
  return 'set' in subject
    ? quickPlanName(subject.set.key, subject.set.tier, subject.set.style)
    : ladders[0].tiers.at(-1)!.name
}

/** Every piece's ladder, and the rarities all of them reach; null when one has no rarity */
async function laddersOf(itemIds: number[]) {
  if (!itemIds.length) return null
  const ladders = await Promise.all(itemIds.map(findLadder))
  if (ladders.some((ladder) => !ladder)) return null
  const all = ladders as Ladder[]
  const rarities = all[0].targetRarities.filter((r) =>
    all.every((l) => l.targetRarities.includes(r))
  )
  return rarities.length ? { ladders: all, rarities } : null
}

async function piecesWithScrap(ladders: Ladder[], userId: number) {
  // Outside a plan: the account's character and its counted claims
  const scope = await inventoryScope(userId)
  const totals = await stockTotals(scope)
  const scrap = startingScrapOf(ladders, totals)
  return {
    scope,
    totals,
    pieces: ladders.map((ladder, index) => ({ ladder, startingScrap: scrap[index] })),
  }
}

/** The plan's state with a batch of every piece */
function stateWith(reports: PieceReport[], batch: (r: PieceReport) => Batch) {
  return reports.reduce(
    (state, r) => addBatch(state, r.ladder, r.solventIds, null, batch(r)),
    emptyState()
  )
}

/** The raw materials of a strategy's batches up to the chosen chance, from the calculator */
async function materialsOf(report: StrategyReport, userId: number, scope: InventoryScope) {
  if (report.tooUnlikely) return []
  const state = stateWith(report.pieces, (r) => r.batches.at(-1)!)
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
 * "Menos crafts no T<n>" (crafts at the target's tier). Each goes to the one
 * at least 10% below the other (clearWinner).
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

/** GET /rarity: null when the piece (or a piece of the set) has no rarity to roll */
export async function rarityPage(
  userId: number,
  subject: RaritySubject,
  target: number,
  chance: number
) {
  const found = await laddersOf(await itemIdsOf(subject))
  if (!found) return null
  const { ladders, rarities } = found
  if (!rarities.includes(target)) target = rarities.at(-1)!
  const { scope, totals, pieces } = await piecesWithScrap(ladders, userId)
  const memo = new Map<string, Simulation | null>()
  const strategies = await Promise.all(
    STRATEGIES.map(async (strategy) => {
      const report = strategyReport(pieces, target, strategy, chance, memo)
      return { ...report, materials: await materialsOf(report, userId, scope) }
    })
  )
  const tiers = tiersOf(pieces)
  const badges = badgesOf(strategies, (await getRecipeGraph()).hexCoinId, tiers.at(-1)!)
  const scrapIds = [...new Set(ladders.flatMap((l) => l.tiers.map((t) => t.scrapItemId)))]
  const itemNames = Object.assign({}, ...ladders.map((l) => l.itemNames)) as Record<number, string>
  return {
    name: subjectName(subject, ladders),
    pieceCount: ladders.length,
    target,
    rarities,
    tiers: tiers.map((tier) => ({
      tier,
      name: ladders.flatMap((l) => l.tiers).find((t) => t.tier === tier)!.name,
    })),
    itemNames,
    /** The scrap they have of the ladder's tiers, counted first */
    scrap: scrapIds
      .filter((id): id is number => id !== null && (totals.get(id) ?? 0) > 0)
      .map((id) => ({ name: itemNames[id], quantity: totals.get(id)! })),
    scope,
    chanceLines: chanceLines({
      steps: CHANCE_STEPS.filter((step) => step <= chance),
      pieces: ladders.length,
      noun: nounOf(subject),
      rarity: target,
      pieceName: subjectName(subject, ladders),
    }),
    introPieceChance: introPieceChance({
      chance,
      pieces: ladders.length,
      noun: nounOf(subject),
      rarity: target,
    }),
    // The pieces' ladders stay on the server
    strategies: strategies.map((s, index) => ({
      strategy: s.strategy,
      label: s.label,
      tooUnlikely: s.tooUnlikely,
      batches: s.batches,
      average: s.average,
      solventIds: s.solventIds,
      howTo: s.howTo,
      materials: s.materials,
      badges: badges[index],
    })),
  }
}

export type RarityPage = NonNullable<Awaited<ReturnType<typeof rarityPage>>>

/** The goal line of the notes: the batch is the furthest of the pieces' */
function lineOf(name: string, report: StrategyReport, target: number, batch: number) {
  const { length } = report.batches
  return goalLine(name, target, report.strategy, batch, length, report.batches[batch - 1].chance)
}

/**
 * "Criar plano": a normal plan with batch 1 of the strategy for every piece,
 * and its goal. The plan's id, or the message to show.
 */
export async function createRarityPlan(
  userId: number,
  input: { subject: RaritySubject; rarity: number; strategy: Strategy; chance: number }
): Promise<{ planId: number } | { error: string }> {
  const found = await laddersOf(await itemIdsOf(input.subject))
  if (!found || !found.rarities.includes(input.rarity))
    return { error: 'Esse item não chega a essa raridade.' }
  const { pieces } = await piecesWithScrap(found.ladders, userId)
  const report = strategyReport(pieces, input.rarity, input.strategy, input.chance)
  if (report.tooUnlikely) return { error: 'Essa estratégia é improvável demais para um plano.' }

  const { state, errors } = validateState(stateWith(report.pieces, (r) => r.batches[0]))
  if (errors.length) return { error: errors.join(' ') }
  const name = subjectName(input.subject, found.ladders)
  const set = 'set' in input.subject ? input.subject.set : null
  const plan = await insertPlan({
    name: `${name} (${rarityName(input.rarity)})`,
    notes: lineOf(name, report, input.rarity, 1),
    state,
    userId,
    rarityGoal: {
      rarity: input.rarity,
      strategy: input.strategy,
      chance: input.chance,
      quickPlan: set?.key ?? null,
      quickPlanTier: set?.tier ?? null,
      quickPlanStyle: set?.key === 'metal' ? set.style : null,
      pieces: {
        create: pieces.map((piece) => ({
          itemId: piece.ladder.tiers.at(-1)!.pieces[0],
          startingScrap: piece.startingScrap,
        })),
      },
    },
  })
  return { planId: plan.id }
}

/** The goal's subject, back from its row */
function subjectOf(goal: RarityGoal): RaritySubject {
  return goal.quickPlan
    ? {
        set: {
          key: goal.quickPlan as RaritySet['key'],
          tier: goal.quickPlanTier!,
          style: (goal.quickPlanStyle ?? 'Plated') as MetalStyle,
        },
      }
    : { itemId: goal.pieces[0].itemId }
}

/** "Ferramentas T3", or the piece's name */
function goalName(goal: RarityGoal) {
  const subject = subjectOf(goal)
  return 'set' in subject
    ? quickPlanName(subject.set.key, subject.set.tier, subject.set.style)
    : goal.pieces[0].item.name
}

function hrefOf(goal: RarityGoal) {
  const subject = subjectOf(goal)
  const what =
    'set' in subject
      ? `set=${subject.set.key}&tier=${subject.set.tier}` +
        (subject.set.key === 'metal' ? `&style=${subject.set.style}` : '')
      : `item=${subject.itemId}`
  return `/rarity?${what}&rarity=${goal.rarity}&chance=${goal.chance}`
}

/** One rung per tier of the pieces: its rule, its pieces and the Recrafts and Scraps the plan has there */
function rungsOf(
  goal: RarityGoal,
  noun: 'ferramenta' | 'peça',
  ladders: (Ladder | null)[]
): RungInput[] {
  if (ladders.some((ladder) => !ladder)) return []
  const pieces = goal.pieces.map((p, index) => ({
    ladder: ladders[index]!,
    startingScrap: p.startingScrap,
  }))
  const report = strategyReport(pieces, goal.rarity, goal.strategy, goal.chance)
  return tiersOf(pieces).map((tier) => {
    const having = pieces.flatMap((piece, i) => {
      const at = piece.ladder.tiers.findIndex((t) => t.tier === tier)
      return at < 0 ? [] : [{ piece, at, i }]
    })
    const first = having[0]
    const solvent = first.piece.ladder.tiers[first.at].recraft.find((r) => r)?.solvents[0]
    // Each piece's numbers at the batch it is on now
    const counts = report.tooUnlikely
      ? []
      : having.map(({ at, i }) => {
          const batch = report.pieces[i].batches[goal.pieces[i].batches - 1]
          return { recrafts: batch.recrafts[at], scraps: batch.scraps[at] }
        })
    const sum = (key: 'recrafts' | 'scraps') => counts.reduce((total, c) => total + c[key], 0)
    const same = counts.every(
      (c) => c.recrafts === counts[0].recrafts && c.scraps === counts[0].scraps
    )
    const [recrafts, scraps] = [sum('recrafts'), sum('scraps')]
    const each = counts.length === 1 ? '' : same ? ` de cada ${noun}` : ' no total'
    const [n, m] =
      same && counts.length ? [counts[0].recrafts, counts[0].scraps] : [recrafts, scraps]
    return {
      tier,
      name: first.piece.ladder.tiers[first.at].name.split(' ')[0],
      itemIds: having.map(({ piece, at }) => piece.ladder.tiers[at].pieces[0]),
      rule: rungRule(first.piece.ladder, first.at, goal.rarity, goal.strategy),
      numbers:
        counts.length && (n || m)
          ? `Neste plano: até ${n} Recrafts${n && solvent ? ` (com ${first.piece.ladder.itemNames[solvent.itemId]})` : ''} e ${m} Scraps${each}.`
          : null,
    }
  })
}

/** The plan's goal, its pieces and their batches, for the plan page; null for a plan that has none */
export async function rarityGoalSummary(planId: number) {
  const goal = await findRarityGoal(planId)
  if (!goal?.pieces.length) return null
  // A batch per chance step up to the chosen chance: no need to simulate
  const steps = CHANCE_STEPS.filter((step) => step <= goal.chance)
  const furthest = Math.max(...goal.pieces.map((p) => p.batches))
  const name = goalName(goal)
  const waiting = goal.pieces.filter((p) => !p.done && p.batches < steps.length)
  const open = goal.pieces.filter((p) => !p.done)
  const noun = goal.quickPlan === 'tools' ? 'ferramenta' : 'peça'
  const [ladders, undo] = await Promise.all([
    Promise.all(goal.pieces.map((p) => findLadder(p.itemId))),
    lastRarityBatch(planId),
  ])
  const rungs = rungsOf(goal, noun, ladders)
  const first = ladders[0]
  return {
    howTo: first ? howTo(first, goal.rarity, goal.strategy) : [],
    chance: {
      lines: chanceLines({
        steps,
        pieces: goal.pieces.length,
        noun,
        rarity: goal.rarity,
        pieceName: name,
      }),
      current: open.length ? Math.min(...open.map((p) => p.batches)) - 1 : steps.length - 1,
    },
    rungs,
    undoBatchId: undo?.id ?? null,
    line: goalLine(name, goal.rarity, goal.strategy, furthest, steps.length, steps[furthest - 1]),
    /** Only for a set: each piece, its batch and whether it came out */
    pieces:
      goal.pieces.length > 1
        ? goal.pieces.map((p) => ({
            itemId: p.itemId,
            name: p.item.name,
            batch: p.batches,
            chance: steps[p.batches - 1],
            done: p.done,
          }))
        : [],
    next:
      goal.pieces.length > 1
        ? waiting.length
          ? { pieces: waiting.length }
          : null
        : waiting.length
          ? { batch: waiting[0].batches + 1, chance: steps[waiting[0].batches] }
          : null,
    href: hrefOf(goal),
  }
}

/**
 * "Mais um lote": the next batch of every piece that hasn't come out and has
 * one, summed into the plan. The message to show, or null once it saved.
 */
export async function addRarityBatch(
  plan: Pick<PlanWithState, 'id' | 'notes' | 'items' | 'buildings' | 'choices' | 'ownedItems'>,
  userId: number
): Promise<string | null> {
  const goal = await findRarityGoal(plan.id)
  if (!goal?.pieces.length) return 'Este plano não tem meta de raridade.'
  const ladders = await Promise.all(goal.pieces.map((p) => findLadder(p.itemId)))
  if (ladders.some((ladder) => !ladder)) return 'Uma das peças não existe mais no jogo.'
  // Every piece, done or not: each one's share of the set's chance stays the same
  const pieces = goal.pieces.map((p, index) => ({
    ladder: ladders[index]!,
    startingScrap: p.startingScrap,
  }))
  const report = strategyReport(pieces, goal.rarity, goal.strategy, goal.chance)
  if (report.tooUnlikely)
    return 'Essa estratégia ficou improvável demais com os dados do jogo de agora.'

  let state = toCalculatorState(plan)
  const adding: { itemId: number; batches: number }[] = []
  goal.pieces.forEach((p, index) => {
    const r = report.pieces[index]
    const [previous, next] = [r.batches[p.batches - 1], r.batches[p.batches]]
    if (p.done || !previous || !next) return
    state = addBatch(state, r.ladder, r.solventIds, previous, next)
    adding.push({ itemId: p.itemId, batches: p.batches })
  })
  if (!adding.length)
    return goal.pieces.length > 1
      ? `Nenhuma peça precisa de mais um lote: as que faltam já têm todos até ${goal.chance}%.`
      : `O plano já tem todos os lotes até ${goal.chance}%.`

  const checked = validateState(state)
  if (checked.errors.length) return checked.errors.join(' ')
  // The goal line moves to the new batch; notes the owner rewrote stay as they are
  const furthest = Math.max(...goal.pieces.map((p) => p.batches))
  const after = Math.max(furthest, ...adding.map((a) => a.batches + 1))
  const name = goalName(goal)
  const before = lineOf(name, report, goal.rarity, furthest)
  const notes = plan.notes?.includes(before)
    ? plan.notes.replace(before, lineOf(name, report, goal.rarity, after))
    : undefined
  const saved = await saveRarityBatch(plan.id, adding, checked.state, userId, notes)
  return saved ? null : 'Outro lote acabou de entrar neste plano.'
}

/**
 * "Voltar um lote": reverses the last "Mais um lote" row, taking each piece it
 * moved (done or not) one batch down. The message to show, or null once it saved.
 */
export async function undoRarityBatch(
  plan: Pick<PlanWithState, 'id' | 'notes' | 'items' | 'buildings' | 'choices' | 'ownedItems'>,
  userId: number,
  batchId: number
): Promise<string | null> {
  const [goal, row] = await Promise.all([findRarityGoal(plan.id), lastRarityBatch(plan.id)])
  if (!goal?.pieces.length || !row) return 'Este plano não tem lote para voltar.'
  // Only the batch the person saw: someone else may have added or undone one since
  if (row.id !== batchId) return 'Outro lote acabou de mudar neste plano.'
  const ladders = await Promise.all(goal.pieces.map((p) => findLadder(p.itemId)))
  if (ladders.some((ladder) => !ladder)) return 'Uma das peças não existe mais no jogo.'
  const report = strategyReport(
    goal.pieces.map((p, index) => ({ ladder: ladders[index]!, startingScrap: p.startingScrap })),
    goal.rarity,
    goal.strategy,
    goal.chance
  )
  if (report.tooUnlikely)
    return 'Essa estratégia ficou improvável demais com os dados do jogo de agora.'

  let state = toCalculatorState(plan)
  const taking = new Map<number, number>()
  goal.pieces.forEach((p, index) => {
    if (!row.itemIds.includes(p.itemId)) return
    const [current, previous] = [
      report.pieces[index].batches[p.batches - 1],
      report.pieces[index].batches[p.batches - 2],
    ]
    if (!current || !previous) return
    state = addBatch(
      state,
      report.pieces[index].ladder,
      report.pieces[index].solventIds,
      current,
      previous
    )
    taking.set(p.itemId, p.batches)
  })
  // A row whose pieces are all at batch 1 (the simulation changed): nothing can go back
  if (!taking.size) return 'Este plano não tem lote para voltar.'

  const checked = validateState(state)
  if (checked.errors.length) return checked.errors.join(' ')
  // The goal line moves back to the furthest batch left; notes the owner rewrote stay as they are
  const furthest = Math.max(...goal.pieces.map((p) => p.batches))
  const after = Math.max(
    ...goal.pieces.map((p) => (taking.has(p.itemId) ? p.batches - 1 : p.batches))
  )
  const name = goalName(goal)
  const before = lineOf(name, report, goal.rarity, furthest)
  const notes = plan.notes?.includes(before)
    ? plan.notes.replace(before, lineOf(name, report, goal.rarity, after))
    : undefined
  const saved = await undoRarityBatchRow(plan.id, row, taking, checked.state, userId, notes)
  return saved ? null : 'Outro lote acabou de mudar neste plano.'
}
