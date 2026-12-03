import type { IngredientSeedsMode } from '@/generated/prisma/client.ts'
import { db } from '@/lib/db'
import type { PlanOptions } from '@/services/calculator/production_planner'

/**
 * "Sementes e fazenda" on /account (decided 2026-12-03): the seeds a plan
 * takes and they don't have (an ingredient's, a crop's planting's), farmed
 * (the default) or made by the Upgrade, and the longest the farms may wait
 * (none by default)
 */
export async function seedSettingsOf(userId: number) {
  return db.user.findUniqueOrThrow({
    where: { id: userId },
    select: { ingredientSeeds: true, farmWaitHours: true },
  })
}

/** How the account wants its plans made */
export async function planOptionsOf(userId: number): Promise<PlanOptions> {
  const settings = await seedSettingsOf(userId)
  return {
    farmSeeds: settings.ingredientSeeds === 'farm',
    farmWaitMinutes: settings.farmWaitHours === null ? undefined : settings.farmWaitHours * 60,
  }
}

export async function saveIngredientSeeds(userId: number, ingredientSeeds: IngredientSeedsMode) {
  await db.user.update({ where: { id: userId }, data: { ingredientSeeds } })
}

/** null: no limit */
export async function saveFarmWaitHours(userId: number, farmWaitHours: number | null) {
  await db.user.update({ where: { id: userId }, data: { farmWaitHours } })
}
