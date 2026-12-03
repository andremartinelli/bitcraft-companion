import type { IngredientSeedsMode } from '@/generated/prisma/client.ts'
import { db } from '@/lib/db'
import type { PlanOptions } from '@/services/calculator/production_planner'

/** How the account wants its plans made: where the seeds an ingredient takes come from */
export async function planOptionsOf(userId: number): Promise<PlanOptions> {
  return { farmSeeds: (await ingredientSeedsOf(userId)) === 'farm' }
}

/** "Sementes do Chemical Catalyst" on /account (decided 2026-12-03): farm by default */
export async function ingredientSeedsOf(userId: number) {
  const user = await db.user.findUniqueOrThrow({
    where: { id: userId },
    select: { ingredientSeeds: true },
  })
  return user.ingredientSeeds
}

export async function saveIngredientSeeds(userId: number, ingredientSeeds: IngredientSeedsMode) {
  await db.user.update({ where: { id: userId }, data: { ingredientSeeds } })
}
