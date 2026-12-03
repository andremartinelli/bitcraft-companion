import { describe, expect, test } from 'vitest'
import { buildLadder, type Ladder } from '@/services/rarity/ladder'
import { simulate, type SimulationInput } from '@/services/rarity/simulate'
import { solvent, wovenShorts } from './fixtures'

const ladder = (top: number) => buildLadder(wovenShorts(top))!

const run = (input: Partial<SimulationInput> & Pick<SimulationInput, 'ladder' | 'target'>) =>
  simulate({ strategy: 'final', startingScrap: [], runs: 4000, seed: 1, ...input })

const mean = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length
const meanOf = (
  result: ReturnType<typeof simulate>,
  pick: (r: NonNullable<typeof result>['runs'][number]) => number
) => mean(result!.runs.map(pick))

/** No scrap at all: each chain is a coin flip, 30% × 15% for a Rare T3 */
function withoutScrap(l: Ladder): Ladder {
  return { ...l, tiers: l.tiers.map((t) => ({ ...t, scrapYield: t.scrapYield.map(() => 0) })) }
}

describe('simulate', () => {
  test('without scrap, a Rare T3 takes 22.2 chains on average, 51 for 90%', () => {
    const result = run({ ladder: withoutScrap(ladder(3)), target: 2, runs: 20000 })!
    const chains = result.runs.map((r) => r.crafts[0]).sort((a, b) => a - b)
    expect(mean(chains)).toBeCloseTo(1 / 0.045, 0)
    // Closed form: 1 - 0.955^n >= 90% from n = 51
    expect(chains[Math.ceil(0.9 * chains.length) - 1]).toBeGreaterThanOrEqual(49)
    expect(chains[Math.ceil(0.9 * chains.length) - 1]).toBeLessThanOrEqual(53)
    expect(result.runs.every((r) => r.recrafts.every((n) => n === 0))).toBe(true)
  })

  test('Rare T3 at the final tier: 11 crafts per tier, 3.4 Recrafts at T3', () => {
    const result = run({ ladder: ladder(3), target: 2 })
    for (const tier of [0, 1, 2])
      expect(meanOf(result, (r) => r.crafts[tier])).toBeCloseTo(11, -0.5)
    expect(meanOf(result, (r) => r.recrafts[1])).toBe(0)
    expect(meanOf(result, (r) => r.recrafts[2])).toBeCloseTo(3.4, 0)
  })

  test('Rare T3 step by step: 14, 14, 5 crafts; 2.5 Recrafts at T2, 1.7 at T3', () => {
    const result = run({ ladder: ladder(3), target: 2, strategy: 'ladder' })
    expect(meanOf(result, (r) => r.crafts[0])).toBeCloseTo(14, -0.5)
    expect(meanOf(result, (r) => r.crafts[1])).toBeCloseTo(14, -0.5)
    expect(meanOf(result, (r) => r.crafts[2])).toBeCloseTo(5, -0.5)
    expect(meanOf(result, (r) => r.recrafts[1])).toBeCloseTo(2.5, 0)
    expect(meanOf(result, (r) => r.recrafts[2])).toBeCloseTo(1.7, 0)
  })

  test('Epic T4 at the final tier: 53 crafts per tier, 13 Recrafts at T4', () => {
    const result = run({ ladder: ladder(4), target: 3 })
    expect(meanOf(result, (r) => r.crafts[3]) / 53).toBeCloseTo(1, 1)
    expect(meanOf(result, (r) => r.recrafts[3]) / 13).toBeCloseTo(1, 1)
  })

  test('counts solvents and Scraps', () => {
    const result = run({ ladder: ladder(3), target: 2 })!
    const t3 = result.solventIds.indexOf(solvent(3))
    for (const r of result.runs) expect(r.solvents[t3]).toBe(r.recrafts[2])
    expect(meanOf(result, (r) => r.scraps[2])).toBeGreaterThan(5)
  })

  test('the scrap they have pays Recrafts first', () => {
    const none = meanOf(run({ ladder: ladder(3), target: 2 }), (r) => r.crafts[2])
    const lots = meanOf(
      run({ ladder: ladder(3), target: 2, startingScrap: [0, 0, 10000] }),
      (r) => r.crafts[2]
    )
    expect(lots).toBeLessThan(none / 3)
  })

  test('the same seed gives the same runs', () => {
    expect(run({ ladder: ladder(3), target: 2, runs: 50 })).toEqual(
      run({ ladder: ladder(3), target: 2, runs: 50 })
    )
  })

  test('too unlikely: null when over 1% of the runs go past the cap', () => {
    expect(run({ ladder: ladder(4), target: 3, maxActions: 50 })).toBeNull()
  })

  test('a few runs past the cap fit no batch, but the strategy stays', () => {
    const result = run({ ladder: ladder(3), target: 2, maxActions: 200 })!
    const unfinished = result.runs.filter((r) => !r.finished).length
    expect(unfinished).toBeGreaterThan(0)
    expect(unfinished).toBeLessThanOrEqual(result.runs.length * 0.01)
  })

  test('stops at the action budget, after the minimum of runs', () => {
    expect(run({ ladder: ladder(4), target: 3, runs: 100_000 })!.runs.length).toBeLessThan(100_000)
  })
})
