import { HIDDEN_VERBS } from '@/models/recipe'
import type { RecipeGraph } from '@/services/calculator/recipe_graph'
import type { GraphRecipe, Producer } from '@/services/calculator/recipe_graph'
import { recipePenalty } from '@/services/calculator/recipe_preferences'
import { farmShape, type FarmShape } from '@/services/calculator/seed_farm'
import { PLANT_VERB } from '@/services/calculator/steps_view'

/**
 * What the user asked: items to make, recipe choices and what they already have.
 * The same state drives the quick calculator (query string) and saved plans.
 */
export interface CalculatorState {
  targets: { itemId: number; quantity: number }[]
  /** Buildings to build: construction recipes (a Loom, a Kiln...) */
  buildings?: { recipeId: number; quantity: number }[]
  /** itemId -> recipe to use, or 'raw' to stop expanding there */
  choices: Record<number, number | 'raw'>
  /** itemId -> quantity already owned, as typed (0 means "ignore the inventory") */
  owned: Record<number, number>
}

export type NodeReason =
  | 'raw'
  | 'gathered'
  | 'no_recipe'
  | 'owned'
  | 'cycle'
  | 'depth'
  /**
   * A seed multiplied on the farm (PlanOptions.farmSeeds, PlanResult.farms):
   * one an ingredient takes, or one a crop's planting takes that they don't have
   */
  | 'farmed'

/** How the account looking wants the plan made */
export interface PlanOptions {
  /**
   * The seeds a plan takes and they don't have are multiplied on the farm,
   * the way that takes the fewest berries, instead of made by the Upgrade
   * down to T1 (users.ingredient_seeds, decided 2026-12-03): the seeds an
   * ingredient takes (10 for a Chemical Catalyst, 5 for an Upgrade) and the
   * ones a crop's planting takes (100 Sturdy Wispweave Filament: 4 plantings
   * of 5 Infused Wispweave Seeds, whose seeds come back)
   */
  farmSeeds?: boolean
  /**
   * The longest the farms may wait, in minutes, the tiers below included
   * (users.farm_wait_hours; none: no limit): over it, a farm starts with more
   * seeds by the Upgrade, where that costs the fewest berries
   */
  farmWaitMinutes?: number
}

/**
 * Seeds multiplied on the farm, for the whole plan (decided 2026-12-03): the
 * first planting, then plant and replant until there are enough. Each seed
 * by the Upgrade costs 2 fertilizer and 5 seeds of the tier below, against
 * ~2 berries a seed on the farm, so the fewest berries start from one
 * planting (5 seeds): the ones they have, else the Upgrade, else (T1) wild
 * seeds. The waits don't count (the crops grow while they do other things),
 * unless the account set a limit (PlanOptions.farmWaitMinutes).
 */
export interface PlanFarm {
  seedId: number
  /** Seeds the plan takes (planted for the crop or taken by an ingredient), and how many of them they have */
  needed: number
  owned: number
  /** Plantings the crop itself takes, in the Steps: also plantings of this farm */
  crops: number
  /** The first planting: seeds made by the Upgrade, or a planting of wild seeds (T1); none when they have 5 */
  start:
    | { kind: 'upgrade'; recipeId: number; quantity: number }
    | { kind: 'wild'; itemId: number; quantity: number }
    | null
  /** Plantings, the wild one included, over `cycles` waits of `growMinutes` */
  plantings: number
  cycles: number
  growMinutes: number
  /** The account's wait limit made it start with more seeds (fewer cycles) */
  limited: boolean
  fertilizerId: number | null
  /** The Upgrade step, the wild seeds and the fertilizer of every planting */
  children: PlanNode[]
}

export interface PlanNode {
  itemId: number
  needed: number
  fromOwned: number
  missing: number
  /** Recipe used to make the missing quantity; null when the node is a leaf */
  recipeId: number | null
  /** Recipes that can make this item, the default one first */
  alternatives: number[]
  /** The stored choice for this item, if any */
  choice: number | 'raw' | null
  crafts: number
  /** Quantities below this node are expected values (random outputs) */
  approximate: boolean
  reason: NodeReason | null
  children: PlanNode[]
}

/** A raw material of the plan, owned or not ("Coletar") */
export interface PlanMaterial {
  itemId: number
  needed: number
  /** Covered by what they have */
  owned: number
  missing: number
  approximate: boolean
}

/**
 * One item to make, summed over every place the tree needs it ("Etapas").
 * `done`: they already have all of it (quantity is then what the plan takes,
 * no crafts): it still shows, in the round of the step that uses it.
 */
export interface PlanStep {
  itemId: number
  recipeId: number
  /** How many to make (done: how many the plan takes from what they have) */
  quantity: number
  /** How many the plan takes of it */
  needed: number
  crafts: number
  /** Crafts whose inputs they already have */
  readyCrafts: number
  approximate: boolean
  done: boolean
  /** 1 when only raw materials and owned items go in; else after the steps it needs */
  round: number
  /** Inputs still missing: made in an earlier step (crafted) or gathered */
  waitingOn: { itemId: number; missing: number; crafted: boolean }[]
}

/** A building to build: the last round of the steps */
export interface PlanBuild {
  /** The construction recipe */
  recipeId: number
  quantity: number
  /** Everything it takes is in hand */
  ready: boolean
  waitingOn: { itemId: number; missing: number; crafted: boolean }[]
  /** What it takes, expanded like any target */
  children: PlanNode[]
}

export interface PlanResult {
  trees: PlanNode[]
  builds: PlanBuild[]
  rawMaterials: { itemId: number; quantity: number; approximate: boolean }[]
  /** Every raw material, the incomplete ones first */
  materials: PlanMaterial[]
  /** The crafts in the order they can be done */
  steps: PlanStep[]
  /** Seeds multiplied on the farm, higher tiers first */
  farms: PlanFarm[]
  effortBySkill: { skill: string; actions: number }[]
  warnings: string[]
}

interface StepTotal extends Omit<PlanStep, 'round' | 'waitingOn'> {
  /** Steps that make its inputs */
  needs: Set<number>
  /** Done steps: the items whose steps use it */
  usedBy: Set<number>
  waiting: Map<number, { missing: number; crafted: boolean }>
}

const MAX_DEPTH = 30
const NOT_BY_DEFAULT = new Set([...HIDDEN_VERBS, 'Identify'])
const EPSILON = 1e-9

/**
 * Recipes that can make an item, minus the ones that consume the item itself
 * (recrafts, reforges): those can never lower what you need.
 */
export function producersOf(graph: RecipeGraph, itemId: number): Producer[] {
  return (graph.producers.get(itemId) ?? []).filter((producer) => {
    const recipe = graph.recipes.get(producer.recipeId)
    return recipe && !recipe.inputs.some((input) => input.itemId === itemId)
  })
}

/**
 * The recipe used when the user made no choice: no scrap/recraft/unpack and
 * friends, then visible before hidden, none that takes an animal no hunt
 * leaves (see RecipeGraph.isLostAnimal), the way players normally make it
 * (recipe_preferences), fixed output before random, lowest skill level, a
 * Well, lowest id.
 */
export function defaultProducer(
  graph: RecipeGraph,
  itemId: number,
  /** Recipes to leave out: the first seeds of a farm come from somewhere else than its harvest */
  skip?: (recipe: GraphRecipe) => boolean
): Producer | undefined {
  const takesLostAnimal = (recipe: GraphRecipe) =>
    recipe.inputs.some((input) => graph.isLostAnimal(input.itemId))
  return producersOf(graph, itemId)
    .filter((p) => {
      const recipe = graph.recipes.get(p.recipeId)!
      return !NOT_BY_DEFAULT.has(recipe.verb) && !skip?.(recipe)
    })
    .sort((a, b) => {
      const ra = graph.recipes.get(a.recipeId)!
      const rb = graph.recipes.get(b.recipeId)!
      return (
        Number(ra.hidden) - Number(rb.hidden) ||
        Number(takesLostAnimal(ra)) - Number(takesLostAnimal(rb)) ||
        recipePenalty(graph, itemId, ra) - recipePenalty(graph, itemId, rb) ||
        Number(b.deterministic) - Number(a.deterministic) ||
        (ra.skillLevel ?? 0) - (rb.skillLevel ?? 0) ||
        // Water from a Well (an Empty Bucket) beats boiling Winter Snow, found only in the cold (decided 2026-11-27)
        Number(rb.stationName === 'Well') - Number(ra.stationName === 'Well') ||
        ra.id - rb.id
      )
    })[0]
}

/**
 * The previous tier that the recipe for an item takes, when it takes one: an
 * Elenvar Hammer (T4) takes an Emarium Hammer (T3), and so do clothing,
 * armor and weapons. Players usually have it already, equipped. `perUnit`:
 * how many of it one item takes. Null when the item is not made, or its
 * recipe takes no previous tier.
 */
export function previousTierInput(
  graph: RecipeGraph,
  state: CalculatorState,
  itemId: number
): { itemId: number; perUnit: number } | null {
  const item = graph.items.get(itemId)
  const choice = state.choices[itemId]
  if (!item?.tag || choice === 'raw') return null
  const producer =
    producersOf(graph, itemId).find((p) => p.recipeId === choice) ?? defaultProducer(graph, itemId)
  const recipe = producer && graph.recipes.get(producer.recipeId)
  const input = recipe?.inputs.find((input) => {
    const other = graph.items.get(input.itemId)
    return other?.tag === item.tag && other.tier === item.tier - 1
  })
  return input && producer
    ? { itemId: input.itemId, perUnit: input.quantity / producer.yield }
    : null
}

export function plan(
  graph: RecipeGraph,
  state: CalculatorState,
  options: PlanOptions = {}
): PlanResult {
  const warnings: string[] = []
  const pool = new Map<number, number>(
    Object.entries(state.owned).map(([itemId, quantity]) => [Number(itemId), quantity])
  )
  /** itemId -> made by a whole craft over what its place needed, not taken yet */
  const spare = new Map<number, number>()
  const raw = new Map<number, { quantity: number; approximate: boolean }>()
  const materials = new Map<number, PlanMaterial>()
  /** itemId -> its steps: one done step, or one per recipe that makes it */
  const steps = new Map<number, StepTotal[]>()
  const effort = new Map<string, number>()
  /** Seeds multiplied on the farm: their farms come after the trees, with the plan's total */
  const farmed = new Set<number>()
  /** seedId -> plantings a crop of the plan takes, done on its farm */
  const cropPlantings = new Map<number, number>()
  const nameOf = (itemId: number) => graph.items.get(itemId)?.name ?? `#${itemId}`

  const materialOf = (itemId: number) => {
    const total = materials.get(itemId) ?? {
      itemId,
      needed: 0,
      owned: 0,
      missing: 0,
      approximate: false,
    }
    materials.set(itemId, total)
    return total
  }

  const addMaterial = (node: PlanNode) => {
    const total = materialOf(node.itemId)
    total.needed += node.needed
    total.owned += node.fromOwned
    total.missing += node.missing
    total.approximate ||= node.approximate
  }

  const newStep = (itemId: number, recipeId: number, done: boolean): StepTotal => ({
    itemId,
    recipeId,
    quantity: 0,
    needed: 0,
    crafts: 0,
    readyCrafts: 0,
    approximate: false,
    done,
    needs: new Set<number>(),
    usedBy: new Set<number>(),
    waiting: new Map(),
  })

  /** An item they already have all of: a done step, unless it is also made somewhere */
  const addOwned = (node: PlanNode, parentId: number | null) => {
    const list = steps.get(node.itemId) ?? []
    if (list.some((s) => !s.done)) return
    const producer = chosenProducer(node.itemId)
    if (!producer) return
    const step = list[0] ?? newStep(node.itemId, producer.recipeId, true)
    step.quantity += node.needed
    step.needed += node.needed
    step.approximate ||= node.approximate
    if (parentId !== null) step.usedBy.add(parentId)
    steps.set(node.itemId, [step])
  }

  const addStep = (node: PlanNode) => {
    const list = steps.get(node.itemId) ?? []
    // One step per recipe: a plant can grow from its seeds here and from wild seeds there
    // (covered by what another craft made over its need, it joins that one)
    let step = list.find((s) => !s.done && (s.recipeId === node.recipeId || node.crafts === 0))
    if (!step) {
      step = newStep(node.itemId, node.recipeId!, false)
      // Made here: it replaces a done step of the same item (what they have is used
      // elsewhere), and what the stock covered there still counts in what the plan takes
      const done = list.find((s) => s.done)
      if (done) step.needed += done.needed
      steps.set(node.itemId, [...list.filter((s) => !s.done), step])
    }
    step.quantity += node.missing
    step.needed += node.needed
    step.crafts += node.crafts
    step.approximate ||= node.approximate
    // The share of the inputs they have limits the crafts: 4 of 10 trunks, 4 of 10 splits
    const covered = Math.min(
      1,
      ...node.children.map((child) => (child.needed > 0 ? child.fromOwned / child.needed : 1))
    )
    const ready = node.crafts * covered
    // Whole crafts for a fixed output; random outputs count in expected values
    step.readyCrafts += Number.isInteger(node.crafts) ? Math.floor(ready + EPSILON) : ready
    for (const child of node.children) {
      // A farmed seed comes after its farm's first Upgrade, a step of its own
      const crafted = child.recipeId !== null || child.reason === 'farmed'
      if (crafted) step.needs.add(child.itemId)
      if (child.missing <= EPSILON) continue
      const waiting = step.waiting.get(child.itemId) ?? { missing: 0, crafted }
      waiting.missing += child.missing
      waiting.crafted ||= crafted
      step.waiting.set(child.itemId, waiting)
    }
  }

  // The same item twice in the list is one target
  const targets = new Map<number, number>()
  for (const target of state.targets) {
    targets.set(target.itemId, (targets.get(target.itemId) ?? 0) + target.quantity)
  }

  /**
   * How an item is obtained: the recipe chosen for it; without a choice,
   * gathered when the world gives it as it is (sand, braxite, logs: no need
   * to make it), else the default recipe. A choice that no longer makes the
   * item counts as none, with a warning.
   */
  const pickProducer = (
    itemId: number,
    warn = true
  ): { producer?: Producer; raw: boolean; gathered?: boolean } => {
    const choice = state.choices[itemId]
    if (choice === 'raw') return { raw: true }
    if (choice !== undefined) {
      const chosen = producersOf(graph, itemId).find((p) => p.recipeId === choice)
      if (chosen) return { producer: chosen, raw: false }
      if (warn) {
        warnings.push(
          `A receita escolhida para ${nameOf(itemId)} não existe mais ou não produz esse item; usando a padrão.`
        )
      }
    }
    if (graph.gatheredDirectly.has(itemId)) return { raw: true, gathered: true }
    return { producer: defaultProducer(graph, itemId), raw: false }
  }

  /** The recipe that makes an item, or none: a raw material (gathered, bought, chosen as raw) */
  const chosenProducer = (itemId: number) => {
    const picked = pickProducer(itemId, false)
    return picked.raw ? undefined : picked.producer
  }

  const expand = (
    itemId: number,
    needed: number,
    path: Set<number>,
    approximate: boolean,
    parentId: number | null,
    replanted = false
  ): PlanNode => {
    const available = pool.get(itemId) ?? 0
    const fromOwned = Math.min(available, needed)
    if (fromOwned > 0) pool.set(itemId, available - fromOwned)
    const missing = needed - fromOwned

    const alternatives = producersOf(graph, itemId).map((p) => p.recipeId)
    const node: PlanNode = {
      itemId,
      needed,
      fromOwned,
      missing,
      recipeId: null,
      alternatives,
      choice: state.choices[itemId] ?? null,
      crafts: 0,
      approximate,
      reason: null,
      children: [],
    }

    const leaf = (reason: NodeReason) => {
      node.reason = reason
      addMaterial(node)
      if (missing > EPSILON) {
        const total = raw.get(itemId) ?? { quantity: 0, approximate: false }
        total.quantity += missing
        total.approximate ||= approximate
        raw.set(itemId, total)
      }
      return node
    }

    // A seed the harvest gives back: they have them, or the farm grows them from
    // the first planting (unless a recipe was chosen for it). Without the farm, made
    // like any item: by the Upgrade, in T1 by a planting of wild seeds
    if (replanted && state.choices[itemId] === undefined) {
      if (missing <= EPSILON) {
        node.reason = 'owned'
        return node
      }
      const seed = graph.farmSeed(itemId)
      if (options.farmSeeds && seed) {
        cropPlantings.set(itemId, (cropPlantings.get(itemId) ?? 0) + needed / seed.seeds)
        farmed.add(itemId)
        return leaf('farmed')
      }
    }
    // A seed an ingredient takes: multiplied on the farm, one farm for the whole plan
    // (unless a recipe was chosen for it). Seeds that are the target are made
    if (
      options.farmSeeds &&
      parentId !== null &&
      state.choices[itemId] === undefined &&
      graph.farmSeed(itemId)
    ) {
      if (missing <= EPSILON) return leaf('owned')
      farmed.add(itemId)
      return leaf('farmed')
    }
    if (missing <= EPSILON) {
      node.reason = 'owned'
      // What they have still shows, complete: a raw material in "Coletar",
      // something made in the round of the step that uses it
      if (chosenProducer(itemId)) addOwned(node, parentId)
      else addMaterial(node)
      return node
    }
    if (path.has(itemId)) {
      warnings.push(`${nameOf(itemId)} depende de si mesmo; tratado como matéria-prima.`)
      return leaf('cycle')
    }
    if (path.size >= MAX_DEPTH) return leaf('depth')

    const picked = pickProducer(itemId)
    if (picked.raw) return leaf(picked.gathered ? 'gathered' : 'raw')
    if (!picked.producer) return leaf('no_recipe')

    // Default recipe first, so the dropdown reads "padrão" on top
    const fallback = defaultProducer(graph, itemId)
    if (fallback) {
      node.alternatives = [
        fallback.recipeId,
        ...alternatives.filter((id) => id !== fallback.recipeId),
      ]
    }

    const { producer } = picked
    const recipe = graph.recipes.get(producer.recipeId)!
    const childApproximate = approximate || !producer.deterministic
    node.recipeId = recipe.id
    node.approximate = childApproximate
    if (producer.deterministic || recipe.verb === PLANT_VERB) {
      // Whole crafts, and whole plantings (5 seeds each): what an earlier one
      // made over its need covers this one first (2 Leather Straps per craft,
      // 1 here and 1 elsewhere: 1 craft)
      const before = spare.get(itemId) ?? 0
      node.crafts = Math.max(0, Math.ceil((missing - before) / producer.yield - EPSILON))
      spare.set(itemId, before + node.crafts * producer.yield - missing)
    } else {
      node.crafts = missing / producer.yield
    }

    const skill = recipe.skillName ?? '—'
    effort.set(skill, (effort.get(skill) ?? 0) + recipe.actionsRequired * node.crafts)

    const childPath = new Set(path).add(itemId)
    const seed = graph.replantedSeed(recipe.id)?.itemId
    // Replanted unless the seed is made above (then it loops: a chosen recipe shows the cycle)
    node.children =
      node.crafts > 0
        ? recipe.inputs.map((input) =>
            expand(
              input.itemId,
              input.quantity * node.crafts,
              childPath,
              childApproximate,
              itemId,
              input.itemId === seed && !path.has(input.itemId)
            )
          )
        : []
    addStep(node)
    return node
  }

  const trees: PlanNode[] = []
  for (const [itemId, quantity] of targets) {
    const item = graph.items.get(itemId)
    if (!item) {
      warnings.push(`O item #${itemId} não existe nos dados do jogo.`)
      continue
    }
    if (item.removed) warnings.push(`${item.name} saiu do jogo; o cálculo usa os dados antigos.`)
    trees.push(expand(itemId, quantity, new Set(), false, null))
  }

  // Buildings: what each takes is expanded like a target; building them is the last step
  const buildTotals = new Map<number, number>()
  for (const b of state.buildings ?? []) {
    buildTotals.set(b.recipeId, (buildTotals.get(b.recipeId) ?? 0) + b.quantity)
  }
  const builds: PlanBuild[] = []
  for (const [recipeId, quantity] of buildTotals) {
    const recipe = graph.constructions.get(recipeId)
    if (!recipe) {
      warnings.push(`A construção #${recipeId} não existe nos dados do jogo.`)
      continue
    }
    const skill = recipe.skillName ?? '—'
    effort.set(skill, (effort.get(skill) ?? 0) + recipe.actionsRequired * quantity)
    const children = recipe.inputs.map((input) =>
      expand(input.itemId, input.quantity * quantity, new Set(), false, null)
    )
    const waiting = new Map<number, { missing: number; crafted: boolean }>()
    for (const child of children) {
      if (child.missing <= EPSILON) continue
      const entry = waiting.get(child.itemId) ?? { missing: 0, crafted: false }
      entry.missing += child.missing
      entry.crafted ||= child.recipeId !== null
      waiting.set(child.itemId, entry)
    }
    builds.push({
      recipeId,
      quantity,
      ready: waiting.size === 0,
      waitingOn: [...waiting]
        .map(([itemId, entry]) => ({ itemId, ...entry }))
        .sort((a, b) => Number(b.crafted) - Number(a.crafted) || b.missing - a.missing),
      children,
    })
  }

  /** A step for part of an item, by a recipe: the first seeds of a farm, by the Upgrade */
  const madeBy = (itemId: number, quantity: number, producer: Producer, path: Set<number>) => {
    const recipe = graph.recipes.get(producer.recipeId)!
    const crafts = Math.ceil(quantity / producer.yield - EPSILON)
    const node: PlanNode = {
      itemId,
      needed: quantity,
      fromOwned: 0,
      missing: quantity,
      recipeId: recipe.id,
      alternatives: [],
      choice: null,
      crafts,
      approximate: true,
      reason: null,
      children: [],
    }
    const skill = recipe.skillName ?? '—'
    effort.set(skill, (effort.get(skill) ?? 0) + recipe.actionsRequired * crafts)
    const childPath = new Set(path).add(itemId)
    node.children = recipe.inputs.map((input) =>
      expand(input.itemId, input.quantity * crafts, childPath, true, itemId)
    )
    addStep(node)
    return node
  }

  const tierOf = (itemId: number) => graph.items.get(itemId)?.tier ?? 0
  const tagOf = (itemId: number) => graph.items.get(itemId)?.tag ?? null
  /** What a farm plants with and how it starts: the Upgrade, else (T1) wild seeds */
  const farmInfo = (seedId: number) => {
    const seed = graph.farmSeed(seedId)!
    const planting = graph.recipes.get(seed.recipeId)!
    const upgrade = defaultProducer(graph, seedId, (r) => r.verb === PLANT_VERB)
    const wild = upgrade ? undefined : defaultProducer(graph, seedId)
    const wildId = wild
      ? graph.recipes
          .get(wild.recipeId)!
          .inputs.find((i) => !['Fertilizer', 'Water'].includes(tagOf(i.itemId) ?? ''))?.itemId
      : undefined
    return {
      seed,
      fertilizerId: planting.inputs.find((i) => tagOf(i.itemId) === 'Fertilizer')?.itemId ?? null,
      upgrade,
      wildId,
    }
  }
  /** What a farm grows: the seeds to end with, what they have and the crop's plantings */
  const farmDemand = (seedId: number) => {
    const material = materials.get(seedId)!
    const crops = cropPlantings.get(seedId) ?? 0
    return {
      needed: material.needed - crops * graph.farmSeed(seedId)!.seeds,
      owned: material.owned,
      crops,
    }
  }
  const farmedSeed = (itemId: number) =>
    graph.farmSeed(itemId) !== null && state.choices[itemId] === undefined

  /**
   * Every farm of the plan with these caps on their cycles, without touching
   * the plan: higher tiers first, since their Upgrade takes seeds below. The
   * cost is the fertilizer (2 berries each, at every tier); `excess`, how far
   * past the wait limit the farms go, the farms below included.
   */
  const simulateFarms = (caps: Map<number, number>, limit: number) => {
    const demand = new Map<number, { needed: number; owned: number; crops: number }>()
    const taken = new Map<number, number>()
    for (const id of farmed) {
      demand.set(id, farmDemand(id))
    }
    const shapes = new Map<number, FarmShape>()
    let cost = 0
    for (;;) {
      const next = [...demand.keys()]
        .filter((id) => !shapes.has(id))
        .sort((a, b) => tierOf(b) - tierOf(a))[0]
      if (next === undefined) break
      const { needed, owned, crops } = demand.get(next)!
      const info = farmInfo(next)
      const shape = farmShape({
        needed,
        owned,
        crops,
        multiplier: info.seed.multiplier,
        canUpgrade: info.upgrade !== undefined,
        maxCycles: caps.get(next),
        perPlanting: info.seed.seeds,
      })
      shapes.set(next, shape)
      cost += Math.max(0, shape.plantings - crops) * info.seed.fertilizer
      if (!shape.upgrade || !info.upgrade) continue
      const crafts = Math.ceil(shape.upgrade / info.upgrade.yield - EPSILON)
      for (const input of graph.recipes.get(info.upgrade.recipeId)!.inputs) {
        const quantity = input.quantity * crafts
        if (tagOf(input.itemId) === 'Fertilizer') cost += quantity
        if (!farmedSeed(input.itemId)) continue
        const entry = demand.get(input.itemId) ?? { needed: 0, owned: 0, crops: 0 }
        const stock = (pool.get(input.itemId) ?? 0) - (taken.get(input.itemId) ?? 0)
        const fromStock = Math.max(0, Math.min(stock, quantity))
        taken.set(input.itemId, (taken.get(input.itemId) ?? 0) + fromStock)
        demand.set(input.itemId, {
          needed: entry.needed + quantity,
          owned: entry.owned + fromStock,
          crops: entry.crops,
        })
      }
    }
    const waits = new Map<number, number>()
    const waitOf = (id: number): number => {
      const known = waits.get(id)
      if (known !== undefined) return known
      const shape = shapes.get(id)!
      const upgrade = shape.upgrade ? farmInfo(id).upgrade : undefined
      const below = upgrade
        ? graph.recipes
            .get(upgrade.recipeId)!
            .inputs.filter((i) => shapes.has(i.itemId) && i.itemId !== id)
            .map((i) => waitOf(i.itemId))
        : []
      const wait = shape.cycles * farmInfo(id).seed.growMinutes + Math.max(0, ...below)
      waits.set(id, wait)
      return wait
    }
    const excess = [...shapes.keys()].reduce((sum, id) => sum + Math.max(0, waitOf(id) - limit), 0)
    return { shapes, cost, excess }
  }

  /**
   * The account's wait limit: one cycle less at a time, where it adds the
   * fewest berries for the wait it saves, until the farms fit (or can't)
   */
  let caps = new Map<number, number>()
  const limit = options.farmWaitMinutes
  if (limit !== undefined && farmed.size) {
    let current = simulateFarms(caps, limit)
    while (current.excess > EPSILON) {
      let best: { score: number; caps: Map<number, number>; sim: typeof current } | null = null
      for (const [id, shape] of current.shapes) {
        if (!shape.cycles) continue
        const trial = new Map(caps).set(id, shape.cycles - 1)
        const sim = simulateFarms(trial, limit)
        if (sim.shapes.get(id)!.cycles >= shape.cycles || sim.excess >= current.excess - EPSILON) {
          continue
        }
        const score = (sim.cost - current.cost) / (current.excess - sim.excess)
        if (!best || score < best.score) best = { score, caps: trial, sim }
      }
      if (!best) break
      caps = best.caps
      current = best.sim
    }
  }

  const growFarm = (seedId: number): PlanFarm | null => {
    const material = materials.get(seedId)!
    if (material.missing <= EPSILON) return null
    const info = farmInfo(seedId)
    const demand = farmDemand(seedId)
    const shapeWith = (maxCycles?: number) =>
      farmShape({
        ...demand,
        multiplier: info.seed.multiplier,
        canUpgrade: info.upgrade !== undefined,
        maxCycles,
        perPlanting: info.seed.seeds,
      })
    const shape = shapeWith(caps.get(seedId))
    const path = new Set([seedId])
    const children: PlanNode[] = []
    let start: PlanFarm['start'] = null
    if (shape.upgrade && info.upgrade) {
      children.push(madeBy(seedId, shape.upgrade, info.upgrade, path))
      start = { kind: 'upgrade', recipeId: info.upgrade.recipeId, quantity: shape.upgrade }
    } else if (shape.wild && info.wildId !== undefined) {
      const quantity = shape.wild * info.seed.seeds
      children.push(expand(info.wildId, quantity, path, true, seedId))
      start = { kind: 'wild', itemId: info.wildId, quantity }
    }
    // The crop's own plantings take their fertilizer in their step
    const extra = shape.plantings - demand.crops
    if (info.fertilizerId !== null && extra > 0) {
      children.push(expand(info.fertilizerId, extra * info.seed.fertilizer, path, true, seedId))
    }
    return {
      seedId,
      needed: material.needed,
      owned: material.owned,
      crops: demand.crops,
      start,
      plantings: shape.plantings,
      cycles: shape.cycles,
      growMinutes: info.seed.growMinutes,
      limited: caps.has(seedId) && shape.cycles < shapeWith().cycles,
      fertilizerId: info.fertilizerId,
      children,
    }
  }

  // Higher tiers first: their Upgrade takes the seeds below, which then farm with that too
  const farms: PlanFarm[] = []
  const grown = new Set<number>()
  for (;;) {
    const next = [...farmed].filter((id) => !grown.has(id)).sort((a, b) => tierOf(b) - tierOf(a))[0]
    if (next === undefined) break
    grown.add(next)
    const farm = growFarm(next)
    if (farm) farms.push(farm)
  }

  return {
    trees,
    builds,
    farms,
    rawMaterials: [...raw.entries()]
      .map(([itemId, total]) => ({ itemId, ...total }))
      .sort((a, b) => b.quantity - a.quantity || nameOf(a.itemId).localeCompare(nameOf(b.itemId))),
    materials: [...materials.values()].sort(
      (a, b) =>
        Number(a.missing <= EPSILON) - Number(b.missing <= EPSILON) ||
        b.missing - a.missing ||
        nameOf(a.itemId).localeCompare(nameOf(b.itemId))
    ),
    steps: orderSteps(graph, steps, nameOf),
    effortBySkill: [...effort.entries()]
      .map(([skill, actions]) => ({ skill, actions }))
      .sort((a, b) => b.actions - a.actions),
    warnings: [...new Set(warnings)],
  }
}

/**
 * The steps in an order that works: round 1 takes only raw materials and
 * owned items; each later round, the steps that need an earlier one. A done
 * step (they have it all) goes one round before the first step that uses it.
 * Inside a round, what is left to do first, then by station, so one visit to
 * a station does all of its crafts.
 */
function orderSteps(
  graph: RecipeGraph,
  steps: Map<number, StepTotal[]>,
  nameOf: (itemId: number) => string
): PlanStep[] {
  const rounds = new Map<StepTotal, number>()
  const visiting = new Set<number>()
  // An item is there after the last of its steps. Two trees can need each
  // other's items (a cycle cut in each): the loop counts as 0
  const roundOfItem = (itemId: number): number => {
    if (visiting.has(itemId)) return 0
    visiting.add(itemId)
    const round = Math.max(...steps.get(itemId)!.map(roundOf))
    visiting.delete(itemId)
    return round
  }
  const roundOf = (step: StepTotal): number => {
    const known = rounds.get(step)
    if (known !== undefined) return known
    let round = 1
    for (const need of step.needs) {
      if (steps.has(need)) round = Math.max(round, roundOfItem(need) + 1)
    }
    rounds.set(step, round)
    return round
  }

  const all = [...steps.values()].flat()
  const toDo = all.filter((step) => !step.done)
  const lastRound = Math.max(1, ...toDo.map(roundOf))
  const doneRound = (step: StepTotal) => {
    const users = [...step.usedBy]
      .flatMap((id) => steps.get(id) ?? [])
      .filter((user) => !user.done)
      .map(roundOf)
    // A target they already have all of: with the finished products, at the end
    return users.length ? Math.max(1, Math.min(...users) - 1) : lastRound
  }

  const station = (step: StepTotal) => {
    const recipe = graph.recipes.get(step.recipeId)
    return `${recipe?.stationName ?? ''} ${String(recipe?.stationTier ?? 0).padStart(2, '0')}`
  }

  return all
    .map((step) => ({ step, round: step.done ? doneRound(step) : roundOf(step) }))
    .sort(
      (a, b) =>
        a.round - b.round ||
        Number(a.step.done) - Number(b.step.done) ||
        station(a.step).localeCompare(station(b.step)) ||
        nameOf(a.step.itemId).localeCompare(nameOf(b.step.itemId))
    )
    .map(({ step, round }) => ({
      itemId: step.itemId,
      recipeId: step.recipeId,
      quantity: step.quantity,
      needed: step.needed,
      crafts: step.crafts,
      readyCrafts: step.readyCrafts,
      approximate: step.approximate,
      done: step.done,
      round,
      waitingOn: [...step.waiting]
        .map(([itemId, entry]) => ({ itemId, ...entry }))
        .sort((a, b) => Number(b.crafted) - Number(a.crafted) || b.missing - a.missing),
    }))
}
