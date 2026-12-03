import { describe, expect, test } from 'vitest'
import { plan } from '@/services/calculator/production_planner'
import { RecipeGraph, type GraphItem, type GraphRecipe } from '@/services/calculator/recipe_graph'
import { emptyState } from '@/services/calculator/state_params'

// An item the plan takes in more than one place: the step adds them all up

const item = (id: number, name: string): GraphItem => ({
  id,
  name,
  tier: 3,
  rarity: 'Common',
  iconAssetName: null,
  kind: 'item',
  tag: 'Material',
  removed: false,
})

const recipe = (id: number, input: number): GraphRecipe => ({
  id,
  name: `Craft ${id}`,
  verb: 'Craft',
  skillName: 'Tailoring',
  skillLevel: 1,
  stationName: null,
  stationTier: null,
  toolName: null,
  toolTier: null,
  actionsRequired: 1,
  hidden: false,
  inputs: [{ itemId: input, quantity: 1 }],
})

// MADE = 1 RAW, `yield` per craft; FIRST and SECOND take 1 MADE each
const RAW = 1
const MADE = 2
const FIRST = 3
const SECOND = 4
const graphOf = (yieldOfMade: number) =>
  new RecipeGraph(
    new Map([
      [RAW, item(RAW, 'Raw')],
      [MADE, item(MADE, 'Made')],
      [FIRST, item(FIRST, 'First')],
      [SECOND, item(SECOND, 'Second')],
    ]),
    new Map([
      [10, recipe(10, RAW)],
      [11, recipe(11, MADE)],
      [12, recipe(12, MADE)],
    ]),
    new Map([
      [MADE, [{ recipeId: 10, yield: yieldOfMade, deterministic: true }]],
      [FIRST, [{ recipeId: 11, yield: 1, deterministic: true }]],
      [SECOND, [{ recipeId: 12, yield: 1, deterministic: true }]],
    ])
  )

const planOf = (yieldOfMade: number, targets: [number, number][], owned = {}) =>
  plan(graphOf(yieldOfMade), {
    ...emptyState(),
    targets: targets.map(([itemId, quantity]) => ({ itemId, quantity })),
    choices: { [RAW]: 'raw' },
    owned,
  })

describe('an item the stock covers in one place and that is made in another', () => {
  test('the step counts both: 15 Sturdy Rope in stock, 12 + 36 taken, shows 15/48', () => {
    const step = planOf(
      1,
      [
        [FIRST, 12],
        [SECOND, 36],
      ],
      { [MADE]: 15 }
    ).steps.find((s) => s.itemId === MADE)
    expect(step).toMatchObject({ done: false, needed: 48, quantity: 33, crafts: 33 })
  })
})

describe('an item whose craft makes more than one', () => {
  // 2 Leather Straps per Leather: one craft covers both items
  const result = planOf(2, [
    [FIRST, 1],
    [SECOND, 1],
  ])

  test('what one place makes over its need goes to the next one', () => {
    expect(result.steps.find((s) => s.itemId === MADE)).toMatchObject({
      needed: 2,
      quantity: 2,
      crafts: 1,
    })
    expect(result.materials).toEqual([
      expect.objectContaining({ itemId: RAW, needed: 1, missing: 1 }),
    ])
  })

  test('the place covered by that surplus makes nothing and waits for it', () => {
    const [, second] = result.trees
    expect(second.children[0]).toMatchObject({ itemId: MADE, needed: 1, missing: 1, crafts: 0 })
    expect(second.children[0].children).toEqual([])
    expect(result.steps.find((s) => s.itemId === SECOND)).toMatchObject({
      readyCrafts: 0,
      waitingOn: [{ itemId: MADE, missing: 1, crafted: true }],
    })
  })
})
