import { describe, expect, test } from 'vitest'
import { buildLadder } from '@/services/rarity/ladder'
import { piece, scrapItem, solvent, wovenShorts } from './fixtures'

describe('buildLadder', () => {
  test('reads each tier of the piece from the recipes', () => {
    const ladder = buildLadder(wovenShorts(3))!
    expect(ladder.tiers.map((t) => [t.tier, t.name, t.cap])).toEqual([
      [1, 'Rough Woven Shorts', 0],
      [2, 'Simple Woven Shorts', 1],
      [3, 'Sturdy Woven Shorts', 2],
    ])
    const sturdy = ladder.tiers[2]
    expect(sturdy.pieces).toEqual([piece(3, 0), piece(3, 1), piece(3, 2)])
    // The Craft's chance to go up, by the input's rarity (an Uncommon Simple: 15% Rare)
    expect(sturdy.craftUp).toEqual([0.3, 0.15])
    expect(sturdy.scrapItemId).toBe(scrapItem(3))
    expect(sturdy.scrapYield).toEqual([3, 9, 45])
    expect(sturdy.recraft).toEqual([
      { scrap: 9, solvents: [{ itemId: solvent(3), quantity: 1 }], up: 0.3 },
      { scrap: 15, solvents: [{ itemId: solvent(3), quantity: 1 }], up: 0.15 },
      null,
    ])
    expect(ladder.tiers[0].craftUp).toEqual([])
  })

  test('the rarities a target can have: above Common, up to the cap', () => {
    expect(buildLadder(wovenShorts(4))!.targetRarities).toEqual([1, 2, 3])
  })

  test('no ladder without a roll', () => {
    expect(buildLadder(wovenShorts(1))).toBeNull()
  })
})
