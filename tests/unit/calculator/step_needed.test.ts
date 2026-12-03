import { describe, expect, test } from 'vitest'
import { plan } from '@/services/calculator/production_planner'
import { RecipeGraph, type GraphItem, type GraphRecipe } from '@/services/calculator/recipe_graph'
import { emptyState } from '@/services/calculator/state_params'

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

// Sturdy Rope = 1 Sturdy Cloth Strip; two items take 1 rope each
const STRIP = 1
const ROPE = 2
const FIRST = 3
const SECOND = 4
const graph = new RecipeGraph(
  new Map([
    [STRIP, item(STRIP, 'Sturdy Cloth Strip')],
    [ROPE, item(ROPE, 'Sturdy Rope')],
    [FIRST, item(FIRST, 'First')],
    [SECOND, item(SECOND, 'Second')],
  ]),
  new Map([
    [10, recipe(10, STRIP)],
    [11, recipe(11, ROPE)],
    [12, recipe(12, ROPE)],
  ]),
  new Map([
    [ROPE, [{ recipeId: 10, yield: 1, deterministic: true }]],
    [FIRST, [{ recipeId: 11, yield: 1, deterministic: true }]],
    [SECOND, [{ recipeId: 12, yield: 1, deterministic: true }]],
  ])
)

const ropeStep = (targets: [number, number][]) =>
  plan(graph, {
    ...emptyState(),
    targets: targets.map(([itemId, quantity]) => ({ itemId, quantity })),
    choices: { [STRIP]: 'raw' },
    owned: { [ROPE]: 15 },
  }).steps.find((s) => s.itemId === ROPE)!

describe('a step made in one place and taken from stock in another', () => {
  test('counts the rope the stock covers before the step is made (15/48, not 15/36)', () => {
    const step = ropeStep([
      [FIRST, 12],
      [SECOND, 36],
    ])
    expect(step).toMatchObject({ done: false, needed: 48, quantity: 33, crafts: 33 })
  })
})
