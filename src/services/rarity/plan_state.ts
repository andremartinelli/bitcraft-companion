import { rarityLabel } from '@/lib/format'
import type { CalculatorState } from '@/services/calculator/production_planner'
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

const keepAndRecraft = (name: string) =>
  `Guarde a melhor ${name} abaixo disso e desmanche as outras (Scrap, na Scrap Bench); ` +
  'uma melhor que a guardada fica, e a antiga vira sucata. Quando a sucata do tier pagar, ' +
  'faça Recraft da guardada (sucata + Reforging Solvent). Se falhar, ela volta igual e dá para tentar de novo.'

/** The strategy's rules for this piece, as steps in Portuguese */
export function howTo(ladder: Ladder, target: number, strategy: Strategy): string[] {
  const [bottom, ...rest] = ladder.tiers
  const top = ladder.tiers.at(-1)!
  const wanted = rarityName(target)
  if (strategy === 'final') {
    return [
      `Fabrique uma ${bottom.name} e suba-a tier por tier até ${top.name}, uma de cada vez.`,
      `Saiu ${top.name} ${wanted}: pronto, pare.`,
      keepAndRecraft(top.name),
      'Acabou o lote sem ela? Adicione mais um lote ao plano.',
    ]
  }
  return [
    `Fabrique ${bottom.name} e suba cada uma para ${rest[0].name}.`,
    ...rest.slice(0, -1).map((tier) => {
      const needed = Math.min(target, tier.cap)
      return `No ${tier.name}, só sobe a que sair ${rarityName(needed)}. ${keepAndRecraft(tier.name)}`
    }),
    `No ${top.name}, pare quando sair ${wanted}. ${keepAndRecraft(top.name)}`,
    'Acabou o lote sem ela? Adicione mais um lote ao plano.',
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
