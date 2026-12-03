import { db } from '@/lib/db'
import { writePlanState } from '@/models/plan'
import type { CalculatorState } from '@/services/calculator/production_planner'

/**
 * The rarity goal of a plan made on /rarity (plan_rarity_goals): rarity,
 * strategy and chance, the quick plan when it is a set, and one row per piece
 * (plan_rarity_pieces) with the scrap it counted when the plan was created,
 * its batches and whether it already came out. "Mais um lote" simulates it
 * again from this, so every batch comes from the same run. Created with the
 * plan (models/plan insertPlan).
 */

export function findRarityGoal(planId: number) {
  return db.planRarityGoal.findUnique({
    where: { planId },
    select: {
      rarity: true,
      strategy: true,
      chance: true,
      quickPlan: true,
      quickPlanTier: true,
      quickPlanStyle: true,
      pieces: {
        orderBy: { itemId: 'asc' },
        select: {
          itemId: true,
          startingScrap: true,
          batches: true,
          done: true,
          item: { select: { name: true } },
        },
      },
    },
  })
}

export type RarityGoal = NonNullable<Awaited<ReturnType<typeof findRarityGoal>>>

/** A save that lost the race: rolls the transaction back */
class BatchTaken extends Error {}

/**
 * Saves the plan with one more batch of these pieces, in one transaction, only
 * when each still has the batches given and isn't done: a double click adds
 * one. False when another batch got in first. Throws P2025 when the plan is gone.
 */
export async function saveRarityBatch(
  planId: number,
  pieces: { itemId: number; batches: number }[],
  state: CalculatorState,
  userId: number | null,
  notes?: string
) {
  try {
    await db.$transaction(async (tx) => {
      for (const { itemId, batches } of pieces) {
        const { count } = await tx.planRarityPiece.updateMany({
          where: { planId, itemId, batches, done: false },
          data: { batches: batches + 1 },
        })
        if (!count) throw new BatchTaken()
      }
      await tx.planRarityBatch.create({ data: { planId, itemIds: pieces.map((p) => p.itemId) } })
      await writePlanState(tx, planId, state, userId, notes)
    })
    return true
  } catch (error) {
    if (error instanceof BatchTaken) return false
    throw error
  }
}

/** The newest "Mais um lote" still in the history, or null when none is left */
export function lastRarityBatch(planId: number) {
  return db.planRarityBatch.findFirst({
    where: { planId },
    orderBy: { id: 'desc' },
    select: { id: true, itemIds: true },
  })
}

/**
 * "Voltar um lote": takes the row back and each of its pieces one batch down
 * (`batches`: what each has now), in one transaction, only when the row is
 * still the latest and each piece still has those batches. False when another
 * change got in first. `done` stays as it is.
 */
export async function undoRarityBatchRow(
  planId: number,
  row: { id: number; itemIds: number[] },
  batches: Map<number, number>,
  state: CalculatorState,
  userId: number,
  notes?: string
) {
  try {
    await db.$transaction(async (tx) => {
      const newer = await tx.planRarityBatch.findFirst({
        where: { planId, id: { gt: row.id } },
        select: { id: true },
      })
      const { count: removed } = await tx.planRarityBatch.deleteMany({
        where: { planId, id: row.id },
      })
      if (newer || !removed) throw new BatchTaken()
      for (const [itemId, current] of batches) {
        const { count } = await tx.planRarityPiece.updateMany({
          where: { planId, itemId, batches: current },
          data: { batches: current - 1 },
        })
        if (!count) throw new BatchTaken()
      }
      await writePlanState(tx, planId, state, userId, notes)
    })
    return true
  } catch (error) {
    if (error instanceof BatchTaken) return false
    throw error
  }
}

/** "Já saiu": the piece came out (or not); false when the plan has no such piece */
export async function setRarityPieceDone(planId: number, itemId: number, done: boolean) {
  const { count } = await db.planRarityPiece.updateMany({
    where: { planId, itemId },
    data: { done },
  })
  return count > 0
}
