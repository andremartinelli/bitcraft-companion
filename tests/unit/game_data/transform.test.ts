import { describe, expect, test } from 'vitest'
import type { PlantingRow } from '@/services/game_data/plantings'
import {
  GameDataFormatError,
  resolveRecipeName,
  toConstructionRecipeRows,
  toCraftingRecipeRows,
  toItemListRows,
  toItemRows,
  toResourceOriginRows,
  toTravelerTaskRows,
  toTravelerTradeRows,
  verbOf,
} from '@/services/game_data/transform'
import { fixtureTables, withResourceOrigins } from '../../helpers/game_data'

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

  test('the retired "Grow" from seeds becomes the game data\'s planting, with no Plant', () => {
    const [recipe] = fixtureTables().crafting_recipe_desc
    const stack = (item_id: number, quantity: number) => ({ item_id, quantity, item_type: 'Item' })
    const retired = (id: number, name: string, inputs: ReturnType<typeof stack>[]) => ({
      ...recipe,
      id,
      name,
      required_knowledges: [12345],
      hide_without_required_knowledge: true,
      building_requirement: { building_type: 99, tier: 1 },
      consumed_item_stacks: inputs,
      crafted_item_stacks: [stack(30, 1)],
    })
    // The Plant (item 30) is left out of the items (isCropPlant): no name
    const names = new Map([
      ['item:10', 'Infused Wispweave Seeds'],
      ['item:20', 'Infused Fertilizer'],
      ['item:11007', 'Water Bucket'],
      ['item:31', 'Fine Wispweave Plant'],
      ['item:40', 'Infused Wispweave Products'],
      ['item:41', 'Stunted Seed Drop'],
      ['item:50', 'Simple Wispweave Seeds'],
    ] as const)
    const planting: PlantingRow = {
      seed: { key: 'item:10', quantity: 5 },
      consumed: [
        { key: 'item:20', quantity: 3 },
        { key: 'item:11007', quantity: 1 },
      ],
      growMinutes: 60,
      harvest: [
        { key: 'item:40', quantity: 5 },
        { key: 'item:41', quantity: 1 },
      ],
    }
    const husk = {
      ...recipe,
      id: 3,
      name: 'Husk into {0}',
      consumed_item_stacks: [stack(30, 1)],
      crafted_item_stacks: [stack(40, 1)],
    }
    const rows = toCraftingRecipeRows(
      [
        retired(1, 'Grow {0}', [stack(10, 1), stack(20, 1), stack(11007, 1)]),
        // From plants of the tier below: retired, no planting
        retired(2, 'Grow {0}', [stack(31, 5), stack(20, 1)]),
        // Seeds the game data has no planting for
        retired(4, 'Grow {0}', [stack(50, 1), stack(20, 1)]),
        husk,
      ],
      new Map(names),
      [planting]
    )

    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({
      gameId: 1,
      name: 'Grow Infused Wispweave Products',
      verb: 'Grow',
      buildingTypeId: null,
      hiddenWithoutKnowledge: false,
      inputs: [
        { key: 'item:10', quantity: 5 },
        { key: 'item:20', quantity: 3 },
        { key: 'item:11007', quantity: 1 },
      ],
      // The rare drop of the harvest stays out
      outputs: [{ key: 'item:40', quantity: 5 }],
    })
  })

  test('leaves out the crop plants, which only the retired Grow made', () => {
    const [item] = fixtureTables().item_desc
    const rows = toItemRows(
      [
        { ...item, id: 1, tag: 'Filament Plant' },
        { ...item, id: 2, tag: 'Grain Plant' },
        { ...item, id: 3, tag: 'Vegetable Plant' },
        { ...item, id: 4, tag: 'Filament' },
      ],
      []
    )
    expect(rows.map((row) => row.gameId)).toEqual([4])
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

  test('a resource born from another: left by a depleted one or grown from one', () => {
    const tables = withResourceOrigins()
    const rows = toResourceOriginRows(tables.resource_desc, tables.resource_growth_recipe_desc)

    expect(rows).toContainEqual({
      resourceId: 93502474,
      originId: 541862086,
      cause: 'depletion',
      chance: 0.1359,
    })
    expect(rows).toContainEqual({
      resourceId: 1999373592,
      originId: 93502474,
      cause: 'growth',
      chance: 1,
    })
    // Id 0 is none: the resources that leave nothing, the growth into nothing
    expect(rows).toHaveLength(6)

    delete tables.resource_desc[0].on_destroy_yield_resource_chance
    expect(() => toResourceOriginRows(tables.resource_desc, [])).toThrow(GameDataFormatError)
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
