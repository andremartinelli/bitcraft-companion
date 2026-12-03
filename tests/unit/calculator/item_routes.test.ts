import { describe, expect, test } from 'vitest'
import { formatNumber } from '@/lib/format'
import { plan, type CalculatorState } from '@/services/calculator/production_planner'
import { present } from '@/services/calculator/presenter'
import { RecipeGraph, type GraphItem, type GraphRecipe } from '@/services/calculator/recipe_graph'
import { emptyState } from '@/services/calculator/state_params'

// "Vai para" in a card's tooltip: each route of the item to the plan's target

const item = (id: number, name: string): GraphItem => ({
  id,
  name,
  tier: 1,
  rarity: 'Common',
  iconAssetName: null,
  kind: 'item',
  tag: null,
  removed: false,
})

const recipe = (id: number, name: string, inputs: [number, number][]): GraphRecipe => ({
  id,
  name,
  verb: 'Craft',
  skillName: 'Farming',
  skillLevel: 1,
  stationName: null,
  stationTier: null,
  toolName: null,
  toolTier: null,
  actionsRequired: 1,
  hidden: false,
  inputs: inputs.map(([itemId, quantity]) => ({ itemId, quantity })),
})

// 3 Berry make 4 Fertilizer; each plant takes 1 Fertilizer; a Kiln takes 20
const BERRY = 1
const FERTILIZER = 2
const EMBERGRAIN = 3
const STARBULB = 4
const KILN = 900
const graph = new RecipeGraph(
  new Map([
    [BERRY, item(BERRY, 'Basic Berry')],
    [FERTILIZER, item(FERTILIZER, 'Basic Fertilizer')],
    [EMBERGRAIN, item(EMBERGRAIN, 'Basic Embergrain Plant')],
    [STARBULB, item(STARBULB, 'Basic Starbulb Plant')],
  ]),
  new Map([
    [10, recipe(10, 'Make Fertilizer', [[BERRY, 3]])],
    [11, recipe(11, 'Grow Embergrain', [[FERTILIZER, 1]])],
    [12, recipe(12, 'Grow Starbulb', [[FERTILIZER, 1]])],
  ]),
  new Map([
    [FERTILIZER, [{ recipeId: 10, yield: 4, deterministic: true }]],
    [EMBERGRAIN, [{ recipeId: 11, yield: 1, deterministic: true }]],
    [STARBULB, [{ recipeId: 12, yield: 1, deterministic: true }]],
  ]),
  new Map(),
  new Set(),
  new Map([[KILN, recipe(KILN, 'Kiln', [[FERTILIZER, 20]])]])
)

const routesOf = (state: CalculatorState, itemId: number, g = graph) => {
  const panel = present(g, state, plan(g, state))
  const cards = [
    ...panel.materials.map((m) => ({ itemId: m.itemId, routes: m.routes })),
    ...panel.rounds.flatMap((r) => r.steps.map((s) => ({ itemId: s.itemId, routes: s.routes }))),
  ]
  const routes = cards.find((c) => c.itemId === itemId)!.routes
  return (
    routes && {
      total: routes.total,
      more: routes.more,
      lines: routes.routes.map(
        (r) =>
          (r.approximate ? '≈ ' : '') +
          r.stops
            .map((s) =>
              'item' in s
                ? `${formatNumber(s.amount)} ${s.item.name}`
                : `${formatNumber(s.amount)}× ${s.building}`
            )
            .join(' → ')
      ),
    }
  )
}

const stateOf = (targets: [number, number][], extra: Partial<CalculatorState> = {}) => ({
  ...emptyState(),
  targets: targets.map(([itemId, quantity]) => ({ itemId, quantity })),
  ...extra,
})

describe('the routes of an item to the plan', () => {
  test('each place takes its share: 45 Berry make 60 Fertilizer, 20 and 40 of it go on', () => {
    const state = stateOf([
      [EMBERGRAIN, 20],
      [STARBULB, 40],
    ])
    expect(routesOf(state, BERRY)).toEqual({
      total: 45,
      more: 0,
      lines: [
        '30 Basic Berry → 40 Basic Fertilizer → 40 Basic Starbulb Plant',
        '15 Basic Berry → 20 Basic Fertilizer → 20 Basic Embergrain Plant',
      ],
    })
    // An item only kept as a target goes nowhere else: nothing to say
    expect(routesOf(state, STARBULB)).toBeNull()
  })

  test('what they have of an item takes its share: only the part they make carries the berries', () => {
    // 60 Fertilizer, 20 in stock: 30 Berry make the other 40, split 1:2 like the plants
    const state = stateOf(
      [
        [EMBERGRAIN, 20],
        [STARBULB, 40],
      ],
      { owned: { [FERTILIZER]: 20 } }
    )
    expect(routesOf(state, BERRY)?.lines).toEqual([
      '20 Basic Berry → 26,67 Basic Fertilizer → 26,67 Basic Starbulb Plant',
      '10 Basic Berry → 13,33 Basic Fertilizer → 13,33 Basic Embergrain Plant',
    ])
  })

  test('the extra of whole crafts goes nowhere: each route ends at what the target takes', () => {
    // 61 Fertilizer take 16 crafts, 48 Berry, that make 64: 3 are left over
    const state = stateOf([
      [EMBERGRAIN, 21],
      [STARBULB, 40],
    ])
    expect(routesOf(state, BERRY)).toEqual({
      total: 48,
      more: 0,
      lines: [
        '30 Basic Berry → 40 Basic Fertilizer → 40 Basic Starbulb Plant',
        '15,75 Basic Berry → 21 Basic Fertilizer → 21 Basic Embergrain Plant',
      ],
    })
  })

  test('a target on the way and a building: the routes end there', () => {
    const state = stateOf(
      [
        [STARBULB, 40],
        [FERTILIZER, 10],
      ],
      { buildings: [{ recipeId: KILN, quantity: 1 }] }
    )
    // 40 + 10 + 20 = 70 Fertilizer: 18 crafts make 72
    expect(routesOf(state, FERTILIZER)).toEqual({
      total: 70,
      more: 0,
      lines: [
        '40 Basic Fertilizer → 40 Basic Starbulb Plant',
        '20 Basic Fertilizer → 1× Kiln',
        '10 Basic Fertilizer',
      ],
    })
  })

  test('the 8 largest routes, then how many others', () => {
    // RAW goes into 10 targets, the k-th takes k
    const targets = Array.from({ length: 10 }, (_, k) => 2 + k)
    const many = new RecipeGraph(
      new Map([
        [1, item(1, 'Raw')],
        ...targets.map((id) => [id, item(id, `Target ${id - 1}`)] as const),
      ]),
      new Map(targets.map((id) => [id, recipe(id, `Craft ${id}`, [[1, 1]])])),
      new Map(targets.map((id) => [id, [{ recipeId: id, yield: 1, deterministic: true }]]))
    )
    const routes = routesOf(stateOf(targets.map((id) => [id, id - 1])), 1, many)
    expect(routes).toEqual({
      total: 55,
      more: 2,
      lines: [10, 9, 8, 7, 6, 5, 4, 3].map((k) => `${k} Raw → ${k} Target ${k}`),
    })
  })
})
