import { describe, expect, test } from 'vitest'
import { farmShape, growMinutes } from '@/services/calculator/seed_farm'

describe('farmShape', () => {
  const infused = { needed: 100, owned: 0, multiplier: 1.6, canUpgrade: true }

  test('the fewest berries: one planting by the Upgrade, then plant and replant', () => {
    expect(farmShape(infused)).toEqual({ upgrade: 5, wild: 0, plantings: 33, cycles: 7 })
  })

  test('a wait limit starts with more seeds by the Upgrade', () => {
    // 25 → 40 → 64 → 103; 24 would take a 4th cycle
    expect(farmShape({ ...infused, maxCycles: 3 })).toEqual({
      upgrade: 25,
      wild: 0,
      plantings: 25,
      cycles: 3,
    })
    expect(farmShape({ ...infused, maxCycles: 0 })).toEqual({
      upgrade: 100,
      wild: 0,
      plantings: 0,
      cycles: 0,
    })
  })

  test('5 they have start it with no Upgrade', () => {
    expect(farmShape({ ...infused, owned: 20 })).toMatchObject({ upgrade: 0, cycles: 4 })
  })

  test('T1: wild seeds, one wait for all of their plantings', () => {
    const basic = { needed: 10, owned: 0, multiplier: 1.6, canUpgrade: false }
    expect(farmShape(basic)).toEqual({ upgrade: 0, wild: 1, plantings: 2, cycles: 2 })
    expect(farmShape({ ...basic, maxCycles: 1 })).toEqual({
      upgrade: 0,
      wild: 2,
      plantings: 2,
      cycles: 1,
    })
  })

  test('crops grow in 5 min, 30 min, 1 h, then 2 h', () => {
    expect([1, 2, 3, 4, 10].map(growMinutes)).toEqual([5, 30, 60, 120, 120])
  })
})
