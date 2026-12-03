import { beforeEach, describe, expect, test } from 'vitest'
import { db } from '@/lib/db'
import { findLadder, hasRarity, searchRarityItems } from '@/models/rarity_ladder'
import { importTables, withWovenShorts } from '../../helpers/game_data'

const idOf = async (gameId: number) =>
  (await db.item.findUniqueOrThrow({ where: { kind_gameId: { kind: 'item', gameId } } })).id

describe('rarity ladder', () => {
  beforeEach(() => importTables(withWovenShorts()))

  test('walks the piece down to T1 and reads its rolls, Scraps and Recrafts', async () => {
    // Any row of the piece will do: a box, or a real piece of any rarity
    const ladder = (await findLadder(await idOf(9126)))!

    expect(ladder.tiers.map((t) => t.name)).toEqual([
      'Rough Woven Shorts',
      'Simple Woven Shorts',
      'Sturdy Woven Shorts',
    ])
    const sturdy = ladder.tiers[2]
    expect(sturdy.pieces).toEqual([await idOf(9120), await idOf(9121), await idOf(9122)])
    expect(sturdy.craftUp.map((p) => Number(p.toFixed(3)))).toEqual([0.3, 0.15])
    expect(sturdy.scrapYield).toEqual([3, 9, 45])
    expect(sturdy.recraft[1]).toEqual({
      scrap: 15,
      solvents: [{ itemId: await idOf(9196), quantity: 1 }],
      up: expect.closeTo(0.15),
    })
    expect(ladder.itemNames[sturdy.scrapItemId!]).toBe('Sturdy Armor Scrap')
    expect(ladder.targetRarities).toEqual([1, 2])
  })

  test('a lower tier is its own ladder', async () => {
    const ladder = (await findLadder(await idOf(9110)))!
    expect(ladder.tiers.map((t) => t.name)).toEqual(['Rough Woven Shorts', 'Simple Woven Shorts'])
    expect(ladder.targetRarities).toEqual([1])
  })

  test('no ladder for an item without rarity', async () => {
    expect(await findLadder(await idOf(1030))).toBeNull()
    expect(await findLadder(999_999)).toBeNull()
  })

  test('search: one result per piece and tier that has a Recraft', async () => {
    const found = await searchRarityItems('woven shorts')
    expect(found.map((item) => [item.name, item.tier])).toEqual([
      ['Simple Woven Shorts', 2],
      ['Sturdy Woven Shorts', 3],
    ])
    expect(await hasRarity(await idOf(9125))).toBe(true)
    expect(await hasRarity(await idOf(9101))).toBe(false)
  })
})
