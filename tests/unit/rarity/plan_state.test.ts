import { describe, expect, test } from 'vitest'
import { buildLadder } from '@/services/rarity/ladder'
import {
  addBatch,
  batchTargets,
  clearWinner,
  goalLine,
  howTo,
  rungRule,
} from '@/services/rarity/plan_state'
import { emptyState } from '@/services/calculator/state_params'
import { piece, solvent, wovenShorts } from './fixtures'

const ladder = buildLadder(wovenShorts(3))!
const solventIds = [solvent(2), solvent(3)]
const batch = (crafts: number[], solvents: number[]) => ({ crafts, solvents })

describe('batchTargets', () => {
  test('the top piece, the pieces that stay below, and the solvents; never scrap', () => {
    // 11 Simple crafts, 4 of which go up to Sturdy: 4 Sturdy + 7 Simple
    expect(batchTargets(ladder, solventIds, batch([11, 11, 4], [2, 3]))).toEqual(
      new Map([
        [piece(2, 0), 7],
        [piece(3, 0), 4],
        [solvent(2), 2],
        [solvent(3), 3],
      ])
    )
  })
})

describe('addBatch', () => {
  test('the first batch: its targets, and "já tenho" 0 for the ladder pieces', () => {
    const state = addBatch(emptyState(), ladder, solventIds, null, batch([8, 8, 8], [0, 2]))
    expect(state.targets).toEqual([
      { itemId: piece(3, 0), quantity: 8 },
      { itemId: solvent(3), quantity: 2 },
    ])
    expect(state.owned).toEqual({ [piece(1, 0)]: 0, [piece(2, 0)]: 0, [piece(3, 0)]: 0 })
  })

  test("the next batch adds only what it has more, summed with the plan's own targets", () => {
    const first = batch([8, 8, 8], [0, 2])
    const state = addBatch(emptyState(), ladder, solventIds, null, first)
    state.targets.push({ itemId: 999, quantity: 5 })
    const next = addBatch(state, ladder, solventIds, first, batch([12, 12, 12], [0, 3]))
    expect(next.targets).toEqual([
      { itemId: piece(3, 0), quantity: 12 },
      { itemId: solvent(3), quantity: 3 },
      { itemId: 999, quantity: 5 },
    ])
  })
})

describe('texts', () => {
  test('the goal line', () => {
    expect(goalLine('Sturdy Woven Shorts', 2, 'final', 1, 3, 50)).toBe(
      'Raridade: Sturdy Woven Shorts (Raro), só no tier final, lote 1 de 3 (até 50%).'
    )
  })

  test('the how-to names the tiers and what goes up', () => {
    const final = howTo(ladder, 2, 'final').join('\n')
    expect(final).toContain('Rough')
    expect(final).toContain('Rara')
    const steps = howTo(ladder, 2, 'ladder').join('\n')
    expect(steps).toMatch(/só sobe a que sair Incomum/i)
    expect(howTo(ladder, 2, 'ladder').filter((s) => s.includes('Recraft')).length).toBe(1)
  })

  test('the middle rung uses the feminine rarity', () => {
    const ladder4 = buildLadder(wovenShorts(4))!
    expect(rungRule(ladder4, 2, 3, 'ladder')[0]).toMatch(/só sobe a que sair Rara\./i)
  })

  test('the rule of each rung', () => {
    expect(rungRule(ladder, 0, 2, 'ladder')[0]).toBe(
      'Fabrique. No T1 toda peça sai Comum: todas sobem para o degrau 2.'
    )
    const mid = rungRule(ladder, 1, 2, 'ladder').join('\n')
    expect(mid).toMatch(/só sobe a que sair Incomum/i)
    expect(mid).toContain('Recraft')
    const midFinal = rungRule(ladder, 1, 2, 'final').join('\n')
    expect(midFinal).toMatch(/todas sobem, qualquer raridade/i)
    expect(midFinal).not.toContain('Recraft')
    const top = rungRule(ladder, 2, 2, 'ladder')[0]
    expect(top).toMatch(/só com as Simple que saíram Incomuns/i)
    expect(top).toMatch(/pare quando sair Rara/i)
  })
})

describe('clearWinner', () => {
  test('the lower one, only when at least 10% below the other', () => {
    expect(clearWinner([8632, 10423])).toBe(0)
    expect(clearWinner([153754, 140229])).toBeNull() // 9% below
    expect(clearWinner([100, 90])).toBe(1)
    expect(clearWinner([0, 0])).toBeNull()
    expect(clearWinner([0, 5])).toBe(0)
    expect(clearWinner([null, 5])).toBeNull()
  })
})
