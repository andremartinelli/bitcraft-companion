import { describe, expect, test } from 'vitest'
import {
  GameDataFormatError,
  resolveRecipeName,
  toCraftingRecipeRows,
  toItemRows,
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

  test('stops on a recipe with two skill requirements', () => {
    const [recipe] = fixtureTables().crafting_recipe_desc
    recipe.level_requirements.push({ skill_id: 3, level: 1 })

    expect(() => toCraftingRecipeRows([recipe], new Map())).toThrow(GameDataFormatError)
    expect(() => toCraftingRecipeRows([recipe], new Map())).toThrow(/crafting 100/)
  })
})
