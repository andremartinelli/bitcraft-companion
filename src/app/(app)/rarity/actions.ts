'use server'

import { refresh } from 'next/cache'
import { redirect } from 'next/navigation'
import { requireUser } from '@/lib/session'
import { findPlanFor, saveErrorMessage } from '@/models/plan'
import { setRarityPieceDone } from '@/models/plan_rarity_goal'
import {
  addRarityBatch as addBatch,
  createRarityPlan as createPlan,
  undoRarityBatch as undoBatch,
} from '@/services/rarity/rarity_calculator'
import { planIdSchema } from '@/validators/plan'
import { rarityPieceSchema, rarityPlanSchema } from '@/validators/rarity'

export interface RarityFormState {
  error: string | null
}

/**
 * POST /rarity/plans: "Criar plano" of a strategy: a normal plan with batch 1
 * and the rarity goal. Opens it.
 */
export async function createRarityPlan(input: unknown): Promise<RarityFormState> {
  const user = await requireUser()
  const parsed = rarityPlanSchema.safeParse(input)
  if (!parsed.success) return { error: parsed.error.issues[0].message }
  const created = await createPlan(user.id, parsed.data)
  if ('error' in created) return created
  redirect(`/plans/${created.planId}`)
}

/**
 * POST /plans/[id]/rarity_batches: "Mais um lote" adds the next batch of the
 * plan's rarity goal. The owner and the accounts it was shared with can. Then
 * the page shows it.
 */
export async function addRarityBatch(id: number): Promise<RarityFormState> {
  const user = await requireUser()
  const planId = planIdSchema.safeParse(id)
  // Someone else's plan answers as a deleted one, like in updatePlan
  const plan = planId.success ? await findPlanFor(planId.data, user.id) : null
  if (!plan) return { error: 'Este plano não existe mais. Ele pode ter sido apagado.' }
  try {
    const error = await addBatch(plan, user.id)
    if (error) return { error }
  } catch (error) {
    const message = saveErrorMessage(error)
    if (message === null) throw error
    return { error: message }
  }
  refresh()
  return { error: null }
}

/**
 * DELETE /plans/[id]/rarity_batches: "Voltar um lote" takes the last batch
 * the person saw back, down to batch 1. Then the page shows it.
 */
export async function destroyRarityBatch(id: number, batchId: number): Promise<RarityFormState> {
  const user = await requireUser()
  const planId = planIdSchema.safeParse(id)
  // Someone else's plan answers as a deleted one, like in updatePlan
  const plan = planId.success ? await findPlanFor(planId.data, user.id) : null
  if (!plan) return { error: 'Este plano não existe mais. Ele pode ter sido apagado.' }
  // The batch the person saw: another click may have changed which one is the latest
  const seen = planIdSchema.safeParse(batchId)
  if (!seen.success) return { error: 'Outro lote acabou de mudar neste plano.' }
  try {
    const error = await undoBatch(plan, user.id, seen.data)
    if (error) return { error }
  } catch (error) {
    const message = saveErrorMessage(error)
    if (message === null) throw error
    return { error: message }
  }
  refresh()
  return { error: null }
}

/**
 * PATCH /plans/[id]/rarity_pieces/[itemId]: "Já saiu" on a piece of a set:
 * "Mais um lote" leaves it out. Then the page shows it.
 */
export async function updateRarityPiece(id: number, input: unknown): Promise<RarityFormState> {
  const user = await requireUser()
  const planId = planIdSchema.safeParse(id)
  const parsed = rarityPieceSchema.safeParse(input)
  if (!parsed.success) return { error: parsed.error.issues[0].message }
  // Someone else's plan answers as a deleted one, like in updatePlan
  const plan = planId.success ? await findPlanFor(planId.data, user.id) : null
  if (!plan) return { error: 'Este plano não existe mais. Ele pode ter sido apagado.' }
  if (!(await setRarityPieceDone(plan.id, parsed.data.itemId, parsed.data.done)))
    return { error: 'Essa peça não está na meta deste plano.' }
  refresh()
  return { error: null }
}
