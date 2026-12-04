import { beforeEach, describe, expect, test } from 'vitest'
import { db } from '@/lib/db'
import { calculate } from '@/services/calculator/calculate'
import { emptyState } from '@/services/calculator/state_params'
import { importTables, withWispweaveFarm } from '../../helpers/game_data'
import { charactersOnly } from '../../helpers/inventory'

const itemId = async (gameId: number) =>
  (await db.item.findUniqueOrThrow({ where: { kind_gameId: { kind: 'item', gameId } } })).id

/** A crop's planting seeds they don't have follow the account's "sementes" setting (decided 2026-12-03) */
describe("the seeds a crop's planting takes", () => {
  beforeEach(() => importTables(withWispweaveFarm()))

  const panelFor = async (gameId: number, quantity: number, mode: 'farm' | 'upgrade') => {
    const user = await db.user.create({
      data: { email: `${mode}@example.com`, password: '-', ingredientSeeds: mode },
    })
    const state = { ...emptyState(), targets: [{ itemId: await itemId(gameId), quantity }] }
    return calculate(state, charactersOnly([]), user.id)
  }
  const lines = (panel: Awaited<ReturnType<typeof calculate>>) =>
    panel.rounds
      .flatMap((r) => r.steps)
      .map(
        (s) =>
          `${s.inputs.map((i) => `${Math.round(i.need)} ${i.item.name}`).join(' + ')} → ${Math.round(s.quantity)} ${s.item.name}`
      )
  const missing = (panel: Awaited<ReturnType<typeof calculate>>) =>
    Object.fromEntries(
      [...panel.materials, ...(panel.otherSources?.entries ?? [])].map((m) => [
        m.item.name,
        Math.round(m.missing),
      ])
    )

  test('100 Sturdy Wispweave Filament: 5 Infused seeds by the Upgrade, then the farm', async () => {
    const panel = await panelFor(3100017, 100, 'farm')
    expect(lines(panel)).toEqual([
      '25 Simple Wispweave Seeds + 10 Infused Fertilizer → 5 Infused Wispweave Seeds',
      '20 Infused Wispweave Seeds + 12 Infused Fertilizer + 4 Water Bucket → 100 Sturdy Wispweave Filament',
    ])
    const seeds = panel.otherSources!.entries.find(
      (m) => m.item.name === 'Infused Wispweave Seeds'
    )!
    expect(seeds.purchaseLabel).toBe('multiplique na fazenda')
    // 5 → 8, plant 1 → 11, plant 2: the 4 plantings in 3 cycles of 1 h
    expect(seeds.seedLines).toEqual([
      'Multiplique na fazenda: plante e replante',
      '1º plantio: 5 pelo Upgrade (nas Etapas)',
      'Cada plantio: 5 sementes + 3 Infused Fertilizer + 1 Water Bucket (o balde volta) → ≈ 8; plante em Fertile Ground',
      '4 plantios em 3 ciclos de 1 h ≈ 3 h de espera',
      'O fertilizante (12 Infused Fertilizer) está nas Etapas',
    ])
    expect(missing(panel)).toMatchObject({ 'Infused Fertilizer': 22, 'Simple Wispweave Seeds': 25 })
  })

  test('"Fazer todas pelo Upgrade": the 20 Infused seeds by the Upgrade', async () => {
    const panel = await panelFor(3100017, 100, 'upgrade')
    expect(lines(panel)[0]).toBe(
      '100 Simple Wispweave Seeds + 40 Infused Fertilizer → 20 Infused Wispweave Seeds'
    )
    expect(missing(panel)).toMatchObject({
      'Infused Fertilizer': 52,
      'Simple Wispweave Seeds': 100,
    })
  })

  test('T1: the farm starts from a planting of 5 wild seeds', async () => {
    const panel = await panelFor(3100105, 50, 'farm')
    expect(lines(panel)).toEqual([
      '10 Basic Wispweave Seeds + 6 Basic Fertilizer + 2 Water Bucket → 50 Rough Wispweave Filament',
    ])
    const seeds = panel.otherSources!.entries.find((m) => m.item.name === 'Basic Wispweave Seeds')!
    // 5 wild → 8, plant 1 → 11, plant 1: 3 plantings, the wild one's fertilizer for the farm
    expect(seeds.seedLines).toContain('1º plantio: 5 Wild Fiberplant Seeds')
    expect(seeds.seedLines).toContain('3 plantios em 3 ciclos de 5 min ≈ 15 min de espera')
    expect(missing(panel)).toMatchObject({ 'Wild Fiberplant Seeds': 5, 'Basic Fertilizer': 9 })

    const upgrade = await panelFor(3100105, 50, 'upgrade')
    // All 10 from wild seeds: 2 plantings give ≈ 16
    expect(lines(upgrade)[0]).toBe(
      '10 Wild Fiberplant Seeds + 6 Basic Fertilizer + 2 Water Bucket → 10 Basic Wispweave Seeds'
    )
    expect(missing(upgrade)).toMatchObject({ 'Wild Fiberplant Seeds': 10, 'Basic Fertilizer': 12 })
  })

  test('seeds they have: nothing changes', async () => {
    const user = await db.user.create({ data: { email: 'farm@example.com', password: '-' } })
    const seeds = await itemId(3100015)
    const state = {
      ...emptyState(),
      targets: [{ itemId: await itemId(3100017), quantity: 100 }],
      owned: { [seeds]: 20 },
    }
    const panel = await calculate(state, charactersOnly([]), user.id)
    expect(lines(panel)).toEqual([
      '20 Infused Wispweave Seeds + 12 Infused Fertilizer + 4 Water Bucket → 100 Sturdy Wispweave Filament',
    ])
    expect(panel.otherSources?.entries.some((m) => m.item.name.endsWith('Seeds')) ?? false).toBe(
      false
    )
  })
})
