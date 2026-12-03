import { describe, expect, test } from 'vitest'
import { haveTone, isOtherProfession, mineFirst, whereOf } from '@/services/calculator/steps_view'

const ALL = ['Fishing', 'Mining']

describe('the steps of other professions', () => {
  test('a named profession the account does not do is another one', () => {
    expect(isOtherProfession('Fishing', ['Mining'], ALL)).toBe(true)
    expect(isOtherProfession('Mining', ['Mining'], ALL)).toBe(false)
  })

  test('"any profession" and no recipe are never another one', () => {
    expect(isOtherProfession(null, ['Mining'], ALL)).toBe(false)
  })

  test('skills that are not professions (Construction, Taming...) always show', () => {
    expect(isOtherProfession('Construction', ['Mining'], ALL)).toBe(false)
  })

  test('an account with no profession marked filters nothing', () => {
    expect(isOtherProfession('Fishing', [], ALL)).toBe(false)
  })

  test('the account professions come first, the rest keeps its order', () => {
    const groups = ['Carpentry', 'Fishing', 'Mining', null].map((skill) => ({ skill }))
    expect(mineFirst(groups, ['Mining', 'Fishing']).map((g) => g.skill)).toEqual([
      'Fishing',
      'Mining',
      'Carpentry',
      null,
    ])
  })

  test('by profession, the gathering professions first within mine and within the others', () => {
    const groups = ['Carpentry', 'Fishing', 'Mining', 'Smithing', null].map((skill) => ({ skill }))
    expect(mineFirst(groups, ['Smithing', 'Mining'], true).map((g) => g.skill)).toEqual([
      'Mining',
      'Smithing',
      'Fishing',
      'Carpentry',
      null,
    ])
  })
})

describe('the color of what they have', () => {
  test('under 60% red, up to 99% yellow, all of it green', () => {
    expect([0, 59, 60, 99, 100, 120].map((have) => haveTone(have, 100))).toEqual([
      'red',
      'red',
      'yellow',
      'yellow',
      'green',
      'green',
    ])
  })

  test('nothing to take is complete', () => {
    expect(haveTone(0, 0)).toBe('green')
  })
})

describe('whereOf', () => {
  const recipe = { stationName: null, stationTier: null, toolName: null, toolTier: null }
  const field = { ...recipe, stationName: 'Farming Field', stationTier: 1, skillLevel: 1 }

  test("a crop's planting is on Fertile Ground, without the dev-only Farming Field and level", () => {
    expect(whereOf(field, true)).toEqual({
      place: 'plante em Fertile Ground',
      level: null,
      fertileGround: true,
    })
  })

  test('a rice seedling, like any other recipe: its station, else a tool, with the level', () => {
    expect(whereOf(field)).toEqual({ place: 'Farming Field T1', level: 1, fertileGround: false })
    expect(whereOf({ ...recipe, stationName: 'Kiln', stationTier: 3, skillLevel: 20 })).toEqual({
      place: 'Kiln T3',
      level: 20,
      fertileGround: false,
    })
    expect(whereOf({ ...recipe, toolName: 'Hammer', toolTier: 2, skillLevel: 0 })).toEqual({
      place: 'Hammer T2',
      level: null,
      fertileGround: false,
    })
  })
})
