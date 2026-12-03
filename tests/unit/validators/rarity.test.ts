import { describe, expect, test } from 'vitest'
import { rarityPlanSchema, rarityQuerySchema } from '@/validators/rarity'
import { parseSearchParams } from '@/validators/search_params'

describe('rarity validators', () => {
  test('the query drops what is invalid', () => {
    expect(parseSearchParams(rarityQuerySchema, { item: '12', rarity: '9', chance: '33' })).toEqual(
      {
        item: 12,
      }
    )
    expect(parseSearchParams(rarityQuerySchema, { item: '12', rarity: '2', chance: '95' })).toEqual(
      {
        item: 12,
        rarity: 2,
        chance: 95,
      }
    )
  })

  test('a plan needs a known strategy and a chance step, with a message in Portuguese', () => {
    const ok = { subject: { itemId: 1 }, rarity: 2, strategy: 'final', chance: 90 }
    expect(rarityPlanSchema.safeParse(ok).success).toBe(true)
    const bad = rarityPlanSchema.safeParse({ ...ok, strategy: 'best' })
    expect(bad.success).toBe(false)
    expect(bad.error!.issues[0].message).toBe('Escolha o item, a raridade e a chance de novo.')
    expect(rarityPlanSchema.safeParse({ ...ok, chance: 100 }).success).toBe(false)
    const tools = { set: { key: 'tools', tier: 3, style: 'Plated' } }
    expect(rarityPlanSchema.safeParse({ ...ok, subject: tools }).success).toBe(true)
    const homestead = { set: { key: 'homestead', tier: 3, style: 'Plated' } }
    expect(rarityPlanSchema.safeParse({ ...ok, subject: homestead }).success).toBe(false)
  })
})
