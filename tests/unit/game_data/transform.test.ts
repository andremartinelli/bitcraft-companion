import { describe, expect, test } from 'vitest'
import {
  GameDataFormatError,
  resolveRecipeName,
  toCraftingRecipeRows,
  toItemListRows,
  toItemRows,
  toTravelerTaskRows,
  verbOf,
} from '@/services/game_data/transform'
import { fixtureTables } from '../../helpers/game_data'

describe('game data transform', () => {
  test('resolves {0} to the first output and {1} to the first input', () => {
    expect(
      resolveRecipeName('Split {1} into {0}', 'Rough Wood Log Output', 'Rough Wood Trunk')
    ).toBe('Split Rough Wood Trunk into Rough Wood Log Output')
    expect(resolveRecipeName('Craft {0}', 'Simple Plank')).toBe('Craft Simple Plank')
  })

  test('takes the verb from the first word of the template', () => {
    expect(verbOf('Revert to {0}')).toBe('Revert')
    expect(verbOf('Scrap {1}')).toBe('Scrap')
  })

  test("leaves out the items only the game's developers get", () => {
    const item = (id: number, name: string, tag: string, description = '') => ({
      id,
      name,
      description,
      tier: 1,
      tag,
      rarity: 'Common',
      item_list_id: 0,
    })
    const rows = toItemRows(
      [
        item(123460, 'Developer Axe', 'DEVELOPER ITEM'),
        item(99, 'Deed: Dev', 'Deed', "Weird... you shouldn't have this."),
        item(100426475, 'Deed: Rough Bonnet - Stylish Blue', 'Deed', 'Test deed description'),
        item(1030, 'Rough Plank', 'Plank'),
      ],
      []
    )
    expect(rows.map((row) => row.name)).toEqual([
      'Deed: Rough Bonnet - Stylish Blue',
      'Rough Plank',
    ])
  })

  test("turns a random output's weights into chances, as the game rolls them", () => {
    const stack = (item_id: number) => ({ item_id, quantity: 1, item_type: 'Item' })
    const [tannedPelt, solo] = toItemListRows([
      {
        id: 1,
        name: 'T3TannedHideOrCharm',
        possibilities: [
          { probability: 299, items: [stack(10)] },
          { probability: 1, items: [stack(10), stack(11)] },
        ],
      },
      { id: 2, name: 'T1 Starbulb', possibilities: [{ probability: 0.9, items: [stack(12)] }] },
    ])
    expect(tannedPelt.possibilities.map((p) => p.probability)).toEqual([299 / 300, 1 / 300])
    expect(solo.possibilities.map((p) => p.probability)).toEqual([1])
  })

  test('stops on a recipe with two skill requirements', () => {
    const [recipe] = fixtureTables().crafting_recipe_desc
    recipe.level_requirements.push({ skill_id: 3, level: 1 })

    expect(() => toCraftingRecipeRows([recipe], new Map())).toThrow(GameDataFormatError)
    expect(() => toCraftingRecipeRows([recipe], new Map())).toThrow(/crafting 100/)
  })

  test('a traveler task takes its level range and its knowledge rule, if it has one', () => {
    const t = fixtureTables()
    const rows = toTravelerTaskRows(
      t.traveler_task_desc,
      t.npc_desc,
      t.traveler_task_knowledge_requirement_desc
    )
    expect(
      rows.map((r) => [
        r.gameId,
        r.minLevel,
        r.maxLevel,
        r.requiredKnowledgeIds,
        r.blockingKnowledgeIds,
      ])
    ).toEqual([
      [9001, 1, 120, [], []],
      [9002, 20, 120, [7002], [7004]],
      [9003, 25, 120, [7002], [7004]],
      [9004, 1, 120, [], []],
    ])
    const bad = [{ traveler_task_id: 9002, required_knowledges: ['x'], blocking_knowledges: [] }]
    expect(() => toTravelerTaskRows(t.traveler_task_desc, t.npc_desc, bad)).toThrow(
      GameDataFormatError
    )
  })
})
