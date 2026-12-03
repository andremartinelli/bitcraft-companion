import { readFileSync } from 'node:fs'
import { describe, expect, test } from 'vitest'
import { toPlantingRows } from '@/services/game_data/plantings'

const fixture = (table: string) =>
  JSON.parse(
    readFileSync(new URL(`../../fixtures/game_data/${table}.json`, import.meta.url), 'utf8')
  )

describe('toPlantingRows', () => {
  // The fixtures are the game data's rows: Infused Wispweave Seeds and a Basic Snap Trap
  const rows = toPlantingRows(
    fixture('placeable_placement_desc'),
    fixture('placeable_interaction_desc'),
    fixture('placeable_growth_desc')
  )

  test('follows a crop from the seeds to the harvest', () => {
    expect(rows).toEqual([
      {
        seed: { key: 'item:3100015', quantity: 5 },
        // 3 Infused Fertilizer, then 1 Water Bucket
        consumed: [
          { key: 'item:3100001', quantity: 3 },
          { key: 'item:11007', quantity: 1 },
        ],
        growMinutes: 60,
        // 5 Infused Wispweave Products
        harvest: [{ key: 'item:3220023', quantity: 5 }],
      },
    ])
  })

  test('a random growth time counts as its middle', () => {
    const growths = fixture('placeable_growth_desc')
    const growing = growths.find((g: { time: number[] }) => g.time[0] === 3600)
    growing.time = [3000, 4200]
    const [row] = toPlantingRows(
      fixture('placeable_placement_desc'),
      fixture('placeable_interaction_desc'),
      growths
    )
    expect(row.growMinutes).toBe(60)
  })
})
