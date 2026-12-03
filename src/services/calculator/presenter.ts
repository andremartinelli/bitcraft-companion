import type { RecipeGraph } from '@/services/calculator/recipe_graph'
import type { GraphItem, GraphRecipe, Purchase } from '@/services/calculator/recipe_graph'
import type { InventoryOption, OwnedSource } from '@/services/calculator/inventory_owned'
import {
  defaultProducer,
  previousTierInput,
  producersOf,
  type CalculatorState,
  type NodeReason,
  type PlanFarm,
  type PlanNode,
  type PlanResult,
  type PlanStep,
} from '@/services/calculator/production_planner'
import { FERTILIZER_PER_PLANTING, SEEDS_PER_PLANTING } from '@/services/calculator/seed_farm'
import { PLANT_VERB, PLANTING_PLACE, whereOf } from '@/services/calculator/steps_view'
import { ANY_PROFESSION, type ItemHolder } from '@/services/inventory/professions'

const EPSILON = 1e-9
/** "Vai para": the largest routes of an item, then "+ N outros caminhos" (decided 2026-12-03) */
const MAX_ROUTES = 8
/** Best-first search guard: a plan of 60 targets has thousands of routes for a T1 item */
const MAX_ROUTE_POPS = 300
// The same format as the views' formatNumber, for labels built here
const numberFormat = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 })

/** Whole crafts: random outputs give fractions, and nobody does 0,01 of a craft */
const wholeCrafts = (crafts: number) => Math.ceil(crafts - EPSILON)

/** A recipe without a skill (rare in the game data) */
const NO_SKILL = 'Sem profissão'

/** A raw material no gathering gives: bought, dropped by a creature, a quest... */
const OTHER_SOURCES = 'Outras fontes: loja, drop ou criatura'

/** A skill as a heading: "ANY" in Portuguese */
const professionName = (skill: string | null | undefined, none: string) =>
  !skill ? none : skill === 'ANY' ? ANY_PROFESSION : skill

/** Named professions first, alphabetically; then "any"; then none or other sources */
const professionRank = (name: string) =>
  name === NO_SKILL || name === OTHER_SOURCES ? 2 : name === ANY_PROFESSION ? 1 : 0

/** Splits a list by profession, keeping each one's order */
function byProfession<T>(list: T[], nameOf: (entry: T) => string) {
  const groups = new Map<string, T[]>()
  for (const entry of list) {
    const name = nameOf(entry)
    groups.set(name, [...(groups.get(name) ?? []), entry])
  }
  return [...groups]
    .sort(([a], [b]) => professionRank(a) - professionRank(b) || a.localeCompare(b))
    .map(([name, entries]) => ({
      name,
      key: slug(name),
      /** A named profession; null for "any", none or other sources, which always show */
      skill: professionRank(name) === 0 ? name : null,
      entries,
    }))
}

/** "6 itens · 2 prontos · 3 completos": what a folded round or profession still says */
export const countLabel = (list: { ready: boolean; done: boolean }[]) => {
  const ready = list.filter((s) => s.ready).length
  const done = list.filter((s) => s.done).length
  return [
    `${list.length} ${list.length === 1 ? 'item' : 'itens'}`,
    ready ? `${ready} ${ready === 1 ? 'pronto' : 'prontos'}` : null,
    done ? `${done} ${done === 1 ? 'completo' : 'completos'}` : null,
  ]
    .filter(Boolean)
    .join(' · ')
}

/**
 * The crafts by round, in the steps' order; round 1 of the page is gathering, so the
 * crafts start at round 2 (`round + 1`). `roundOf` lets a view renumber them.
 */
export function groupRounds<
  S extends {
    round: number
    done: boolean
    ready: boolean
    recipe: { skillName: string | null } | null
  },
>(steps: S[], roundOf: (s: S) => number = (s) => s.round + 1) {
  const rounds: {
    round: number
    steps: S[]
    countLabel: string
    /** Everything in it is done: "Concluídos" collapses or hides it */
    complete: boolean
    /** The round's steps by the profession that makes them */
    professions: {
      name: string
      key: string
      skill: string | null
      entries: S[]
      countLabel: string
      complete: boolean
    }[]
  }[] = []
  for (const s of steps) {
    const round = roundOf(s)
    const last = rounds.at(-1)
    if (last?.round === round) last.steps.push(s)
    else rounds.push({ round, steps: [s], countLabel: '', complete: false, professions: [] })
  }
  for (const group of rounds) {
    group.countLabel = countLabel(group.steps)
    group.complete = group.steps.every((s) => s.done)
    group.professions = byProfession(group.steps, (s) =>
      professionName(s.recipe?.skillName, NO_SKILL)
    ).map((profession) => ({
      ...profession,
      countLabel: countLabel(profession.entries),
      complete: profession.entries.every((s) => s.done),
    }))
  }
  return rounds
}

/** "Outras fontes: loja, drop ou criatura" → "outras-fontes-loja-drop-ou-criatura", for storage keys */
const slug = (text: string) =>
  text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')

/** Where "já tenho" came from, per item, and the inventory option (see withInventory) */
export interface PresentOptions {
  sources?: Record<number, OwnedSource>
  inventoryTotals?: Map<number, number> | null
  /** Who has each item, when there is inventory */
  holders?: Map<number, ItemHolder[]> | null
  inventory?: InventoryOption
  /** BitJita's map for each raw material that has a place on it, by item id */
  mapUrls?: Record<number, string>
}

export interface PresentedNode {
  item: GraphItem
  needed: number
  fromOwned: number
  missing: number
  crafts: number
  approximate: boolean
  reason: NodeReason | null
  reasonLabel: string | null
  recipe: GraphRecipe | null
  /** Recipe dropdown: automatic, raw material, then each recipe */
  options: { value: string; label: string; selected: boolean }[]
  where: ReturnType<typeof whereOf> | null
  /** The value typed by hand, for the "já tenho" input */
  owned: number | null
  /** Where the quantity taken from "já tenho" came from */
  ownedSource: OwnedSource | null
  /** The total in the inventory, when there is one */
  inventoryQuantity: number | null
  children: PresentedNode[]
}

const REASONS: Record<NodeReason, string> = {
  owned: 'vocês já têm',
  raw: 'tratado como matéria-prima',
  gathered: 'coletado no mundo',
  no_recipe: 'sem receita: coleta, drop ou loja',
  cycle: 'ciclo: tratado como matéria-prima',
  depth: 'cadeia longa demais: parou aqui',
  replanted: 'volta na colheita',
  farmed: 'multiplicar na fazenda',
}

const unknownItem = (id: number): GraphItem => ({
  id,
  name: `#${id}`,
  tier: 0,
  rarity: null,
  iconAssetName: null,
  kind: 'item',
  tag: null,
  removed: true,
})

/** "Brico: 10 por 20 Hex Coin · exige Construction Nv 20 e missão" */
function offerLabel(offer: Purchase) {
  const price =
    offer.quantity === 1
      ? `${numberFormat.format(offer.price)} Hex Coin cada`
      : `${numberFormat.format(offer.quantity)} por ${numberFormat.format(offer.price)} Hex Coin`
  const asks = [
    offer.skillName && offer.minLevel ? `${offer.skillName} Nv ${offer.minLevel}` : null,
    offer.needsQuest ? 'missão' : null,
  ].filter(Boolean)
  return `${offer.traveler}: ${price}${asks.length ? ` · exige ${asks.join(' e ')}` : ''}`
}

function recipeLabel(recipe: GraphRecipe, fertileGround: boolean) {
  const station = fertileGround
    ? ` · ${PLANTING_PLACE}`
    : recipe.stationName
      ? ` · ${recipe.stationName} T${recipe.stationTier}`
      : ''
  return `${recipe.name}${station}`
}

/**
 * Turns the planner result into what the views print: items and recipes
 * resolved, labels in Portuguese.
 */
export function present(
  graph: RecipeGraph,
  state: CalculatorState,
  result: PlanResult,
  extras: PresentOptions = {}
) {
  const item = (id: number) => graph.items.get(id) ?? unknownItem(id)
  /** A crop's planting: a Grow that takes fertilizer (a rice seedling takes none: Farming Field) */
  const onFertileGround = (recipe: GraphRecipe) =>
    recipe.verb === PLANT_VERB &&
    recipe.inputs.some((i) => graph.items.get(i.itemId)?.tag === 'Fertilizer')
  const sources = extras.sources ?? {}
  const totals = extras.inventoryTotals ?? null
  const holders = extras.holders ?? null

  // A value typed by hand says nothing about where the items are
  const whoHas = (itemId: number) =>
    sources[itemId] === 'manual' ? [] : (holders?.get(itemId) ?? [])
  /** What they have of an item: the value typed by hand, else the inventory */
  const haveOf = (itemId: number) =>
    sources[itemId] === 'manual' ? (state.owned[itemId] ?? 0) : (totals?.get(itemId) ?? 0)

  /** A construction recipe by id; one that left the game still shows */
  const construction = (id: number): GraphRecipe =>
    graph.constructions.get(id) ?? {
      id,
      name: `Construção #${id}`,
      verb: 'Build',
      skillName: null,
      skillLevel: null,
      stationName: null,
      stationTier: null,
      toolName: null,
      toolTier: null,
      actionsRequired: 0,
      hidden: false,
      inputs: [],
    }

  // Building comes after every craft: the round after the last one ("Rodada 1" gathers)
  const buildRoundNumber = Math.max(1, ...result.steps.map((s) => s.round + 1)) + 1

  /** What all the crafts of a step give: 3 crafts of 2 make 6, even when 5 are missing */
  const makesOf = (s: PlanStep) => {
    const producer = graph.producers.get(s.itemId)?.find((p) => p.recipeId === s.recipeId)
    return producer?.deterministic ? s.crafts * producer.yield : s.quantity
  }

  /**
   * Where each item goes (decided 2026-11-29): every step, building and target
   * that takes it, and what it becomes there. A target is kept as it is (round null).
   */
  interface Use {
    /** The step, building or target: two inputs of one recipe add up */
    key: string
    need: number
    round: number | null
    approximate: boolean
    /** What all of that place makes: a step's output or a building; null for the target */
    into: { item: GraphItem; makes: number } | { building: string; makes: number } | null
  }
  const uses = new Map<number, Use[]>()
  const addUse = (itemId: number, use: Use) => {
    const list = uses.get(itemId) ?? []
    const same = list.find((u) => u.key === use.key)
    if (same) same.need += use.need
    else list.push(use)
    uses.set(itemId, list)
  }
  /** How much of each item the plan's steps make */
  const made = new Map<number, number>()
  result.steps.forEach((s, index) => {
    if (s.done) return
    const makes = makesOf(s)
    made.set(s.itemId, (made.get(s.itemId) ?? 0) + makes)
    for (const i of graph.recipes.get(s.recipeId)?.inputs ?? []) {
      addUse(i.itemId, {
        key: `step:${index}`,
        need: i.quantity * s.crafts,
        round: s.round + 1,
        approximate: s.approximate,
        into: { item: item(s.itemId), makes },
      })
    }
  })
  result.builds.forEach((b, index) => {
    const recipe = construction(b.recipeId)
    for (const i of recipe.inputs) {
      addUse(i.itemId, {
        key: `build:${index}`,
        need: i.quantity * b.quantity,
        round: buildRoundNumber,
        approximate: false,
        into: { building: recipe.name, makes: b.quantity },
      })
    }
  })
  // A farm's fertilizer and wild seeds become its seeds; the first Upgrade is a step
  for (const farm of result.farms) {
    for (const child of farm.children) {
      if (child.itemId === farm.seedId) continue
      addUse(child.itemId, {
        key: `farm:${farm.seedId}`,
        need: child.needed,
        round: null,
        approximate: true,
        into: { item: item(farm.seedId), makes: farm.needed },
      })
    }
  }
  for (const t of state.targets) {
    addUse(t.itemId, {
      key: 'target',
      need: t.quantity,
      round: null,
      approximate: false,
      into: null,
    })
  }
  const lateness = (use: Use) => use.round ?? Infinity
  const totalUse = (itemId: number) => (uses.get(itemId) ?? []).reduce((sum, u) => sum + u.need, 0)

  /**
   * "Vai para" in a card's tooltip (decided 2026-12-03): each route of the item
   * to the plan's target or a building, "15 Basic Berry → 20 Basic Fertilizer →
   * 20 Basic Embergrain Plant". Each place takes its share of what flows in, in
   * proportion to what it asks for; a share of the stock does too. The largest
   * MAX_ROUTES, then how many others. None for an item only kept as a target.
   */
  const routeCache = new Map<number, ReturnType<typeof findRoutes>>()
  const routesOf = (itemId: number) => {
    if (!routeCache.has(itemId)) routeCache.set(itemId, findRoutes(itemId))
    return routeCache.get(itemId)!
  }
  /** What feeds an item's uses: what the steps make, else (stock covers the rest) the uses */
  const supplyOf = (itemId: number) => Math.max(totalUse(itemId), made.get(itemId) ?? 0)
  type Stop = { item: GraphItem; amount: number } | { building: string; amount: number }
  interface Route {
    stops: Stop[]
    approximate: boolean
    done: boolean
  }
  /** Ends at the target, a building, or an item already on the route (a cycle cut) */
  const routeCounts = new Map<number, number>()
  const countRoutes = (itemId: number): number => {
    const known = routeCounts.get(itemId)
    if (known !== undefined) return known
    routeCounts.set(itemId, 1)
    const list = uses.get(itemId) ?? []
    const count = !list.length
      ? 1
      : list.reduce(
          (sum, u) => sum + (u.into && 'item' in u.into ? countRoutes(u.into.item.id) : 1),
          0
        )
    routeCounts.set(itemId, count)
    return count
  }
  function findRoutes(itemId: number) {
    const list = uses.get(itemId) ?? []
    if (!list.some((u) => u.into)) return null
    const supply = supplyOf(itemId)
    const frontier: Route[] = [
      { stops: [{ item: item(itemId), amount: supply }], approximate: false, done: false },
    ]
    const found: Route[] = []
    // Best first: a longer route never carries more of the item, so the first
    // ones to end are the largest
    for (
      let pops = 0;
      frontier.length && found.length < MAX_ROUTES && pops < MAX_ROUTE_POPS;
      pops++
    ) {
      let best = 0
      frontier.forEach((r, i) => {
        if (r.stops[0].amount > frontier[best].stops[0].amount) best = i
      })
      const [route] = frontier.splice(best, 1)
      const last = route.stops.at(-1)!
      const lastItem = !route.done && 'item' in last ? last.item : null
      const next = lastItem ? (uses.get(lastItem.id) ?? []) : []
      if (!lastItem || !next.length) {
        found.push(route)
        continue
      }
      const pool = supplyOf(lastItem.id)
      for (const use of next) {
        const share = use.need / pool
        const stops = route.stops.map((stop) => ({ ...stop, amount: stop.amount * share }))
        const approximate = route.approximate || use.approximate
        const into = use.into
        if (!into) {
          frontier.push({ stops, approximate, done: true })
          continue
        }
        const amount = (into.makes * last.amount) / pool
        const isItem = 'item' in into
        const loops =
          isItem && route.stops.some((stop) => 'item' in stop && stop.item.id === into.item.id)
        frontier.push({
          stops: [
            ...stops,
            isItem ? { item: into.item, amount } : { building: into.building, amount },
          ],
          approximate,
          done: !isItem || loops,
        })
      }
    }
    return {
      total: totalUse(itemId),
      approximate: list.some((u) => u.approximate),
      routes: found.map(({ stops, approximate }) => ({ stops, approximate })),
      /** "+ 3 outros caminhos" */
      more: Math.max(0, countRoutes(itemId) - found.length),
    }
  }

  const amountOf = (n: number, approximate: boolean) =>
    `${approximate ? '≈ ' : ''}${numberFormat.format(n)}`
  /**
   * "Faça só 10 Rough Plank" (decided 2026-11-30): a later round (or the
   * target) takes an input as it is, and what they have of it doesn't cover
   * both, so making more here takes it from there. Where each input goes is
   * in its card's "Vai para".
   */
  const tight = (recipe: GraphRecipe | undefined, times: number, round: number) =>
    (recipe?.inputs ?? []).some((i) => {
      const later = (uses.get(i.itemId) ?? [])
        .filter((u) => lateness(u) > round)
        .reduce((sum, u) => sum + u.need, 0)
      return later > 0 && haveOf(i.itemId) < i.quantity * times + later - EPSILON
    })

  /** "5 Simple Wispweave Seeds + 2 Infused Fertilizer" */
  const inputsLabelOf = (recipe: GraphRecipe) =>
    recipe.inputs
      .map((i) => `${numberFormat.format(i.quantity)} ${item(i.itemId).name}`)
      .join(' + ') || 'nada'

  /**
   * A replanted seed's tooltip (decided 2026-11-30): what each plant gives
   * back, and how to get the first ones: a recipe for the seed that is not
   * the harvest (Upgrade), else a planting without it (wild seeds, T1).
   */
  const seedLines = (seedId: number, plantId: number, perPlant: number) => {
    const takes = (other: number) => (r: GraphRecipe) => r.inputs.some((i) => i.itemId === other)
    const start =
      defaultProducer(graph, seedId, takes(plantId)) ??
      defaultProducer(graph, plantId, takes(seedId))
    const recipe = start && graph.recipes.get(start.recipeId)
    return [
      `Volta na colheita: cada ${item(plantId).name} dá ≈ ${numberFormat.format(perPlant)}`,
      ...(recipe ? [`Sem nenhuma: ${recipe.name} (${inputsLabelOf(recipe)})`] : []),
    ]
  }

  /** "5 min", "1 h", "9 h 20 min" */
  const duration = (minutes: number) => {
    const h = Math.floor(minutes / 60)
    const m = Math.round(minutes % 60)
    return [h ? `${h} h` : null, m ? `${m} min` : null].filter(Boolean).join(' ') || '0 min'
  }
  const farmOf = (seedId: number) => result.farms.find((f) => f.seedId === seedId)
  /** The wait of a farm and of the farms below whose seeds its first Upgrade takes */
  const chainWait = (farm: PlanFarm): number => {
    const own = farm.cycles * farm.growMinutes
    const upgrade = farm.start?.kind === 'upgrade' ? graph.recipes.get(farm.start.recipeId) : null
    const below = (upgrade?.inputs ?? []).flatMap((i) => {
      const lower = farmOf(i.itemId)
      return lower && lower !== farm ? [chainWait(lower)] : []
    })
    return own + Math.max(0, ...below)
  }

  /**
   * A seed multiplied on the farm (decided 2026-12-03): the first planting,
   * what a planting takes and gives, how many plantings and the wait. The
   * first Upgrade and the fertilizer are in the Steps.
   */
  const farmLines = (seedId: number) => {
    const farm = farmOf(seedId)
    const seed = graph.farmSeed(seedId)
    if (!farm || !seed) return null
    const n = (value: number) => numberFormat.format(value)
    const fertilizer = farm.fertilizerId === null ? 'fertilizante' : item(farm.fertilizerId).name
    const first =
      farm.start?.kind === 'upgrade'
        ? `1º plantio: ${n(farm.start.quantity)} pelo Upgrade (nas Etapas)${farm.owned > EPSILON ? ` + ${n(farm.owned)} que vocês têm` : ''}`
        : farm.start?.kind === 'wild'
          ? `1º plantio: ${n(farm.start.quantity)} ${item(farm.start.itemId).name}`
          : `1º plantio: as ${n(farm.owned)} que vocês têm`
    const own = farm.cycles * farm.growMinutes
    const chain = chainWait(farm)
    // The wait limit can leave no planting: all of them by the Upgrade
    if (!farm.plantings) {
      return [
        `Limite de espera da conta: ${farm.start ? n(farm.start.quantity) : 'todas'} pelo Upgrade (nas Etapas), sem plantio`,
        ...(chain > 0 ? [`Espera dos tiers de baixo: ≈ ${duration(chain)}`] : []),
      ]
    }
    return [
      'Multiplique na fazenda: plante e replante',
      first,
      `Cada plantio: ${SEEDS_PER_PLANTING} sementes + ${FERTILIZER_PER_PLANTING} ${fertilizer} + 1 Water Bucket (o balde volta) → ≈ ${n(SEEDS_PER_PLANTING * seed.multiplier)}; ${PLANTING_PLACE}`,
      `${n(farm.plantings)} ${farm.plantings === 1 ? 'plantio' : 'plantios'} em ${n(farm.cycles)} ${farm.cycles === 1 ? 'ciclo' : 'ciclos'} de ${duration(farm.growMinutes)} ≈ ${duration(own)} de espera${chain > own ? `; com os tiers de baixo, ≈ ${duration(chain)}` : ''}`,
      ...(farm.limited
        ? [
            'Limite de espera da conta: começa com mais sementes pelo Upgrade (menos ciclos, mais berries)',
          ]
        : []),
      ...(farm.fertilizerId !== null && farm.plantings
        ? [
            `O fertilizante (${n(farm.plantings * FERTILIZER_PER_PLANTING)} ${fertilizer}) está nas Etapas`,
          ]
        : []),
    ]
  }

  const materials = result.materials.map((material) => {
    const approx = material.approximate ? '≈ ' : ''
    const offer = graph.purchases.get(material.itemId)
    // Bought whole: 15 Aidunno take 2 purchases of 10
    const purchases =
      offer && material.missing > EPSILON
        ? Math.ceil(material.missing / offer.quantity - EPSILON)
        : 0
    const cost = offer ? purchases * offer.price : 0
    // Hex Coin is money, next to its total, even though a gathering gives some
    const otherSource = !graph.gatherers.has(material.itemId) || material.itemId === graph.hexCoinId
    const farmTip = farmLines(material.itemId)
    return {
      ...material,
      item: item(material.itemId),
      complete: material.missing <= EPSILON,
      /** All they have of it, even more than the plan takes: "900/600" */
      have: haveOf(material.itemId),
      /** Who has it and in which places, and where it goes: the card's tooltip */
      holders: whoHas(material.itemId),
      routes: routesOf(material.itemId),
      /** A seed multiplied on the farm: how, in its tooltip */
      seedLines: farmTip,
      /** No gathering gives it: bought, dropped, a quest... ("Outras fontes") */
      otherSource,
      /** Hex Coin to buy what is missing, at the cheapest traveler; 0 when it isn't sold */
      cost,
      /** "Rumbagh: 10 Hex Coin cada → 150 Hex Coin"; null when there is nothing to say */
      purchaseLabel: offer
        ? `${offerLabel(offer)}${cost ? ` → ${approx}${numberFormat.format(cost)} Hex Coin` : ''}`
        : farmTip
          ? 'multiplique na fazenda'
          : otherSource && material.itemId !== graph.hexCoinId
            ? 'não se compra com Hex Coin'
            : null,
    }
  })
  /** Gathered in the world, round 1; the rest goes in "Outras fontes", at the top */
  const gathered = materials.filter((m) => !m.otherSource)
  const otherRows = materials.filter((m) => m.otherSource)

  /**
   * What all the crafts of a step (or a building) take, and all they have of
   * it ("900/600 Rough Plank"): an item two steps take shows the same stock in both
   */
  const inputsOf = (recipe: GraphRecipe | undefined, times: number, outputId?: number) => {
    const seed = recipe && outputId !== undefined ? graph.replantedSeed(recipe.id, outputId) : null
    return (recipe?.inputs ?? []).map((i) => ({
      item: item(i.itemId),
      need: i.quantity * times,
      have: haveOf(i.itemId),
      holders: whoHas(i.itemId),
      routes: routesOf(i.itemId),
      /** A seed the harvest gives back: where it comes from, in its tooltip */
      seedLines: seed?.itemId === i.itemId ? seedLines(i.itemId, outputId!, seed.perPlant) : null,
    }))
  }

  /**
   * "Trocar receita": every recipe that makes the item, the default one first,
   * when there is more than one. What goes into one craft, how many come out,
   * and where. Nothing for a done step: there is nothing to make.
   */
  const recipesOf = (s: PlanStep) => {
    const producers = producersOf(graph, s.itemId)
    if (s.done || producers.length < 2) return []
    const fallback = defaultProducer(graph, s.itemId)?.recipeId
    return producers
      .sort((a, b) => Number(b.recipeId === fallback) - Number(a.recipeId === fallback))
      .flatMap((producer) => {
        const recipe = graph.recipes.get(producer.recipeId)
        if (!recipe) return []
        const approx = producer.deterministic ? '' : '≈ '
        const where = whereOf(recipe, onFertileGround(recipe))
        return [
          {
            id: recipe.id,
            name: recipe.name,
            /** "1 Basic Embergrain Plant" */
            inputsLabel: inputsLabelOf(recipe),
            /** "rende 3": per craft */
            yieldLabel: `rende ${approx}${numberFormat.format(producer.yield)}`,
            /** "Farming Station T1 · Nv 3 · 100 ações" */
            whereLabel: [
              where.place ?? 'sem estação',
              where.level ? `Nv ${where.level}` : null,
              `${numberFormat.format(recipe.actionsRequired)} ações`,
            ]
              .filter(Boolean)
              .join(' · '),
            isDefault: recipe.id === fallback,
            inUse: recipe.id === s.recipeId,
          },
        ]
      })
  }

  const step = (s: PlanStep) => {
    const recipe = graph.recipes.get(s.recipeId)
    const makes = makesOf(s)
    return {
      ...s,
      item: item(s.itemId),
      recipe: graph.recipes.get(s.recipeId) ?? null,
      /** Station (or tool) and level; a crop's planting, on Fertile Ground */
      where: recipe ? whereOf(recipe, onFertileGround(recipe)) : null,
      recipes: recipesOf(s),
      wholeCrafts: wholeCrafts(s.crafts),
      wholeReadyCrafts: wholeCrafts(s.readyCrafts),
      // A done step has nothing left to make: not "ready", complete
      ready: !s.done && s.readyCrafts >= s.crafts - EPSILON,
      /** What the crafts take ("≈" when the output is random) */
      inputs: inputsOf(recipe, s.crafts, s.itemId),
      /** "Faça só 10 Rough Plank": a later step needs an input they are short of */
      keepLabel:
        !s.done && tight(recipe, s.crafts, s.round + 1)
          ? `Faça só ${amountOf(makes, s.approximate)} ${item(s.itemId).name}`
          : null,
      /** All they have of it, for its card: "900/600" */
      have: haveOf(s.itemId),
      /** Who has it and in which places: the card's tooltip */
      holders: whoHas(s.itemId),
      routes: routesOf(s.itemId),
    }
  }
  // Round 1 of the page is gathering ("Coletar"): the crafts start at round 2
  const steps = result.steps.map(step)
  type PresentedStep = (typeof steps)[number]
  const rounds = groupRounds(steps)

  const materialGroupsOf = () =>
    byProfession(gathered, (m) => professionName(graph.gatherers.get(m.itemId), OTHER_SOURCES))
  const materialGroups = materialGroupsOf().map((profession) => ({
    ...profession,
    doneCount: profession.entries.filter((m) => m.complete).length,
    complete: profession.entries.every((m) => m.complete),
  }))
  const gatherComplete = gathered.every((m) => m.complete)

  /**
   * The Hex Coin the plan takes (decided 2026-11-29): buying what is missing
   * of "Outras fontes" plus what its recipes and buildings ask for themselves.
   */
  const buy = otherRows.reduce((sum, m) => sum + m.cost, 0)
  const fromPlan = materials.find((m) => m.itemId === graph.hexCoinId)?.needed ?? 0
  const buyApprox = otherRows.some((m) => m.cost && m.approximate) ? '≈ ' : ''
  const hexCoinLabel = !buy
    ? null
    : fromPlan
      ? `Total: ${buyApprox}${numberFormat.format(buy + fromPlan)} Hex Coin (${numberFormat.format(buy)} para comprar + ${numberFormat.format(fromPlan)} do plano)`
      : `${buyApprox}${numberFormat.format(buy)} Hex Coin para comprar`
  const otherDone = otherRows.filter((m) => m.complete).length

  type PresentedMaterial = (typeof materials)[number]
  /**
   * "Por profissão": each profession's gathering (round 1) and crafts, in
   * round order; the same profession order as the rounds
   */
  const byProfessionView = new Map<
    string,
    {
      name: string
      key: string
      skill: string | null
      entries: (
        | { kind: 'material'; round: 1; row: PresentedMaterial }
        | { kind: 'step'; round: number; step: PresentedStep }
      )[]
    }
  >()
  const viewGroup = (group: { name: string; key: string; skill: string | null }) => {
    const found = byProfessionView.get(group.name)
    if (found) return found
    const created = { name: group.name, key: group.key, skill: group.skill, entries: [] }
    byProfessionView.set(group.name, created)
    return created
  }
  for (const group of materialGroupsOf()) {
    viewGroup(group).entries.push(
      ...group.entries.map((row) => ({ kind: 'material' as const, round: 1 as const, row }))
    )
  }
  for (const round of rounds) {
    for (const group of round.professions) {
      viewGroup(group).entries.push(
        ...group.entries.map((step) => ({ kind: 'step' as const, round: round.round, step }))
      )
    }
  }
  const professions = [...byProfessionView.values()]
    .sort((a, b) => professionRank(a.name) - professionRank(b.name) || a.name.localeCompare(b.name))
    .map((group) => {
      const done = group.entries.filter((e) =>
        e.kind === 'material' ? e.row.complete : e.step.done
      ).length
      const ready = group.entries.filter((e) => e.kind === 'step' && e.step.ready).length
      return {
        ...group,
        /** "5 etapas · 1 pronta · 2 completas" */
        countLabel: [
          `${group.entries.length} ${group.entries.length === 1 ? 'etapa' : 'etapas'}`,
          ready ? `${ready} ${ready === 1 ? 'pronta' : 'prontas'}` : null,
          done ? `${done} ${done === 1 ? 'completa' : 'completas'}` : null,
        ]
          .filter(Boolean)
          .join(' · '),
        complete: done === group.entries.length,
      }
    })
  /** Lines they have all of, gathered or made: "Concluídos (N)" says how many */
  const doneCount = materials.filter((m) => m.complete).length + steps.filter((s) => s.done).length

  const node = (n: PlanNode): PresentedNode => {
    const choice = n.choice === null ? '' : String(n.choice)
    const options = [{ value: '', label: 'Automático', selected: choice === '' }]
    if (n.alternatives.length) {
      options.push({ value: 'raw', label: 'Tratar como matéria-prima', selected: choice === 'raw' })
      for (const recipeId of n.alternatives) {
        const recipe = graph.recipes.get(recipeId)
        if (recipe)
          options.push({
            value: String(recipeId),
            label: recipeLabel(recipe, onFertileGround(recipe)),
            selected: choice === String(recipeId),
          })
      }
    }
    const nodeRecipe = n.recipeId ? graph.recipes.get(n.recipeId) : undefined
    return {
      item: item(n.itemId),
      needed: n.needed,
      fromOwned: n.fromOwned,
      missing: n.missing,
      crafts: n.crafts,
      approximate: n.approximate,
      reason: n.reason,
      reasonLabel: n.reason ? REASONS[n.reason] : null,
      recipe: n.recipeId ? (graph.recipes.get(n.recipeId) ?? null) : null,
      where: nodeRecipe ? whereOf(nodeRecipe, onFertileGround(nodeRecipe)) : null,
      options,
      owned: state.owned[n.itemId] ?? null,
      ownedSource: sources[n.itemId] ?? (state.owned[n.itemId] !== undefined ? 'manual' : null),
      inventoryQuantity: totals ? (totals.get(n.itemId) ?? 0) : null,
      children: n.children.map(node),
    }
  }

  const buildRound = {
    round: buildRoundNumber,
    entries: result.builds.map((b) => {
      const recipe = construction(b.recipeId)
      return {
        ...b,
        recipe,
        inputs: inputsOf(recipe, b.quantity),
        keepLabel: tight(recipe, b.quantity, buildRoundNumber)
          ? `Construa só ${numberFormat.format(b.quantity)}× ${recipe.name}`
          : null,
      }
    }),
  }

  return {
    targets: state.targets.map((t, index) => {
      const previous = previousTierInput(graph, state, t.itemId)
      return {
        index,
        item: item(t.itemId),
        quantity: t.quantity,
        /** The previous tier its recipe takes, and how many of it one item takes */
        previousTier:
          previous === null ? null : { item: item(previous.itemId), perUnit: previous.perUnit },
      }
    }),
    /** The buildings of the plan, as listed at the top */
    buildings: (state.buildings ?? []).map((b, index) => ({
      index,
      recipe: construction(b.recipeId),
      quantity: b.quantity,
      removed: !graph.constructions.has(b.recipeId),
    })),
    /** Nothing asked yet: no item and no building */
    empty: !state.targets.length && !(state.buildings ?? []).length,
    trees: result.trees.map(node),
    /** Each building and the tree of what it takes */
    buildTrees: result.builds.map((b) => ({
      recipe: construction(b.recipeId),
      quantity: b.quantity,
      children: b.children.map(node),
    })),
    /** "Construir": the last round, when there are buildings */
    buildRound: result.builds.length ? buildRound : null,
    rawMaterials: result.rawMaterials.map((r) => ({ ...r, item: item(r.itemId) })),
    /** Every raw material, with what they have of it */
    materials,
    /** "Coletar" (round 1): what a profession gathers in the world */
    gathered,
    /** The same, by the profession that gathers each one */
    materialGroups,
    materialsDone: gathered.filter((m) => m.complete).length,
    /** Round 1 has nothing left to gather */
    gatherComplete,
    /** "Outras fontes", above the Steps in both views: what no gathering gives */
    otherSources: otherRows.length
      ? {
          name: OTHER_SOURCES,
          entries: otherRows,
          doneCount: otherDone,
          complete: otherDone === otherRows.length,
          hexCoinLabel,
        }
      : null,
    doneCount,
    /** "Etapas": the crafts by round, from round 2 (round 1 is `materials`) */
    rounds,
    /** "Por profissão": gathering and crafts together, per profession */
    professions,
    warnings: result.warnings,
    choices: Object.entries(state.choices).map(([itemId, value]) => ({
      itemId,
      value: String(value),
    })),
    owned: Object.entries(state.owned).map(([itemId, quantity]) => ({ itemId, quantity })),
    inventory: extras.inventory ?? { available: false, syncedAt: null },
    /** The 📍 on the cards of what has a place on BitJita's map ("Onde encontrar") */
    mapUrls: extras.mapUrls ?? {},
  }
}

export type CalculatorPanel = ReturnType<typeof present>
