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

const item = (id: number, name: string, tier: number, tag: string | null = null): GraphItem => ({
  id,
  name,
  tier,
  rarity: 'Common',
  iconAssetName: null,
  kind: 'item',
  tag,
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

// Wispweave as in the game data: 5 seeds + 3 fertilizer + 1 Water Bucket
// give 5 Products (T1 also from 5 wild seeds), each ≈ 5 filament and ≈ 1.6
// seeds; an Upgrade turns 5 seeds into 1 of the next tier
const WILD = 1
const FERTILIZER = 2
const B_SEED = 3
const B_PRODUCTS = 4
const B_FILAMENT = 5
const S_SEED = 6
const S_PRODUCTS = 7
const S_FILAMENT = 8
const CATALYST = 9
const S_CATALYST = 10
const RICE_SEED = 11
const RICE_SEEDLING = 12
const WATER = 13

const planting = (id: number, name: string, seedId: number) =>
  recipe(id, `Grow ${name}`, [
    [seedId, 5],
    [FERTILIZER, 3],
    [WATER, 1],
  ])

const graph = new RecipeGraph(
  new Map([
    [WILD, item(WILD, 'Wild Fiberplant Seeds', 1)],
    [FERTILIZER, item(FERTILIZER, 'Fertilizer', 1, 'Fertilizer')],
    [B_SEED, item(B_SEED, 'Basic Wispweave Seeds', 1)],
    [B_PRODUCTS, item(B_PRODUCTS, 'Basic Wispweave Products', 1)],
    [B_FILAMENT, item(B_FILAMENT, 'Rough Wispweave Filament', 1)],
    [S_SEED, item(S_SEED, 'Simple Wispweave Seeds', 2)],
    [S_PRODUCTS, item(S_PRODUCTS, 'Simple Wispweave Products', 2)],
    [S_FILAMENT, item(S_FILAMENT, 'Simple Wispweave Filament', 2)],
    [CATALYST, item(CATALYST, 'Basic Chemical Catalyst', 1)],
    [S_CATALYST, item(S_CATALYST, 'Simple Chemical Catalyst', 2)],
    [RICE_SEED, item(RICE_SEED, 'Basic Tropical Rice Seeds', 1, 'Grain Seeds')],
    [RICE_SEEDLING, item(RICE_SEEDLING, 'Basic Tropical Rice Seedling', 1, 'Grain Seedling')],
    [WATER, item(WATER, 'Water Bucket', 1, 'Water')],
  ]),
  new Map([
    [75, planting(75, 'Basic Wispweave Products', WILD)],
    [76, planting(76, 'Basic Wispweave Products', B_SEED)],
    [80, recipe(80, 'Craft Basic Chemical Catalyst', [[B_SEED, 10]])],
    [81, recipe(81, 'Craft Simple Chemical Catalyst', [[S_SEED, 10]])],
    [
      90,
      {
        ...recipe(90, 'Grow Basic Tropical Rice Seedling', [
          [RICE_SEED, 1],
          [WATER, 1],
        ]),
        stationName: 'Farming Field',
        stationTier: 1,
      },
    ],
    [163, planting(163, 'Simple Wispweave Products', S_SEED)],
    [
      4936,
      recipe(4936, 'Upgrade Simple Wispweave Seeds', [
        [B_SEED, 5],
        [FERTILIZER, 2],
      ]),
    ],
  ]),
  new Map([
    [B_PRODUCTS, [made(75, 5), made(76, 5)]],
    [B_FILAMENT, [made(75, 25, false), made(76, 25, false)]],
    [B_SEED, [made(75, 8, false), made(76, 8, false)]],
    [CATALYST, [made(80, 1)]],
    [S_CATALYST, [made(81, 1)]],
    [RICE_SEEDLING, [made(90, 1)]],
    [S_PRODUCTS, [made(163, 5)]],
    [S_FILAMENT, [made(163, 25, false)]],
    [S_SEED, [made(163, 8, false), made(4936, 1)]],
  ]),
  new Map([
    [WILD, 'Foraging'],
    [FERTILIZER, 'Foraging'],
    [RICE_SEED, 'Foraging'],
    [WATER, 'Foraging'],
  ]),
  new Set([WILD, FERTILIZER, RICE_SEED, WATER])
)

const nodes = (trees: PlanNode[]): PlanNode[] =>
  trees.flatMap((node) => [node, ...nodes(node.children)])

describe('seeds the harvest gives back', () => {
  test('a planting from its own seeds, never one from other seeds', () => {
    expect(graph.replantedSeed(76)).toEqual({ itemId: B_SEED, multiplier: 1.6 })
    expect(graph.replantedSeed(163)).toEqual({ itemId: S_SEED, multiplier: 1.6 })
    // Wild seeds give Basic seeds back, not wild ones; an Upgrade and rice are no harvest
    expect([75, 4936, 90].map((id) => graph.replantedSeed(id))).toEqual([null, null, null])
  })

  test('a crop grows from its own seeds by default; its seeds, from wild ones', () => {
    expect(defaultProducer(graph, B_FILAMENT)?.recipeId).toBe(76)
    expect(defaultProducer(graph, S_FILAMENT)?.recipeId).toBe(163)
    expect(defaultProducer(graph, B_SEED)?.recipeId).toBe(75)
  })

  test('without the farm, the seeds a planting takes are made: by the Upgrade, in T1 from wild seeds', () => {
    const state = {
      ...emptyState(),
      targets: [
        { itemId: B_FILAMENT, quantity: 10 },
        { itemId: S_FILAMENT, quantity: 10 },
      ],
    }
    const result = plan(graph, state)
    // One whole planting each (25 filament for the 10 they take); 5 Simple seeds by
    // the Upgrade take 25 Basic, and with the 5 the Basic planting takes, 4 wild plantings
    expect(result.steps.map((s) => [s.recipeId, s.crafts])).toEqual([
      [75, 4],
      [76, 1],
      [4936, 5],
      [163, 1],
    ])
    expect(result.farms).toEqual([])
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
    expect([seed.reason, seed.fromOwned]).toEqual(['owned', 5])
    expect(result.steps.map((s) => s.recipeId)).toEqual([163])
  })

  test('seeds as an ingredient still come from the harvest of wild seeds', () => {
    const result = plan(graph, { ...emptyState(), targets: [{ itemId: CATALYST, quantity: 1 }] })
    expect(result.steps.map((s) => s.recipeId).sort((a, b) => a - b)).toEqual([75, 80])
    expect(result.rawMaterials.map((r) => r.itemId).sort()).toEqual(
      [WILD, FERTILIZER, WATER].sort()
    )
    expect(result.warnings).toEqual([])
  })

  test('a crop planted both ways in one plan: one planting step per recipe', () => {
    const state = {
      ...emptyState(),
      targets: [
        { itemId: CATALYST, quantity: 1 },
        { itemId: B_FILAMENT, quantity: 10 },
      ],
    }
    const plantings = plan(graph, state)
      .steps.filter((s) => graph.recipes.get(s.recipeId)?.verb === 'Grow')
      .map((s) => [s.recipeId, s.crafts])
      .sort((a, b) => a[0] - b[0])
    // 2 of wild seeds for the Catalyst's 10 seeds (≈ 16), 1 of their own seeds for the filament
    expect(plantings).toEqual([
      [75, 2],
      [76, 1],
    ])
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
    const seedLines = (itemId: number) =>
      panel.rounds
        .flatMap((r) => r.steps)
        .find((s) => s.itemId === itemId)!
        .inputs.map((i) => i.seedLines)
    expect(seedLines(S_FILAMENT)).toEqual([
      [
        'Volta na colheita: cada plantio de 5 dá ≈ 8',
        'Sem nenhuma: Upgrade Simple Wispweave Seeds (5 Basic Wispweave Seeds + 2 Fertilizer)',
      ],
      null,
      null,
    ])
    // T1 has no Upgrade: the first seeds come from a planting of wild seeds
    expect(seedLines(B_FILAMENT)[0]).toEqual([
      'Volta na colheita: cada plantio de 5 dá ≈ 8',
      'Sem nenhuma: Grow Basic Wispweave Products (5 Wild Fiberplant Seeds + 3 Fertilizer + 1 Water Bucket)',
    ])
  })
})

describe('seeds an ingredient takes, multiplied on the farm (farmSeeds)', () => {
  const catalyst = (itemId: number, extra: Partial<ReturnType<typeof emptyState>> = {}) => ({
    ...emptyState(),
    targets: [{ itemId, quantity: 1 }],
    ...extra,
  })
  const farmed = { farmSeeds: true }
  const farmOf = (result: ReturnType<typeof plan>, seedId: number) =>
    result.farms.find((f) => f.seedId === seedId)!
  const amounts = (result: ReturnType<typeof plan>) =>
    Object.fromEntries(result.materials.map((m) => [m.itemId, m.missing]))

  test('the farm seeds: replanted seeds, with what a planting gives back per seed', () => {
    expect(graph.farmSeed(B_SEED)).toEqual({
      recipeId: 76,
      seeds: 5,
      fertilizer: 3,
      // No growth from the game data (a snapshot made before it): the wait by tier
      growMinutes: 5,
      multiplier: 1.6,
    })
    expect(graph.farmSeed(WILD)).toBeNull()
    expect(graph.farmSeed(B_PRODUCTS)).toBeNull()
  })

  test("the game data's wait for the crop to grow", () => {
    const patched = new RecipeGraph(
      graph.items,
      graph.recipes,
      graph.producers,
      graph.gatherers,
      graph.gatheredDirectly,
      graph.constructions,
      graph.purchases,
      graph.hexCoinId,
      new Map([[B_SEED, { growMinutes: 7 }]])
    )
    const result = plan(patched, catalyst(CATALYST), farmed)
    expect(farmOf(result, B_SEED)).toMatchObject({ plantings: 2, cycles: 2, growMinutes: 7 })
  })

  test('T1: the first planting is of 5 wild seeds, then plant and replant', () => {
    const result = plan(graph, catalyst(CATALYST), farmed)
    expect(result.steps.map((s) => s.recipeId)).toEqual([80])
    const seed = nodes(result.trees).find((n) => n.itemId === B_SEED)!
    expect([seed.reason, seed.missing]).toEqual(['farmed', 10])
    // 5 wild → 8, plant 5 → 11: 2 plantings, 2 waits, 6 fertilizer
    expect(farmOf(result, B_SEED)).toMatchObject({
      start: { kind: 'wild', itemId: WILD, quantity: 5 },
      plantings: 2,
      cycles: 2,
      growMinutes: 5,
    })
    expect(amounts(result)).toEqual({ [B_SEED]: 10, [WILD]: 5, [FERTILIZER]: 6 })
  })

  test('T2: 5 by the Upgrade, whose seeds below farm too, before the catalyst', () => {
    const result = plan(graph, catalyst(S_CATALYST), farmed)
    expect(result.farms.map((f) => [f.seedId, f.plantings, f.cycles])).toEqual([
      [S_SEED, 2, 2],
      // 25 for the Upgrade: 5 wild → 8 → 11 → 17 → 26
      [B_SEED, 7, 4],
    ])
    expect(farmOf(result, S_SEED).start).toEqual({ kind: 'upgrade', recipeId: 4936, quantity: 5 })
    // Fertilizer: 10 for the Upgrade, 6 and 21 for the plantings
    expect(amounts(result)).toMatchObject({
      [S_SEED]: 10,
      [B_SEED]: 25,
      [WILD]: 5,
      [FERTILIZER]: 37,
    })
    expect(result.steps.map((s) => [s.recipeId, s.crafts, s.round])).toEqual([
      [4936, 5, 1],
      [81, 1, 2],
    ])
  })

  test('5 they have start the farm, with no Upgrade', () => {
    const result = plan(graph, catalyst(S_CATALYST, { owned: { [S_SEED]: 6 } }), farmed)
    expect(farmOf(result, S_SEED)).toMatchObject({ start: null, owned: 6, plantings: 2, cycles: 2 })
    expect(result.steps.map((s) => s.recipeId)).toEqual([81])
    expect(plan(graph, catalyst(CATALYST, { owned: { [B_SEED]: 10 } }), farmed).farms).toEqual([])
  })

  test('the tooltip: first planting, what a planting takes, plantings and waits', () => {
    const state = catalyst(S_CATALYST)
    const panel = present(graph, state, plan(graph, state, farmed))
    const row = panel.otherSources!.entries.find((m) => m.itemId === S_SEED)!
    expect(row.purchaseLabel).toBe('multiplique na fazenda')
    expect(row.seedLines).toEqual([
      'Multiplique na fazenda: plante e replante',
      '1º plantio: 5 pelo Upgrade (nas Etapas)',
      'Cada plantio: 5 sementes + 3 Fertilizer + 1 Water Bucket (o balde volta) → ≈ 8; plante em Fertile Ground',
      '2 plantios em 2 ciclos de 30 min ≈ 1 h de espera; com os tiers de baixo, ≈ 1 h 20 min',
      'O fertilizante (6 Fertilizer) está nas Etapas',
    ])
  })

  test("the account's wait limit cuts cycles where it costs the fewest berries", () => {
    // No limit: 2 cycles of 30 min for T2, 4 of 5 min below: 80 min
    const result = plan(graph, catalyst(S_CATALYST), { farmSeeds: true, farmWaitMinutes: 60 })
    const wait = (seedId: number) =>
      farmOf(result, seedId).cycles * farmOf(result, seedId).growMinutes
    expect(wait(S_SEED) + wait(B_SEED)).toBeLessThanOrEqual(60)
    expect(result.farms.some((f) => f.limited)).toBe(true)
    const none = plan(graph, catalyst(S_CATALYST), { farmSeeds: true, farmWaitMinutes: 600 })
    expect(none.farms.map((f) => [f.cycles, f.limited])).toEqual([
      [2, false],
      [4, false],
    ])
  })

  test('a recipe chosen for the seeds is followed', () => {
    const chosen = plan(graph, catalyst(CATALYST, { choices: { [B_SEED]: 75 } }), farmed)
    expect(chosen.steps.map((s) => s.recipeId)).toContain(75)
    expect(chosen.farms).toEqual([])
  })

  // A crop's own plantings are plantings of its seeds' farm, whose seeds come back
  const crop = (itemId: number, quantity: number, owned: Record<number, number> = {}) => ({
    ...emptyState(),
    targets: [{ itemId, quantity }],
    owned,
  })

  test("a crop's planting seeds in T1: 5 wild seeds start the farm", () => {
    // 50 filament: 2 plantings of 5 Basic seeds
    const result = plan(graph, crop(B_FILAMENT, 50), farmed)
    expect(result.steps.map((s) => [s.recipeId, s.crafts])).toEqual([[76, 2]])
    const seed = nodes(result.trees).find((n) => n.itemId === B_SEED)!
    expect([seed.reason, seed.needed, seed.missing]).toEqual(['farmed', 10, 10])
    // 5 wild → 8, plant 1 → 11, plant 1: the wild planting and the crop's 2, in 3 waits
    expect(farmOf(result, B_SEED)).toMatchObject({
      crops: 2,
      start: { kind: 'wild', itemId: WILD, quantity: 5 },
      plantings: 3,
      cycles: 3,
    })
    // 6 fertilizer in the crop's step, 3 for the wild planting
    expect(amounts(result)).toEqual({ [B_SEED]: 10, [WILD]: 5, [FERTILIZER]: 9, [WATER]: 2 })
  })

  test("a crop's planting seeds in T2: 5 by the Upgrade start the farm", () => {
    // 100 filament: 4 plantings, 20 Simple seeds
    const result = plan(graph, crop(S_FILAMENT, 100), farmed)
    expect(result.farms.map((f) => [f.seedId, f.crops, f.plantings, f.cycles])).toEqual([
      // 5 → 8, plant 1 → 11, plant 2
      [S_SEED, 4, 4, 3],
      [B_SEED, 0, 7, 4],
    ])
    expect(farmOf(result, S_SEED).start).toEqual({ kind: 'upgrade', recipeId: 4936, quantity: 5 })
    expect(result.steps.map((s) => [s.recipeId, s.crafts, s.round])).toEqual([
      [4936, 5, 1],
      [163, 4, 2],
    ])
    // Fertilizer: 10 for the Upgrade, 12 in the crop's step, 21 for the Basic farm
    expect(amounts(result)).toMatchObject({ [S_SEED]: 20, [FERTILIZER]: 43 })
  })

  test("seeds they have start a crop's farm; all of them, no farm", () => {
    const some = plan(graph, crop(S_FILAMENT, 100, { [S_SEED]: 7 }), farmed)
    // 7 → plant 1 → 10 → plant 2 → plant 1
    expect(some.farms).toMatchObject([{ seedId: S_SEED, owned: 7, start: null, cycles: 3 }])
    expect(some.steps.map((s) => s.recipeId)).toEqual([163])
    const all = plan(graph, crop(S_FILAMENT, 100, { [S_SEED]: 20 }), farmed)
    expect(all.farms).toEqual([])
    expect(nodes(all.trees).find((n) => n.itemId === S_SEED)!.reason).toBe('owned')
  })

  test('a crop and an ingredient share one farm per seed', () => {
    const state = {
      ...emptyState(),
      targets: [
        { itemId: CATALYST, quantity: 1 },
        { itemId: B_FILAMENT, quantity: 25 },
      ],
    }
    // 10 seeds to keep and 1 planting: 5 wild → 8, plant 1 → 11
    expect(plan(graph, state, farmed).farms).toMatchObject([
      { seedId: B_SEED, needed: 15, crops: 1, plantings: 2, cycles: 2 },
    ])
  })

  test("the planting's seed card shows its farm", () => {
    const state = crop(B_FILAMENT, 50)
    const panel = present(graph, state, plan(graph, state, farmed))
    const card = panel.rounds
      .flatMap((r) => r.steps)
      .find((s) => s.itemId === B_FILAMENT)!
      .inputs.find((i) => i.item.id === B_SEED)!
    expect(card.seedLines).toEqual([
      'Multiplique na fazenda: plante e replante',
      '1º plantio: 5 Wild Fiberplant Seeds',
      'Cada plantio: 5 sementes + 3 Fertilizer + 1 Water Bucket (o balde volta) → ≈ 8; plante em Fertile Ground',
      '3 plantios em 3 ciclos de 5 min ≈ 15 min de espera',
      'O fertilizante (9 Fertilizer) está nas Etapas',
    ])
  })

  test("the wait limit starts a crop's farm with more seeds", () => {
    // No limit: 3 cycles of 30 min for T2, 4 of 5 min below: 110 min
    const result = plan(graph, crop(S_FILAMENT, 100), { farmSeeds: true, farmWaitMinutes: 60 })
    const wait = (seedId: number) =>
      (result.farms.find((f) => f.seedId === seedId)?.cycles ?? 0) * (seedId === S_SEED ? 30 : 5)
    expect(wait(S_SEED) + wait(B_SEED)).toBeLessThanOrEqual(60)
    expect(farmOf(result, S_SEED)).toMatchObject({ crops: 4, limited: true })
  })

  test('seeds as the target are made; the seeds their Upgrade takes farm', () => {
    const state = {
      ...emptyState(),
      targets: [{ itemId: S_SEED, quantity: 1 }],
      choices: { [S_SEED]: 4936 },
    }
    const result = plan(graph, state, farmed)
    expect(result.steps.map((s) => s.recipeId)).toContain(4936)
    expect(result.farms.map((f) => f.seedId)).toEqual([B_SEED])
  })
})

describe('where a planting is done', () => {
  test('a crop on Fertile Ground; a rice seedling at its Farming Field', () => {
    const state = {
      ...emptyState(),
      targets: [
        { itemId: B_FILAMENT, quantity: 10 },
        { itemId: RICE_SEEDLING, quantity: 1 },
      ],
    }
    const panel = present(graph, state, plan(graph, state))
    const whereOf = (itemId: number) =>
      panel.rounds.flatMap((r) => r.steps).find((s) => s.itemId === itemId)!.where
    expect(whereOf(B_FILAMENT)).toMatchObject({ place: 'plante em Fertile Ground', level: null })
    expect(whereOf(RICE_SEEDLING)).toMatchObject({ place: 'Farming Field T1', level: 1 })
  })
})
