import { describe, expect, test } from 'vitest'
import { defaultProducer, plan, type PlanNode } from '@/services/calculator/production_planner'
import { present } from '@/services/calculator/presenter'
import {
  RecipeGraph,
  type GraphItem,
  type GraphRecipe,
  type Producer,
} from '@/services/calculator/recipe_graph'
import { emptyState } from '@/services/calculator/state_params'

const item = (id: number, name: string, tier: number): GraphItem => ({
  id,
  name,
  tier,
  rarity: 'Common',
  iconAssetName: null,
  kind: 'item',
  tag: null,
  removed: false,
})

const recipe = (
  id: number,
  name: string,
  inputs: [itemId: number, quantity: number][],
  hidden = false
): GraphRecipe => ({
  id,
  name,
  verb: name.split(' ')[0],
  skillName: 'Farming',
  skillLevel: 1,
  stationName: null,
  stationTier: null,
  toolName: null,
  toolTier: null,
  actionsRequired: 1,
  hidden,
  inputs: inputs.map(([itemId, quantity]) => ({ itemId, quantity })),
})

const made = (recipeId: number, amount: number, deterministic = true): Producer => ({
  recipeId,
  yield: amount,
  deterministic,
})

// Wispweave as in the game data: a plant grows from its seeds (or, T1, from
// 3 wild seeds; T2, from 5 plants of T1), and its harvest gives ≈ 5 filament
// and ≈ 1.6 seeds; an Upgrade turns 5 seeds into 1 of the next tier
const WILD = 1
const FERTILIZER = 2
const B_SEED = 3
const B_PLANT = 4
const B_FILAMENT = 5
const S_SEED = 6
const S_PLANT = 7
const S_FILAMENT = 8
const CATALYST = 9

const graph = new RecipeGraph(
  new Map([
    [WILD, item(WILD, 'Wild Fiberplant Seeds', 1)],
    [FERTILIZER, item(FERTILIZER, 'Fertilizer', 1)],
    [B_SEED, item(B_SEED, 'Basic Wispweave Seeds', 1)],
    [B_PLANT, item(B_PLANT, 'Basic Wispweave Plant', 1)],
    [B_FILAMENT, item(B_FILAMENT, 'Rough Wispweave Filament', 1)],
    [S_SEED, item(S_SEED, 'Simple Wispweave Seeds', 2)],
    [S_PLANT, item(S_PLANT, 'Simple Wispweave Plant', 2)],
    [S_FILAMENT, item(S_FILAMENT, 'Simple Wispweave Filament', 2)],
    [CATALYST, item(CATALYST, 'Basic Chemical Catalyst', 1)],
  ]),
  new Map([
    [
      75,
      recipe(
        75,
        'Grow Basic Wispweave Plant',
        [
          [WILD, 3],
          [FERTILIZER, 1],
        ],
        true
      ),
    ],
    [
      76,
      recipe(
        76,
        'Grow Basic Wispweave Plant',
        [
          [B_SEED, 1],
          [FERTILIZER, 1],
        ],
        true
      ),
    ],
    [77, recipe(77, 'Husk into Basic Wispweave Products', [[B_PLANT, 1]])],
    [78, recipe(78, 'Grow Basic Wispweave Seeds', [[B_PLANT, 1]], true)],
    [80, recipe(80, 'Craft Basic Chemical Catalyst', [[B_SEED, 10]])],
    [
      162,
      recipe(
        162,
        'Grow Simple Wispweave Plant',
        [
          [B_PLANT, 5],
          [FERTILIZER, 1],
        ],
        true
      ),
    ],
    [
      163,
      recipe(
        163,
        'Grow Simple Wispweave Plant',
        [
          [S_SEED, 1],
          [FERTILIZER, 1],
        ],
        true
      ),
    ],
    [164, recipe(164, 'Husk into Simple Wispweave Products', [[S_PLANT, 1]])],
    [
      4936,
      recipe(4936, 'Upgrade Simple Wispweave Seeds', [
        [B_SEED, 5],
        [FERTILIZER, 2],
      ]),
    ],
  ]),
  new Map([
    [B_PLANT, [made(75, 1), made(76, 1)]],
    [B_FILAMENT, [made(77, 5, false)]],
    [B_SEED, [made(77, 1.6, false), made(78, 3)]],
    [CATALYST, [made(80, 1)]],
    [S_PLANT, [made(162, 1), made(163, 1)]],
    [S_FILAMENT, [made(164, 5, false)]],
    [S_SEED, [made(164, 1.6, false), made(4936, 1)]],
  ]),
  new Map([
    [WILD, 'Foraging'],
    [FERTILIZER, 'Foraging'],
  ]),
  new Set([WILD, FERTILIZER])
)

const nodes = (trees: PlanNode[]): PlanNode[] =>
  trees.flatMap((node) => [node, ...nodes(node.children)])

describe('seeds the harvest gives back', () => {
  test('a planting from its own seeds, never one from another planting', () => {
    expect(graph.replantedSeed(76, B_PLANT)).toEqual({ itemId: B_SEED, perPlant: 1.6 })
    expect(graph.replantedSeed(163, S_PLANT)).toEqual({ itemId: S_SEED, perPlant: 1.6 })
    expect(graph.replantedSeed(75, B_PLANT)).toBeNull()
    expect(graph.replantedSeed(162, S_PLANT)).toBeNull()
    // Seeds from a plant: the plant comes back only through another planting
    expect(graph.replantedSeed(78, B_SEED)).toBeNull()
  })

  test('a plant grows from its own seeds by default', () => {
    expect(defaultProducer(graph, B_PLANT)?.recipeId).toBe(76)
    expect(defaultProducer(graph, S_PLANT)?.recipeId).toBe(163)
  })

  test('only the plantings of the tiers the plan uses, the seeds not made', () => {
    const state = {
      ...emptyState(),
      targets: [
        { itemId: B_FILAMENT, quantity: 10 },
        { itemId: S_FILAMENT, quantity: 10 },
      ],
    }
    const result = plan(graph, state)
    expect(result.steps.map((s) => s.recipeId).sort((a, b) => a - b)).toEqual([76, 77, 163, 164])
    const seeds = nodes(result.trees).filter((n) => n.itemId === B_SEED || n.itemId === S_SEED)
    expect(seeds.map((n) => [n.itemId, n.reason, n.needed])).toEqual([
      [B_SEED, 'replanted', 2],
      [S_SEED, 'replanted', 2],
    ])
    expect(result.materials.map((m) => m.itemId)).toEqual([FERTILIZER])
    expect(result.warnings).toEqual([])
  })

  test('seeds they have go into the planting, with no step of their own', () => {
    const state = {
      ...emptyState(),
      targets: [{ itemId: S_FILAMENT, quantity: 10 }],
      owned: { [S_SEED]: 5 },
    }
    const result = plan(graph, state)
    const seed = nodes(result.trees).find((n) => n.itemId === S_SEED)!
    expect([seed.reason, seed.fromOwned]).toEqual(['owned', 2])
    expect(result.steps.map((s) => s.recipeId).sort((a, b) => a - b)).toEqual([163, 164])
  })

  test('seeds as an ingredient still come from the harvest of wild-seed plants', () => {
    const result = plan(graph, { ...emptyState(), targets: [{ itemId: CATALYST, quantity: 1 }] })
    expect(result.steps.map((s) => s.recipeId).sort((a, b) => a - b)).toEqual([75, 77, 80])
    expect(result.rawMaterials.map((r) => r.itemId).sort()).toEqual([WILD, FERTILIZER].sort())
    expect(result.warnings).toEqual([])
  })

  test('a plant grown both ways in one plan: one planting step per recipe', () => {
    const state = {
      ...emptyState(),
      targets: [
        { itemId: CATALYST, quantity: 1 },
        { itemId: B_FILAMENT, quantity: 10 },
      ],
    }
    const plantings = plan(graph, state)
      .steps.filter((s) => s.itemId === B_PLANT)
      .map((s) => [s.recipeId, s.crafts])
      .sort((a, b) => a[0] - b[0])
    // 7 from wild seeds for the Catalyst's seeds, 2 from their own seeds for the filament
    expect(plantings).toEqual([
      [75, 7],
      [76, 2],
    ])
  })

  test('a place covered by what the other planting made over its need adds no step', () => {
    const state = {
      ...emptyState(),
      targets: [
        { itemId: CATALYST, quantity: 1 },
        { itemId: B_FILAMENT, quantity: 2 },
      ],
    }
    // 7 plantings for 6.25 plants: the 0.4 plant the filament takes is already there
    const plantings = plan(graph, state).steps.filter((s) => s.itemId === B_PLANT)
    expect(plantings).toEqual([expect.objectContaining({ recipeId: 75, crafts: 7, needed: 6.65 })])
  })

  test('a recipe chosen for the seeds is followed', () => {
    const state = {
      ...emptyState(),
      targets: [{ itemId: S_FILAMENT, quantity: 10 }],
      choices: { [S_SEED]: 4936 },
    }
    const steps = plan(graph, state).steps.map((s) => s.recipeId)
    expect(steps).toContain(4936)
  })

  test('the seed card says it comes back and how to get the first ones', () => {
    const state = {
      ...emptyState(),
      targets: [
        { itemId: B_FILAMENT, quantity: 10 },
        { itemId: S_FILAMENT, quantity: 10 },
      ],
    }
    const panel = present(graph, state, plan(graph, state))
    const seedLines = (plantId: number) =>
      panel.rounds
        .flatMap((r) => r.steps)
        .find((s) => s.itemId === plantId)!
        .inputs.map((i) => i.seedLines)
    expect(seedLines(S_PLANT)).toEqual([
      [
        'Volta na colheita: cada Simple Wispweave Plant dá ≈ 1,6',
        'Sem nenhuma: Upgrade Simple Wispweave Seeds (5 Basic Wispweave Seeds + 2 Fertilizer)',
      ],
      null,
    ])
    // T1 has no Upgrade: the first seeds come from a planting of wild seeds
    expect(seedLines(B_PLANT)[0]).toEqual([
      'Volta na colheita: cada Basic Wispweave Plant dá ≈ 1,6',
      'Sem nenhuma: Grow Basic Wispweave Plant (3 Wild Fiberplant Seeds + 1 Fertilizer)',
    ])
  })
})

describe('seeds an ingredient takes, multiplied on the farm (farmSeeds)', () => {
  const catalyst = (extra: Partial<ReturnType<typeof emptyState>> = {}) => ({
    ...emptyState(),
    targets: [{ itemId: CATALYST, quantity: 1 }],
    ...extra,
  })

  test('the farm seeds: replanted seeds, with what one planting adds', () => {
    expect(graph.farmSeed(B_SEED)).toEqual({
      plantId: B_PLANT,
      recipeId: 76,
      perPlant: 1.6,
      gain: expect.closeTo(0.6),
    })
    expect(graph.farmSeed(WILD)).toBeNull()
    expect(graph.farmSeed(B_PLANT)).toBeNull()
  })

  test('a raw material: no Upgrade, no planting of wild seeds', () => {
    const result = plan(graph, catalyst(), { farmSeeds: true })
    expect(result.steps.map((s) => s.recipeId)).toEqual([80])
    const seed = nodes(result.trees).find((n) => n.itemId === B_SEED)!
    expect([seed.reason, seed.missing, seed.children]).toEqual(['farmed', 10, []])
    expect(result.materials.map((m) => [m.itemId, m.missing])).toEqual([[B_SEED, 10]])
  })

  test('"Outras fontes" says how to multiply them and how many plantings', () => {
    const state = catalyst()
    const panel = present(graph, state, plan(graph, state, { farmSeeds: true }))
    expect(panel.otherSources?.entries.map((m) => [m.item.name, m.purchaseLabel])).toEqual([
      ['Basic Wispweave Seeds', 'multiplique na fazenda'],
    ])
    expect(panel.otherSources!.entries[0].seedLines).toEqual([
      'Multiplique na fazenda, fora do plano: plante e replante',
      'Volta na colheita: cada Basic Wispweave Plant dá ≈ 1,6',
      '10 sementes ≈ 17 plantios (cada um: 1 Fertilizer)',
      'Sem nenhuma: Grow Basic Wispweave Plant (3 Wild Fiberplant Seeds + 1 Fertilizer)',
    ])
  })

  test('seeds they have count, and a recipe chosen for the seeds is followed', () => {
    const owned = plan(graph, catalyst({ owned: { [B_SEED]: 10 } }), { farmSeeds: true })
    expect(owned.materials).toEqual([expect.objectContaining({ itemId: B_SEED, missing: 0 })])
    const chosen = plan(graph, catalyst({ choices: { [B_SEED]: 78 } }), { farmSeeds: true })
    expect(chosen.steps.map((s) => s.recipeId)).toContain(78)
  })

  test('seeds as the target are still made: the Upgrade takes the tier below', () => {
    const state = {
      ...emptyState(),
      targets: [{ itemId: S_SEED, quantity: 1 }],
      choices: { [S_SEED]: 4936 },
    }
    const result = plan(graph, state, { farmSeeds: true })
    expect(nodes(result.trees).some((n) => n.reason === 'farmed')).toBe(false)
    expect(result.steps.map((s) => s.recipeId)).toContain(4936)
  })
})
