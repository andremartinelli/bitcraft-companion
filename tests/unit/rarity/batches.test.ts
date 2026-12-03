import { describe, expect, test } from 'vitest'
import { batchesFor, CHANCE_STEPS, jointChance } from '@/services/rarity/batches'
import type { Simulation } from '@/services/rarity/simulate'
import { buildLadder } from '@/services/rarity/ladder'
import { simulate } from '@/services/rarity/simulate'
import { wovenShorts } from './fixtures'

const simulation = (strategy: 'final' | 'ladder') =>
  simulate({
    ladder: buildLadder(wovenShorts(3))!,
    target: 2,
    strategy,
    startingScrap: [],
    runs: 4000,
    seed: 7,
  })!

describe('batchesFor', () => {
  test('one batch per chance step, up to the chosen one', () => {
    expect(batchesFor(simulation('final'), 90)!.map((b) => b.chance)).toEqual([50, 75, 90])
    expect(batchesFor(simulation('final'), 99)!.map((b) => b.chance)).toEqual(CHANCE_STEPS)
  })

  test("each batch's quantities finish at least its chance of runs, all of them at once", () => {
    for (const strategy of ['final', 'ladder'] as const) {
      const sim = simulation(strategy)
      for (const batch of batchesFor(sim, 99)!) {
        expect(jointChance(sim, batch)).toBeGreaterThanOrEqual(batch.chance / 100)
        // Not much more than needed
        expect(jointChance(sim, batch)).toBeLessThan(batch.chance / 100 + 0.05)
      }
    }
  })

  test('the batches only grow', () => {
    const batches = batchesFor(simulation('ladder'), 99)!
    for (let i = 1; i < batches.length; i++) {
      for (const key of ['crafts', 'recrafts', 'solvents'] as const)
        batches[i][key].forEach((value, tier) =>
          expect(value).toBeGreaterThanOrEqual(batches[i - 1][key][tier])
        )
    }
  })

  test('a set: every piece reaches step^(1/pieces), so the set reaches the step', () => {
    const sim = simulation('final')
    const [one, twelve] = [batchesFor(sim, 90)!, batchesFor(sim, 90, 12)!]
    for (const [index, batch] of twelve.entries()) {
      expect(jointChance(sim, batch) ** 12).toBeGreaterThanOrEqual(batch.chance / 100)
      expect(batch.crafts[2]).toBeGreaterThan(one[index].crafts[2])
    }
  })

  test('null when a level is out of reach of the runs', () => {
    const sim = simulation('final')
    const capped = { ...sim, runs: sim.runs.map((run, i) => ({ ...run, finished: i % 50 !== 0 })) }
    expect(batchesFor(capped, 99)).toBeNull()
    expect(batchesFor(capped, 95)).not.toBeNull()
  })

  test('closed form without scrap: 90% of Rare T3 chains takes 51', () => {
    // 1 - 0.955^n: every run is a number of chains, each one craft per tier
    const runs = Array.from({ length: 100_000 }, (_, i) => {
      const chains = Math.ceil(Math.log(1 - (i + 0.5) / 100_000) / Math.log(0.955))
      return {
        finished: true,
        crafts: [chains, chains, chains],
        recrafts: [0, 0, 0],
        scraps: [0, 0, 0],
        scrapSpent: [0, 0, 0],
        solvents: [],
      }
    })
    const sim: Simulation = { runs, solventIds: [] }
    expect(batchesFor(sim, 90)!.at(-1)!.crafts).toEqual([51, 51, 51])
  })
})
