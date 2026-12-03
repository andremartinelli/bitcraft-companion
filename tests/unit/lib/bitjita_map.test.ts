import { describe, expect, test } from 'vitest'
import { bitjitaMapUrl } from '@/lib/bitjita_map'

const ONLY_MARKS =
  'l=-claim,-dungeon,-empire-resource,-event,-grid,-label,-ruined-city,-temple,-territory,' +
  '-traveler-camp,-uncharted,-wonder'

describe('bitjitaMapUrl', () => {
  test("hides the other layers and marks the item's resources, creatures and the character", () => {
    expect(bitjitaMapUrl({ resources: [5, 6], enemies: [7] }, '720575940379279361')).toBe(
      `https://bitjita.com/map#${ONLY_MARKS}&res=5,6&mob=7&pid=720575940379279361`
    )
  })

  test('without a character, only the item', () => {
    expect(bitjitaMapUrl({ resources: [2020002], enemies: [] }, null)).toBe(
      `https://bitjita.com/map#${ONLY_MARKS}&res=2020002`
    )
  })

  test('nothing to mark: no link', () => {
    expect(bitjitaMapUrl({ resources: [], enemies: [] }, '720575940379279361')).toBeNull()
  })
})
