import { describe, expect, test } from 'vitest'
import { buildRecipeGraph, type GraphRows } from '@/services/calculator/recipe_graph'

type ItemRow = GraphRows['items'][number]

const item = (id: number, name: string, rarity: string, list: number | null = null): ItemRow => ({
  id,
  name,
  tier: 2,
  rarity,
  icon_asset_name: null,
  kind: 'item',
  tag: 'Scholar Tool',
  item_list_game_id: list,
  removed: false,
})

const rows = (items: ItemRow[], lists: GraphRows['lists']): GraphRows => ({
  items,
  recipes: [
    {
      id: 10,
      kind: 'crafting',
      name: 'Craft Pyrelite Quill',
      verb: 'Craft',
      skill_level: 1,
      building_tier: 2,
      tool_tier: null,
      actions_required: 1,
      hidden_without_knowledge: false,
      skill_name: 'Scholar',
      station_name: 'Smithing Station',
      tool_name: null,
    },
  ],
  inputs: [],
  outputs: [{ recipe_id: 10, item_id: 1, quantity: 1 }],
  lists,
  gathers: [],
  purchases: [],
  hexCoin: [],
})

// The craft's output (1) is a list: Common 70%, Uncommon 30%
const odds = (common: number, uncommon: number): GraphRows['lists'] => [
  { game_id: 500, possibility_id: 1, probability: 0.7, item_id: common, quantity: 1 },
  { game_id: 500, possibility_id: 2, probability: 0.3, item_id: uncommon, quantity: 1 },
]

describe('random rarity of a piece', () => {
  test('one craft gives one of the lowest rarity, whatever comes out', () => {
    const graph = buildRecipeGraph(
      rows(
        [
          item(1, 'Pyrelite Quill', 'Common', 500),
          item(2, 'Pyrelite Quill', 'Common'),
          item(3, 'Pyrelite Quill', 'Uncommon'),
        ],
        odds(2, 3)
      )
    )
    expect(graph.producers.get(2)).toEqual([{ recipeId: 10, yield: 1, deterministic: true }])
    expect(graph.producers.get(3)).toEqual([{ recipeId: 10, yield: 0.3, deterministic: false }])
  })

  test('a list of different items keeps the odds', () => {
    const graph = buildRecipeGraph(
      rows(
        [
          item(1, 'Pyrelite Quill', 'Common', 500),
          item(2, 'Pyrelite Quill', 'Common'),
          item(3, 'Pyrelite Rod', 'Uncommon'),
        ],
        odds(2, 3)
      )
    )
    expect(graph.producers.get(2)).toEqual([{ recipeId: 10, yield: 0.7, deterministic: false }])
  })
})
