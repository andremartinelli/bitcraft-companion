import { rarityLabel } from '@/lib/format'
import type { CalculatorState } from '@/services/calculator/production_planner'
import { rarityFeminine } from '@/services/rarity/chance_text'
import { RARITIES, type Ladder } from '@/services/rarity/ladder'
import type { Strategy } from '@/services/rarity/simulate'

/**
 * A rarity batch as a plan's targets. A Craft of tier t takes a piece of
 * tier t - 1, so the crafts of every tier come from the top piece plus the
 * pieces that stay below: 11 Simple crafts with 4 going up to Sturdy are
 * 4 Sturdy + 7 Simple. The plan makes the real Common piece of each tier
 * (one craft counts as one, recipe_graph's rarityFloor). The Recrafts'
 * solvents are targets too; scrap never is: it comes from the failures.
 */

type Quantities = { crafts: number[]; solvents: number[] }

export function batchTargets(ladder: Ladder, solventIds: number[], batch: Quantities) {
  const targets = new Map<number, number>()
  ladder.tiers.forEach((tier, index) => {
    const staying = batch.crafts[index] - (batch.crafts[index + 1] ?? 0)
    if (staying > 0) targets.set(tier.pieces[0], staying)
  })
  solventIds.forEach((id, index) => {
    if (batch.solvents[index] > 0) targets.set(id, batch.solvents[index])
  })
  return targets
}

/**
 * The plan with one more batch: what it has more than the previous one, summed
 * by item with the plan's targets. "Já tenho" is 0 for the ladder's pieces:
 * the simulation already counts the pieces a batch leaves behind. Solvents
 * keep the inventory.
 */
export function addBatch(
  state: CalculatorState,
  ladder: Ladder,
  solventIds: number[],
  previous: Quantities | null,
  batch: Quantities
): CalculatorState {
  const before = previous ? batchTargets(ladder, solventIds, previous) : new Map<number, number>()
  const quantities = new Map(state.targets.map((t) => [t.itemId, t.quantity]))
  const added = new Map([...before].map(([id, quantity]) => [id, -quantity]))
  for (const [id, quantity] of batchTargets(ladder, solventIds, batch))
    added.set(id, (added.get(id) ?? 0) + quantity)

  // The plan's order, then the batch's new items; a quantity a batch takes back can drop one
  const targets = [...new Set([...quantities.keys(), ...added.keys()])]
    .map((itemId) => ({
      itemId,
      quantity: (quantities.get(itemId) ?? 0) + (added.get(itemId) ?? 0),
    }))
    .filter((t) => t.quantity > 0)
  const owned = { ...state.owned }
  for (const tier of ladder.tiers) owned[tier.pieces[0]] = 0
  return { ...state, targets, owned }
}

/** A quick plan of rarity: the sets and tools of services/plans/quick_plans */
export const RARITY_SETS = ['leather', 'cloth', 'metal', 'tools'] as const

export const STRATEGY_LABELS: Record<Strategy, string> = {
  final: 'Só no tier final',
  ladder: 'Degrau por degrau',
}

/** "Raro"; Common, which rarityLabel leaves out, is "Comum" */
export const rarityName = (rarity: number) => rarityLabel(RARITIES[rarity]) ?? 'Comum'

/** "Raridade: Sturdy Woven Shorts (Raro), só no tier final, lote 1 de 3 (até 50%)." */
export function goalLine(
  name: string,
  target: number,
  strategy: Strategy,
  batch: number,
  batches: number,
  chance: number
) {
  return (
    `Raridade: ${name} (${rarityName(target)}), ` +
    `${STRATEGY_LABELS[strategy].toLowerCase()}, lote ${batch} de ${batches} (até ${chance}%).`
  )
}

const KEEP_AND_RECRAFT =
  'Das outras: guarde a melhor e desmanche o resto (Scrap). Quando a sucata pagar, ' +
  'faça Recraft da guardada (sucata + Reforging Solvent); se falhar, ela volta igual.'

/** The material word of a tier: "Pyrelite" of "Pyrelite Axe", so one rule fits every piece of a set */
const material = (tier: Ladder['tiers'][number]) => tier.name.split(' ')[0]

/** The rarity a piece of this tier needs to go up (the target, or the most the tier can give) */
const neededAt = (ladder: Ladder, index: number, target: number) =>
  Math.min(target, ladder.tiers[index].cap)

/** What differs at this rung, without the keep/scrap/Recraft line */
function rungBody(ladder: Ladder, index: number, target: number, strategy: Strategy): string[] {
  const below = material(ladder.tiers[Math.max(index - 1, 0)])
  if (index === 0)
    return [
      `Fabrique. No T${ladder.tiers[0].tier} toda peça sai Comum: todas sobem para o degrau 2.`,
    ]
  if (index < ladder.tiers.length - 1) {
    return strategy === 'final'
      ? [`Fabrique a partir das ${below}. Todas sobem, qualquer raridade: não desmanche aqui.`]
      : [
          `Fabrique a partir das ${below}. Só sobe a que sair ${rarityFeminine(neededAt(ladder, index, target), false)}.`,
        ]
  }
  const from =
    strategy === 'final'
      ? `Fabrique a partir das ${below}`
      : `Fabrique só com as ${below} que saíram ${rarityFeminine(neededAt(ladder, index - 1, target), true)}`
  return [`${from}. Pare quando sair ${rarityFeminine(target, false)}.`]
}

/** The rule lines of the rung at ladder.tiers[index] */
export function rungRule(
  ladder: Ladder,
  index: number,
  target: number,
  strategy: Strategy
): string[] {
  const keeps = index === ladder.tiers.length - 1 || (index > 0 && strategy === 'ladder')
  return [...rungBody(ladder, index, target, strategy), ...(keeps ? [KEEP_AND_RECRAFT] : [])]
}

/** The strategy's rules for this piece, as steps in Portuguese: what differs per tier, then the keep rule once */
export function howTo(ladder: Ladder, target: number, strategy: Strategy): string[] {
  return [
    ...ladder.tiers.flatMap((_, index) => rungBody(ladder, index, target, strategy)),
    // No "Das outras:" here: nothing before it says which ones
    'Em cada degrau, das peças que não sobem: guarde a melhor e desmanche o resto (Scrap, na Scrap Bench). ' +
      'Quando a sucata pagar, faça Recraft da guardada (sucata + Reforging Solvent); se falhar, ela volta igual. ' +
      'Se sair uma melhor que a guardada, ela passa a ser a guardada.',
    'Acabou o lote sem ela? Use "Mais um lote" no plano.',
  ]
}

/** A label goes to the strategy at least 10% below the other: smaller gaps are noise of the simulation */
const MARGIN = 0.9

/**
 * Which strategy is clearly better on a measure (lower is better): the index
 * of the one at most 90% of every other, or null (a tie, a small gap, or a
 * strategy without numbers)
 */
export function clearWinner(values: (number | null)[]): number | null {
  if (values.some((value) => value === null)) return null
  const numbers = values as number[]
  const best = Math.min(...numbers)
  const index = numbers.indexOf(best)
  const others = numbers.filter((_, i) => i !== index)
  return others.every((other) => best < other && best <= other * MARGIN) ? index : null
}
