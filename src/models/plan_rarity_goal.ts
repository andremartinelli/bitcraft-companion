import { db } from '@/lib/db'
import { writePlanState } from '@/models/plan'
import type { CalculatorState } from '@/services/calculator/production_planner'

/**
 * The rarity goal of a plan made on /rarity (plan_rarity_goals): the piece,
 * rarity, strategy and chance, the scrap they had when it was created and how
 * many batches the plan already has. "Mais um lote" simulates it again from
 * this, so every batch comes from the same run. Created with the plan
 * (models/plan insertPlan).
 */

export function findRarityGoal(planId: number) {
  return db.planRarityGoal.findUnique({
    where: { planId },
    select: {
      itemId: true,
      rarity: true,
      strategy: true,
      chance: true,
      startingScrap: true,
      batches: true,
      item: { select: { name: true } },
    },
  })
}

export type RarityGoal = NonNullable<Awaited<ReturnType<typeof findRarityGoal>>>

/**
 * Saves the plan with one more batch, in one transaction, only when it still
 * has `batches` of them: a double click adds one. False when another batch got
 * in first. Throws P2025 when the plan is gone.
 */
export function saveRarityBatch(
  planId: number,
  batches: number,
  state: CalculatorState,
  userId: number | null,
  notes?: string
) {
  return db.$transaction(async (tx) => {
    const { count } = await tx.planRarityGoal.updateMany({
      where: { planId, batches },
      data: { batches: batches + 1 },
    })
    if (!count) return false
    await writePlanState(tx, planId, state, userId, notes)
    return true
  })
}
