import type { RunResult, Simulation } from '@/services/rarity/simulate'

/**
 * Batches are chance steps (decided 2026-12-03): batch 1 reaches 50%, then
 * 75%, 90%, 95% and 99%, up to the chosen chance. Each batch's quantities
 * are cumulative, and its chance is joint: the share of simulated runs that
 * finish within all of them at once (crafts of every tier and every solvent,
 * the only things the plan makes).
 *
 * The quantities of a step are the per-dimension quantiles at one common
 * level, the lowest whose joint share reaches the step; so they only grow
 * from one step to the next.
 */

export const CHANCE_STEPS = [50, 75, 90, 95, 99]
export type Chance = (typeof CHANCE_STEPS)[number]

export interface Batch {
  /** The step, in percent */
  chance: number
  /** Cumulative, by tier index */
  crafts: number[]
  recrafts: number[]
  scraps: number[]
  scrapSpent: number[]
  /** Cumulative, by Simulation.solventIds */
  solvents: number[]
}

const KEYS = ['crafts', 'recrafts', 'scraps', 'scrapSpent', 'solvents'] as const

/** The run finishes within the batch: no more crafts nor solvents than it has */
const fits = (run: RunResult, batch: Pick<Batch, 'crafts' | 'solvents'>) =>
  run.finished &&
  run.crafts.every((n, tier) => n <= batch.crafts[tier]) &&
  run.solvents.every((n, index) => n <= batch.solvents[index])

/** Share of runs that finish within the batch's quantities */
export function jointChance(simulation: Simulation, batch: Pick<Batch, 'crafts' | 'solvents'>) {
  return simulation.runs.filter((run) => fits(run, batch)).length / simulation.runs.length
}

/**
 * For a set of `pieces` crafted apart, a step's chance is for all of them:
 * each piece needs step^(1/pieces) (90% for 12 tools: 99.1% each). Null when
 * some step can't be reached: the runs past the action cap are too many.
 */
export function batchesFor(simulation: Simulation, chance: number, pieces = 1): Batch[] | null {
  const { runs } = simulation
  // Each dimension sorted, to read its quantile at a level (an index)
  const sorted = Object.fromEntries(
    KEYS.map((key) => [
      key,
      runs[0][key].map((_, d) => runs.map((run) => run[key][d]).sort((a, b) => a - b)),
    ])
  ) as Record<(typeof KEYS)[number], number[][]>
  const at = (level: number) =>
    Object.fromEntries(
      KEYS.map((key) => [key, sorted[key].map((values) => values[level])])
    ) as Omit<Batch, 'chance'>

  const batches: Batch[] = []
  for (const step of CHANCE_STEPS.filter((s) => s <= chance)) {
    const needed = (step / 100) ** (1 / pieces)
    // The joint share only grows with the level: the lowest level that reaches the step
    let low = 0
    let high = runs.length - 1
    while (low < high) {
      const middle = Math.floor((low + high) / 2)
      if (jointChance(simulation, at(middle)) >= needed) high = middle
      else low = middle + 1
    }
    if (jointChance(simulation, at(low)) < needed) return null
    batches.push({ chance: step, ...at(low) })
  }
  return batches
}

/** The average of each quantity over the runs */
export function averages(simulation: Simulation): Omit<Batch, 'chance'> {
  const { runs } = simulation
  return Object.fromEntries(
    KEYS.map((key) => [
      key,
      runs[0][key].map((_, d) => runs.reduce((sum, run) => sum + run[key][d], 0) / runs.length),
    ])
  ) as Omit<Batch, 'chance'>
}
