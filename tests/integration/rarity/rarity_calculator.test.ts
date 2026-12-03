import { readFileSync, readdirSync } from 'node:fs'
import { beforeEach, describe, expect, test } from 'vitest'
import { db } from '@/lib/db'
import { findPlan, toCalculatorState } from '@/models/plan'
import { saveRarityBatch, setRarityPieceDone, undoRarityBatchRow } from '@/models/plan_rarity_goal'
import { calculate } from '@/services/calculator/calculate'
import {
  addRarityBatch,
  createRarityPlan,
  rarityGoalSummary,
  rarityPage,
  undoRarityBatch,
} from '@/services/rarity/rarity_calculator'
import { findLadder } from '@/models/rarity_ladder'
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
    const page = (await rarityPage(userId, { itemId: await idOf(9125) }, 2, 90))!
    expect(page.strategies.map((s) => [s.strategy, s.batches.map((b) => b.chance)])).toEqual([
      ['final', [50, 75, 90]],
      ['ladder', [50, 75, 90]],
    ])
    // Without a character, no scrap to start with
    expect(page.scrap).toEqual([])
    expect(page.name).toBe('Sturdy Woven Shorts')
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
      subject: { itemId: await idOf(9126) },
      rarity: 2,
      strategy: 'final',
      chance: 90,
    })
    if (!('planId' in created)) throw new Error(created.error)

    const plan = (await findPlan(created.planId))!
    expect(plan.name).toBe('Sturdy Woven Shorts (Raro)')
    // The how-to lives in the plan's panel, not in the notes
    expect(plan.notes).toBe(
      'Raridade: Sturdy Woven Shorts (Raro), só no tier final, lote 1 de 3 (até 50%).'
    )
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
      subject: { itemId: await idOf(9126) },
      rarity: 2,
      strategy: 'ladder',
      chance: 75,
    })
    if (!('planId' in created)) throw new Error(created.error)
    const plan = (await findPlan(created.planId))!
    const piece = [{ itemId: await idOf(9120), batches: 1 }]
    expect(await saveRarityBatch(plan.id, piece, toCalculatorState(plan), userId)).toBe(true)
    expect(await addRarityBatch(plan, userId)).toBe('O plano já tem todos os lotes até 75%.')
    expect(await saveRarityBatch(plan.id, piece, toCalculatorState(plan), userId)).toBe(false)
  })

  test('a set: both pieces, the chance for all of them, batches per piece', async () => {
    await importTables(withWovenShorts(undefined, { withShirt: true }))
    const set = { key: 'cloth' as const, tier: 3, style: 'Plated' as const }
    const page = (await rarityPage(userId, { set }, 2, 90))!
    expect(page.name).toBe('Set de cloth T3')
    expect(page.pieceCount).toBe(2)
    // The same rolls and costs: two shorts' worth, each at 90%^(1/2) ≈ 94.9%
    const one = (await rarityPage(userId, { itemId: await idOf(9125) }, 2, 90))!
    const crafts = (p: typeof page) => p.strategies[0].batches.at(-1)!.crafts[2]
    expect(crafts(page)).toBeGreaterThan(2 * crafts(one))

    const created = await createRarityPlan(userId, {
      subject: { set },
      rarity: 2,
      strategy: 'final',
      chance: 90,
    })
    if (!('planId' in created)) throw new Error(created.error)
    const plan = (await findPlan(created.planId))!
    expect(plan.name).toBe('Set de cloth T3 (Raro)')
    expect((await targetsOf(plan.id)).filter((t) => /^(9120|10120)x/.test(t))).toHaveLength(2)

    const summary = (await rarityGoalSummary(plan.id))!
    expect(summary.line).toBe(
      'Raridade: Set de cloth T3 (Raro), só no tier final, lote 1 de 3 (até 50%).'
    )
    expect(summary.href).toBe('/rarity?set=cloth&tier=3&rarity=2&chance=90')
    expect(summary.pieces.map((p) => [p.name, p.batch, p.done])).toEqual([
      ['Sturdy Woven Shorts', 1, false],
      ['Sturdy Woven Shirt', 1, false],
    ])
    expect(summary.next).toEqual({ pieces: 2 })

    // The shorts came out: the next batch is the shirt's only
    const shorts = summary.pieces[0].itemId
    const shortsBefore = (await targetsOf(plan.id)).find((t) => t.startsWith('9120x'))
    expect(await setRarityPieceDone(plan.id, shorts, true)).toBe(true)
    expect((await rarityGoalSummary(plan.id))!.next).toEqual({ pieces: 1 })
    expect(await addRarityBatch(plan, userId)).toBeNull()
    const after = await rarityGoalSummary(plan.id)
    expect(after!.pieces.map((p) => [p.batch, p.done])).toEqual([
      [1, true],
      [2, false],
    ])
    expect((await targetsOf(plan.id)).find((t) => t.startsWith('9120x'))).toBe(shortsBefore)
    expect((await findPlan(plan.id))!.notes).toContain('lote 2 de 3 (até 75%)')
  })

  test('the plan page data: chance lines, rungs and undo', async () => {
    await importTables(withWovenShorts(undefined, { withShirt: true }))
    const created = await createRarityPlan(userId, {
      subject: { set: { key: 'cloth', tier: 3, style: 'Plated' } },
      rarity: 2,
      strategy: 'final',
      chance: 90,
    })
    if (!('planId' in created)) throw new Error(created.error)
    const plan = (await findPlan(created.planId))!
    const summary = (await rarityGoalSummary(plan.id))!
    expect(summary.chance.lines).toHaveLength(3)
    expect(summary.chance.current).toBe(0)
    expect(summary.undoBatchId).toBeNull()
    const ladder = (await findLadder(await idOf(9125)))!
    expect(summary.rungs.map((r) => r.tier)).toEqual(ladder.tiers.map((t) => t.tier))
    expect(summary.rungs.at(-1)!.itemIds).toHaveLength(2)
    expect(summary.rungs.at(-1)!.rule.length).toBeGreaterThan(0)
    expect(summary.rungs.map((r) => r.numbers).filter(Boolean)).toSatisfy((all: string[]) =>
      all.every((n) =>
        /^Neste plano: até \d+ Recrafts (\(com .+\) )?e \d+ Scraps de cada peça\.$/.test(n)
      )
    )

    expect(await addRarityBatch(plan, userId)).toBeNull()
    const after = (await rarityGoalSummary(plan.id))!
    expect(after.undoBatchId).not.toBeNull()
    expect(after.chance.current).toBe(1)

    // The shorts came out; the shirt is the lowest batch left
    expect(await undoLatest(plan.id)).toBeNull()
    await addRarityBatch((await findPlan(plan.id))!, userId)
    const shorts = (await rarityGoalSummary(plan.id))!.pieces[0].itemId
    await setRarityPieceDone(plan.id, shorts, true)
    await addRarityBatch((await findPlan(plan.id))!, userId)
    expect((await rarityGoalSummary(plan.id))!.chance.current).toBe(2)
  })

  test('refuses a rarity the item cannot reach', async () => {
    expect(
      await createRarityPlan(userId, {
        subject: { itemId: await idOf(9110) },
        rarity: 2,
        strategy: 'final',
        chance: 90,
      })
    ).toEqual({ error: 'Esse item não chega a essa raridade.' })
  })

  // The batch the page shows: the plan's latest history row (0 when none)
  async function undoLatest(planId: number) {
    const row = await db.planRarityBatch.findFirst({ where: { planId }, orderBy: { id: 'desc' } })
    return undoRarityBatch((await findPlan(planId))!, userId, row?.id ?? 0)
  }

  describe('undo', () => {
    async function planOf(subject: Parameters<typeof createRarityPlan>[1]['subject']) {
      const created = await createRarityPlan(userId, {
        subject,
        rarity: 2,
        strategy: 'final',
        chance: 90,
      })
      if (!('planId' in created)) throw new Error(created.error)
      return created.planId
    }
    const historyOf = (planId: number) =>
      db.planRarityBatch.findMany({ where: { planId }, orderBy: { id: 'asc' } })
    const batchesOf = async (planId: number) =>
      (await db.planRarityPiece.findMany({ where: { planId }, orderBy: { itemId: 'asc' } })).map(
        (p) => p.batches
      )

    test('add a batch, then undo: back to the state after creation', async () => {
      const planId = await planOf({ itemId: await idOf(9126) })
      const first = await targetsOf(planId)
      const notes = (await findPlan(planId))!.notes
      expect(await addRarityBatch((await findPlan(planId))!, userId)).toBeNull()
      expect(await historyOf(planId)).toHaveLength(1)

      expect(await undoLatest(planId)).toBeNull()
      expect(await targetsOf(planId)).toEqual(first)
      expect((await findPlan(planId))!.notes).toBe(notes)
      expect(await batchesOf(planId)).toEqual([1])
      expect(await historyOf(planId)).toEqual([])
    })

    test('two batches, two undos, then nothing to undo', async () => {
      const planId = await planOf({ itemId: await idOf(9126) })
      const first = await targetsOf(planId)
      await addRarityBatch((await findPlan(planId))!, userId)
      await addRarityBatch((await findPlan(planId))!, userId)
      expect(await batchesOf(planId)).toEqual([3])
      expect(await undoLatest(planId)).toBeNull()
      expect(await batchesOf(planId)).toEqual([2])
      expect(await undoLatest(planId)).toBeNull()
      expect(await batchesOf(planId)).toEqual([1])
      expect(await targetsOf(planId)).toEqual(first)
      expect(await undoLatest(planId)).toBe('Este plano não tem lote para voltar.')
    })

    test('a piece marked "já saiu" goes back too and stays done', async () => {
      await importTables(withWovenShorts(undefined, { withShirt: true }))
      const planId = await planOf({ set: { key: 'cloth', tier: 3, style: 'Plated' } })
      await addRarityBatch((await findPlan(planId))!, userId)
      await addRarityBatch((await findPlan(planId))!, userId)
      const shorts = (
        await db.planRarityPiece.findMany({ where: { planId }, orderBy: { itemId: 'asc' } })
      )[0]
      await setRarityPieceDone(planId, shorts.itemId, true)
      expect(await undoLatest(planId)).toBeNull()
      const pieces = await db.planRarityPiece.findMany({
        where: { planId },
        orderBy: { itemId: 'asc' },
      })
      expect(pieces.map((p) => [p.batches, p.done])).toEqual([
        [2, true],
        [2, false],
      ])
    })

    test('a target edited down to 1 after the batch is dropped, no error', async () => {
      const planId = await planOf({ itemId: await idOf(9126) })
      await addRarityBatch((await findPlan(planId))!, userId)
      await db.planItem.updateMany({ where: { planId }, data: { quantity: 1 } })
      expect(await undoLatest(planId)).toBeNull()
      expect(await batchesOf(planId)).toEqual([1])
    })

    test('undo with a batch the page saw, after another one was added: refused, nothing changes', async () => {
      const planId = await planOf({ itemId: await idOf(9126) })
      await addRarityBatch((await findPlan(planId))!, userId)
      const seen = (await historyOf(planId))[0]
      await addRarityBatch((await findPlan(planId))!, userId)
      const targets = await targetsOf(planId)
      expect(await undoRarityBatch((await findPlan(planId))!, userId, seen.id)).toBe(
        'Outro lote acabou de mudar neste plano.'
      )
      expect(await historyOf(planId)).toHaveLength(2)
      expect(await batchesOf(planId)).toEqual([3])
      expect(await targetsOf(planId)).toEqual(targets)
    })

    test('the same row undone twice: the second loses the race', async () => {
      const planId = await planOf({ itemId: await idOf(9126) })
      await addRarityBatch((await findPlan(planId))!, userId)
      const row = (await historyOf(planId))[0]
      const state = toCalculatorState((await findPlan(planId))!)
      const batches = new Map([[row.itemIds[0], 2]])
      expect(await undoRarityBatchRow(planId, row, batches, state, userId)).toBe(true)
      expect(await undoRarityBatchRow(planId, row, batches, state, userId)).toBe(false)
    })

    test('the backfill rebuilds the history of plans from before the table', async () => {
      const planId = await planOf({ itemId: await idOf(9126) })
      const [a, b, c] = (await db.item.findMany({ orderBy: { id: 'asc' }, take: 3 })).map(
        (i) => i.id
      )
      await db.planRarityPiece.deleteMany({ where: { planId } })
      for (const [itemId, batches] of [
        [a, 3],
        [b, 3],
        [c, 2],
      ])
        await db.planRarityPiece.create({ data: { planId, itemId, batches, startingScrap: [] } })
      const dir = readdirSync('prisma/migrations').find((d) => d.endsWith('_plan_rarity_batches'))!
      const sql = readFileSync(`prisma/migrations/${dir}/migration.sql`, 'utf8')
      await db.$executeRawUnsafe(sql.split('-- Backfill')[1])
      expect((await historyOf(planId)).map((r) => r.itemIds)).toEqual([
        [a, b, c],
        [a, b],
      ])
    })
  })
})
