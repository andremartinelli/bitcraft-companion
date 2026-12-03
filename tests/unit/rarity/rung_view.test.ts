import { describe, expect, it } from 'vitest'
import { rungView } from '@/services/rarity/rung_view'
import type { CalculatorPanel } from '@/services/calculator/presenter'

type Step = CalculatorPanel['rounds'][number]['steps'][number]
const step = (itemId: number, round: number, done = false) =>
  ({ itemId, round, done, ready: false, recipe: { skillName: 'Smithing' } }) as unknown as Step
const panelOf = (steps: Step[]) =>
  ({ rounds: steps.map((s) => ({ round: s.round + 1, steps: [s] })) }) as unknown as Pick<
    CalculatorPanel,
    'rounds'
  >
const rung = (tier: number, itemIds: number[]) => ({
  tier,
  name: `T${tier}`,
  itemIds,
  rule: [],
  numbers: null,
})

describe('rungView', () => {
  const panel = panelOf([step(1, 2), step(10, 8, true), step(20, 9), step(30, 3)])

  it('puts each rung piece in its rung and renumbers the rest from 2', () => {
    const view = rungView(panel, [rung(1, [10]), rung(2, [20])])
    expect(view.rungs.map((r) => r.steps.map((s) => s.itemId))).toEqual([[10], [20]])
    expect(view.prepRounds.map((r) => [r.round, r.steps.map((s) => s.itemId)])).toEqual([
      [2, [1]],
      [3, [30]],
    ])
  })

  it('is complete only when every step is done', () => {
    const [t1, t2] = rungView(panel, [rung(1, [10]), rung(2, [20])]).rungs
    expect([t1.complete, t2.complete]).toEqual([true, false])
    expect(t1.countLabel).toBe('1 item · 1 completo')
  })

  it('keeps a step of an item in no rung in prep', () => {
    expect(rungView(panel, [rung(1, [10])]).prepRounds.flatMap((r) => r.steps).length).toBe(3)
  })
})
