import { beforeEach, describe, expect, test } from 'vitest'
import { db } from '@/lib/db'
import { findPlan, toCalculatorState } from '@/models/plan'
import { saveRarityBatch } from '@/models/plan_rarity_goal'
import { calculate } from '@/services/calculator/calculate'
import {
  addRarityBatch,
  createRarityPlan,
  rarityGoalSummary,
  rarityPage,
} from '@/services/rarity/rarity_calculator'
import { importTables, withWovenShorts } from '../../helpers/game_data'

const idOf = async (gameId: number) =>
  (await db.item.findUniqueOrThrow({ where: { kind_gameId: { kind: 'item', gameId } } })).id

/** The plan's targets as "game id × quantity", sorted */
async function targetsOf(planId: number) {
  const items = await db.planItem.findMany({ where: { planId }, include: { item: true } })
  return items.map((i) => `${i.item.gameId}x${i.quantity}`).sort()
}

describe('rarity calculator', () => {
  let userId: number
  beforeEach(async () => {
    await importTables(withWovenShorts())
    userId = (await db.user.create({ data: { email: 'raridade@example.com', password: '-' } })).id
  })

  test('the page: both strategies, batches up to the chance, raw materials', async () => {
    const page = (await rarityPage(userId, await idOf(9125), 2, 90))!
    expect(page.strategies.map((s) => [s.strategy, s.batches.map((b) => b.chance)])).toEqual([
      ['final', [50, 75, 90]],
      ['ladder', [50, 75, 90]],
    ])
    // Without a character, no scrap to start with
    expect(page.startingScrap).toEqual([0, 0, 0])
    const final = page.strategies[0]
    expect(final.average!.crafts[2]).toBeGreaterThan(8)
    // Rough Plank, the shorts' input in the fixture, comes from Rough Wood Trunk
    expect(final.materials.map((m) => m.name)).toContain('Rough Wood Trunk')
    // Each label goes to at most one strategy
    const labels = page.strategies.flatMap((s) => s.badges)
    expect(new Set(labels).size).toBe(labels.length)
    const units = page.strategies.map((s) => s.materials.reduce((sum, m) => sum + m.needed, 0))
    const fewer = page.strategies.find((s) => s.badges.includes('Menos matéria-prima'))
    if (fewer) expect(fewer).toBe(page.strategies[units.indexOf(Math.min(...units))])
    // Step by step makes far fewer Sturdy (T3) crafts
    expect(page.strategies[1].badges).toContain('Menos crafts no T3')
  })

  test('creates the plan with batch 1 and its goal, then adds the next batch', async () => {
    const created = await createRarityPlan(userId, {
      itemId: await idOf(9126),
      rarity: 2,
      strategy: 'final',
      chance: 90,
    })
    if (!('planId' in created)) throw new Error(created.error)

    const plan = (await findPlan(created.planId))!
    expect(plan.name).toBe('Sturdy Woven Shorts (Raro)')
    expect(plan.notes).toContain('lote 1 de 3 (até 50%)')
    expect(plan.notes).toContain('Como fazer:')
    const first = await targetsOf(plan.id)
    // Final tier: only the Sturdy piece, and the T3 solvents for the Recrafts; never scrap
    expect(first[0]).toMatch(/^9120x\d+$/)
    expect(first.every((t) => /^(9120|9196)x/.test(t))).toBe(true)
    // The ladder's pieces: "já tenho" 0, so the inventory doesn't count them twice
    const owned = toCalculatorState(plan).owned
    expect(owned[await idOf(9120)]).toBe(0)
    expect(owned[await idOf(9110)]).toBe(0)

    // The calculator makes the whole chain from it
    const panel = await calculate(toCalculatorState(plan), { playerIds: [], claimIds: [] })
    expect(panel.materials.map((m) => m.item.name)).toContain('Rough Wood Trunk')

    expect(await rarityGoalSummary(plan.id)).toMatchObject({
      line: 'Raridade: Sturdy Woven Shorts (Raro), só no tier final, lote 1 de 3 (até 50%).',
      next: { batch: 2, chance: 75 },
    })

    expect(await addRarityBatch(plan, userId)).toBeNull()
    const second = (await findPlan(plan.id))!
    const pieces = (targets: string[]) => Number(targets[0].split('x')[1])
    expect(pieces(await targetsOf(plan.id))).toBeGreaterThan(pieces(first))
    expect(second.notes).toContain('lote 2 de 3 (até 75%)')

    expect(await addRarityBatch(second, userId)).toBeNull()
    const third = (await findPlan(plan.id))!
    expect(await addRarityBatch(third, userId)).toBe('O plano já tem todos os lotes até 90%.')
    expect((await rarityGoalSummary(plan.id))!.next).toBeNull()
  })

  test('a batch someone else added first is not added again', async () => {
    const created = await createRarityPlan(userId, {
      itemId: await idOf(9126),
      rarity: 2,
      strategy: 'ladder',
      chance: 75,
    })
    if (!('planId' in created)) throw new Error(created.error)
    const plan = (await findPlan(created.planId))!
    expect(await saveRarityBatch(plan.id, 1, toCalculatorState(plan), userId)).toBe(true)
    expect(await addRarityBatch(plan, userId)).toBe('O plano já tem todos os lotes até 75%.')
    expect(await saveRarityBatch(plan.id, 1, toCalculatorState(plan), userId)).toBe(false)
  })

  test('refuses a rarity the item cannot reach', async () => {
    expect(
      await createRarityPlan(userId, {
        itemId: await idOf(9110),
        rarity: 2,
        strategy: 'final',
        chance: 90,
      })
    ).toEqual({ error: 'Esse item não chega a essa raridade.' })
  })
})
