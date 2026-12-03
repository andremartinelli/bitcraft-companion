import { describe, expect, test } from 'vitest'
import {
  GameDataFormatError,
  resolveRecipeName,
  toConstructionRecipeRows,
  toCraftingRecipeRows,
  toItemListRows,
  toItemRows,
  toTravelerTaskRows,
  toTravelerTradeRows,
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

  test('leaves out the crafting recipes that require "The Art of Cheating"', () => {
    const [recipe] = fixtureTables().crafting_recipe_desc
    const rows = toCraftingRecipeRows(
      [
        { ...recipe, id: 1, required_knowledges: [12345] },
        { ...recipe, id: 2, required_knowledges: [1259124032] },
        { ...recipe, id: 3, required_knowledges: [] },
      ],
      new Map()
    )
    expect(rows.map((row) => row.gameId)).toEqual([2, 3])
  })

  test('leaves out the constructions and shop offers that require "The Art of Cheating"', () => {
    const tables = fixtureTables()
    const [building] = tables.construction_recipe_desc
    const [offer] = tables.traveler_trade_order_desc
    const cheat = { required_knowledges: [12345] }

    const buildings = toConstructionRecipeRows(
      [
        { ...building, id: 1, ...cheat },
        { ...building, id: 2 },
        // The Farming Field: players build it for the rice seedlings
        { ...building, id: 3, ...cheat, building_description_id: 1031 },
      ],
      new Map()
    )
    const offers = toTravelerTradeRows([
      { ...offer, id: 1, ...cheat },
      { ...offer, id: 2 },
    ])
    expect([buildings.map((row) => row.gameId), offers.map((row) => row.gameId)]).toEqual([
      [2, 3],
      [2],
    ])
  })

  test('the retired "Grow" from seeds becomes a planting with the guide\'s numbers', () => {
    const [recipe] = fixtureTables().crafting_recipe_desc
    const stack = (item_id: number, quantity: number) => ({ item_id, quantity, item_type: 'Item' })
    const grow = (id: number, inputs: ReturnType<typeof stack>[]) => ({
      ...recipe,
      id,
      name: 'Grow {0}',
      required_knowledges: [12345],
      hide_without_required_knowledge: true,
      building_requirement: { building_type: 99, tier: 1 },
      consumed_item_stacks: inputs,
      crafted_item_stacks: [stack(30, 1)],
    })
    const names = new Map([
      ['item:10', 'Infused Wispweave Seeds'],
      ['item:20', 'Infused Fertilizer'],
      ['item:11007', 'Water Bucket'],
      ['item:30', 'Infused Wispweave Plant'],
      ['item:31', 'Fine Wispweave Plant'],
    ] as const)
    const rows = toCraftingRecipeRows(
      [grow(1, [stack(10, 1), stack(20, 1)]), grow(2, [stack(31, 5), stack(20, 1)])],
      new Map(names)
    )

    expect(rows).toHaveLength(1)
    const [planting] = rows
    expect(planting).toMatchObject({
      gameId: 1,
      name: 'Grow Infused Wispweave Plant',
      verb: 'Grow',
      buildingTypeId: null,
      hiddenWithoutKnowledge: false,
      inputs: [
        { key: 'item:10', quantity: 5 },
        { key: 'item:20', quantity: 3 },
        { key: 'item:11007', quantity: 1 },
      ],
      outputs: [{ key: 'item:30', quantity: 5 }],
    })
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
