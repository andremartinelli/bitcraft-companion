import type { ItemKind, RecipeKind } from '@/generated/prisma/enums.ts'
import type { PlantingRow } from '@/services/game_data/plantings'
import type { RawRow } from '@/services/game_data/source'

/**
 * Pure functions that turn the game's raw JSON into rows for our tables.
 * Nothing here touches the database.
 */

export class GameDataFormatError extends Error {}

/** Item and cargo ids overlap in the game, so they are keyed by kind too */
export type ItemKey = `${ItemKind}:${number}`

export const itemKey = (kind: ItemKind, gameId: number): ItemKey => `${kind}:${gameId}`

interface RawStack {
  item_id: number
  quantity: number
  item_type: string
}

const stackKey = (stack: RawStack) =>
  itemKey(stack.item_type === 'Cargo' ? 'cargo' : 'item', stack.item_id)

export interface StackRow {
  key: ItemKey
  quantity: number
}

export interface ItemRow {
  kind: ItemKind
  gameId: number
  name: string
  description: string | null
  tier: number
  tag: string | null
  rarity: string | null
  iconAssetName: string | null
  itemListGameId: number | null
}

export interface ItemListRow {
  gameId: number
  name: string
  /** probability: the chance of this possibility, from 0 to 1 (see toItemListRows) */
  possibilities: { probability: number; items: StackRow[] }[]
}

export interface RecipeRow {
  kind: RecipeKind
  gameId: number
  name: string
  verb: string
  actionsRequired: number
  timePerAction: number
  staminaPerAction: number
  skillId: number | null
  skillLevel: number | null
  toolTypeId: number | null
  toolTier: number | null
  buildingTypeId: number | null
  buildingTier: number | null
  isPassive: boolean
  hiddenWithoutKnowledge: boolean
  shards: number
  pavingTier: number | null
  inputs: StackRow[]
  outputs: StackRow[]
}

/**
 * Recipe names are templates: {0} is the first thing produced and {1} the
 * first ingredient ("Split {1} into {0}").
 */
export function resolveRecipeName(template: string, outputName?: string, inputName?: string) {
  return template
    .replace('{0}', outputName ?? '')
    .replace('{1}', inputName ?? '')
    .trim()
}

/** The first word of the template: Craft, Scrap, Cook... ("Revert to {0}" is Revert) */
export function verbOf(template: string) {
  return template.trim().split(/\s+/)[0] ?? ''
}

const blankToNull = (value: unknown) => (typeof value === 'string' && value !== '' ? value : null)

/**
 * Items only the game's developers get (decided 2026-11-29): the "DEVELOPER
 * ITEM" tag (Developer Axe, Master Tool...) and deeds the game describes as
 * "you shouldn't have this" (Deed: Dev). No recipe, gathering or shop gives
 * them; left out of the import, so one imported before gets removed_at.
 */
export const isDeveloperItem = (raw: RawRow) =>
  raw.tag === 'DEVELOPER ITEM' || /you shouldn.?t have/i.test(raw.description ?? '')

/**
 * "The Art of Cheating" (secondary_knowledge_desc 12345): no player gets it,
 * so a crafting or construction recipe or a shop offer that requires it is a
 * developer's or a retired one (Burn Simple Wood Log into Simple Charcoal, the
 * "Grow {0}" on the Farming Field, the Rough Kiln). Matched by id, as the recipes reference it: the import doesn't read
 * the knowledge table, and 12345 is a placeholder the game data keeps stable.
 * Left out of the import, so one imported before gets removed_at (decided
 * 2026-12-03). The retired "Grow" from seeds become plantings (below).
 */
export const CHEATING_KNOWLEDGE_ID = 12345

export const isDeveloperRecipe = (raw: RawRow) =>
  (raw.required_knowledges ?? []).includes(CHEATING_KNOWLEDGE_ID)

/**
 * The crop plants (Infused Wispweave Plant...): only the retired "Grow {0}"
 * make them, and only "Husk into {0}" takes them. In 1.0 the harvest gives
 * the crop's Products directly (below), so no player ever holds one. Left out
 * of the import with their Husk, so one imported before gets removed_at
 * (decided 2026-12-03).
 */
const CROP_PLANT_TAGS = new Set(['Filament Plant', 'Grain Plant', 'Vegetable Plant'])

export const isCropPlant = (raw: RawRow) => CROP_PLANT_TAGS.has(raw.tag)

/**
 * Planting on Fertile Ground (decided 2026-12-03). In 1.0 Embergrain, Starbulb
 * and Wispweave grow in the world, and their "Grow {0}" on the Farming Field
 * are retired. Each retired "Grow" from seeds (wild seeds too) becomes the
 * planting the game data has for its seeds (placeable_* tables,
 * plantings.ts): 5 seeds + 3 fertilizer of the tier + 1 Water Bucket → 5
 * "Products" of the crop, the item list with the crop and its seeds back. No
 * Plant and no Husk. The harvest's rare drops (a Stunted Seed charm, 3 in
 * 1000) stay out. The empty bucket comes back; what the planting takes is the
 * water. No building: Fertile Ground is paved once (1 Basic Fertilizer per
 * tile). Same game id, so choices of it still hold. Null when the game data
 * has no planting for the seeds: the recipe leaves.
 */
function plantingOf(
  raw: RawRow,
  names: Map<ItemKey, string>,
  plantings: Map<ItemKey, PlantingRow>
): { inputs: StackRow[]; outputs: StackRow[] } | null {
  if (raw.name !== 'Grow {0}') return null
  const seeds = (raw.consumed_item_stacks as RawStack[]).find((s) =>
    names.get(stackKey(s))?.endsWith(' Seeds')
  )
  const planting = seeds && plantings.get(stackKey(seeds))
  const outputs = planting?.harvest.filter((s) => names.get(s.key)?.endsWith(' Products'))
  if (!planting || !outputs?.length) return null
  return { inputs: [planting.seed, ...planting.consumed], outputs }
}

export function toItemRows(items: RawRow[], cargo: RawRow[]): ItemRow[] {
  return [
    ...items
      .filter((raw) => !isDeveloperItem(raw) && !isCropPlant(raw))
      .map((raw) => ({
        kind: 'item' as const,
        gameId: raw.id,
        name: raw.name,
        description: blankToNull(raw.description),
        tier: raw.tier,
        tag: blankToNull(raw.tag),
        rarity: blankToNull(raw.rarity),
        iconAssetName: blankToNull(raw.icon_asset_name),
        itemListGameId: raw.item_list_id || null,
      })),
    ...cargo.map((raw) => ({
      kind: 'cargo' as const,
      gameId: raw.id,
      name: raw.name,
      description: blankToNull(raw.description),
      tier: raw.tier,
      tag: blankToNull(raw.tag),
      rarity: blankToNull(raw.rarity),
      iconAssetName: blankToNull(raw.icon_asset_name),
      itemListGameId: null,
    })),
  ]
}

export interface ClaimTechRow {
  gameId: number
  name: string
  description: string | null
  tier: number
  techType: string
  suppliesCost: number
  hidden: boolean
  inputs: StackRow[]
}

/** Settlement researches (claim_tech_desc): what each one takes, in items and supplies */
export function toClaimTechRows(techs: RawRow[]): ClaimTechRow[] {
  return techs.map((raw) => {
    if (typeof raw.id !== 'number' || typeof raw.name !== 'string' || !Array.isArray(raw.input)) {
      throw new GameDataFormatError(`claim_tech_desc: linha sem id, name ou input (${raw.id})`)
    }
    return {
      gameId: raw.id,
      name: raw.name,
      description: blankToNull(raw.description),
      tier: raw.tier ?? 0,
      techType: raw.tech_type ?? 'Undefined',
      suppliesCost: raw.supplies_cost ?? 0,
      hidden: Boolean(raw.not_shown_in_ui || raw.cannot_be_researched),
      inputs: (raw.input as RawStack[]).map((s) => ({ key: stackKey(s), quantity: s.quantity })),
    }
  })
}

export interface TravelerTaskRow {
  gameId: number
  traveler: string | null
  skillId: number
  minLevel: number
  maxLevel: number
  tier: number
  description: string
  requiredKnowledgeIds: number[]
  blockingKnowledgeIds: number[]
  inputs: StackRow[]
}

/** The tier of a skill level, and so of the tasks that take it: 20 → T2 ... 100 → T10, below 20 → T1 */
export const levelTier = (level: number) => Math.min(10, Math.max(1, Math.floor(level / 10)))

/** The top skill level (services/tasks/skill_level) */
const MAX_LEVEL = 120

const isIdList = (value: unknown) =>
  Array.isArray(value) && value.every((id) => Number.isInteger(id))

/**
 * Travelers' tasks (traveler_task_desc): the items each one asks for. The
 * traveler is the NPC (npc_desc) whose tasks give XP in the task's skill. The
 * knowledges come from traveler_task_knowledge_requirement_desc: a task
 * without a row there has no knowledge rule.
 */
export function toTravelerTaskRows(
  tasks: RawRow[],
  npcs: RawRow[],
  knowledgeRequirements: RawRow[]
): TravelerTaskRow[] {
  const travelers = new Map<number, string>(
    npcs.flatMap((npc: RawRow) =>
      (npc.task_skill_check ?? []).map((skillId: number) => [skillId, npc.name])
    )
  )
  const knowledges = new Map<number, RawRow>()
  for (const raw of knowledgeRequirements) {
    if (
      typeof raw.traveler_task_id !== 'number' ||
      !isIdList(raw.required_knowledges) ||
      !isIdList(raw.blocking_knowledges)
    ) {
      throw new GameDataFormatError(
        `traveler_task_knowledge_requirement_desc: linha sem traveler_task_id, required_knowledges ou blocking_knowledges (${raw.traveler_task_id})`
      )
    }
    knowledges.set(raw.traveler_task_id, raw)
  }
  return tasks.map((raw) => {
    const level = raw.level_requirement
    if (
      typeof raw.id !== 'number' ||
      typeof level?.skill_id !== 'number' ||
      !Array.isArray(raw.required_items)
    ) {
      throw new GameDataFormatError(
        `traveler_task_desc: linha sem id, level_requirement ou required_items (${raw.id})`
      )
    }
    const minLevel = level.min_level ?? 1
    const rule = knowledges.get(raw.id)
    return {
      gameId: raw.id,
      traveler: travelers.get(level.skill_id) ?? null,
      skillId: level.skill_id,
      minLevel,
      maxLevel: level.max_level ?? MAX_LEVEL,
      tier: levelTier(minLevel),
      description: raw.description ?? '',
      requiredKnowledgeIds: rule?.required_knowledges ?? [],
      blockingKnowledgeIds: rule?.blocking_knowledges ?? [],
      inputs: (raw.required_items as RawStack[]).map((s) => ({
        key: stackKey(s),
        quantity: s.quantity,
      })),
    }
  })
}

export interface TravelerTradeRow {
  gameId: number
  traveler: string
  /** What the offer gives: always one item or cargo in the game data */
  item: StackRow
  skillId: number | null
  minLevel: number | null
  needsQuest: boolean
  costs: StackRow[]
}

/**
 * The travelers' shops (traveler_trade_order_desc): each offer gives one item
 * for a price in items, usually Hex Coin. Offers the game hides until a quest
 * (required_knowledges) still come, marked: the app can't tell who did it.
 */
export function toTravelerTradeRows(orders: RawRow[]): TravelerTradeRow[] {
  return orders.flatMap((raw) => {
    if (isDeveloperRecipe(raw)) return []
    if (
      typeof raw.id !== 'number' ||
      !Array.isArray(raw.offer_items) ||
      !Array.isArray(raw.required_items)
    ) {
      throw new GameDataFormatError(
        `traveler_trade_order_desc: linha sem id, offer_items ou required_items (${raw.id})`
      )
    }
    const offered = raw.offer_items as RawStack[]
    // One item per offer in the game data; an offer of several would need its own price split
    if (offered.length !== 1) return []
    const level = raw.level_requirements?.[0]
    return [
      {
        gameId: raw.id,
        traveler: raw.traveler ?? '',
        item: { key: stackKey(offered[0]), quantity: offered[0].quantity },
        skillId: level?.skill_id ?? null,
        minLevel: level?.level ?? null,
        needsQuest: (raw.required_knowledges ?? []).length > 0,
        costs: (raw.required_items as RawStack[]).map((s) => ({
          key: stackKey(s),
          quantity: s.quantity,
        })),
      },
    ]
  })
}

export interface ExtractionRecipeRow {
  /** A resource in the world (tree, vein, plant) or an enemy (a hunted animal) */
  source: 'resource' | 'enemy'
  gameId: number
  /** The resource gathered (resource_desc), as BitJita's map knows it; null for an enemy */
  resourceId: number | null
  verb: string
  skillId: number | null
  skillLevel: number | null
  toolTypeId: number | null
  toolTier: number | null
  outputs: StackRow[]
}

/**
 * Gathering (extraction_recipe_desc): the skill it takes and the items it
 * gives (often a random-output list, like "T1 Bark Output").
 */
export function toExtractionRecipeRows(recipes: RawRow[]): ExtractionRecipeRow[] {
  return recipes.map((raw) => {
    if (typeof raw.id !== 'number' || !Array.isArray(raw.extracted_item_stacks)) {
      throw new GameDataFormatError(
        `extraction_recipe_desc: linha sem id ou extracted_item_stacks (${raw.id})`
      )
    }
    return {
      source: 'resource' as const,
      gameId: raw.id,
      resourceId: typeof raw.resource_id === 'number' ? raw.resource_id : null,
      verb: blankToNull(raw.verb_phrase) ?? 'Gather',
      ...requirements(raw, 'extraction'),
      outputs: extractedStacks(raw.extracted_item_stacks),
    }
  })
}

export interface ResourceOriginRow {
  /** The resource born (resource_desc id) */
  resourceId: number
  /** The resource it is born from */
  originId: number
  cause: 'depletion' | 'growth'
  /** From 0 to 1 */
  chance: number
}

/**
 * Resources born from others, which may not exist on their own in the world:
 * a depleted resource may leave another in its place (resource_desc's
 * on_destroy_yield_resource_id, with its chance) and a resource can grow into
 * another (resource_growth_recipe_desc). Id 0 is none.
 */
export function toResourceOriginRows(resources: RawRow[], growths: RawRow[]): ResourceOriginRow[] {
  const rows: ResourceOriginRow[] = [
    ...resources.map((raw) => ({
      resourceId: raw.on_destroy_yield_resource_id,
      originId: raw.id,
      cause: 'depletion' as const,
      chance: raw.on_destroy_yield_resource_chance,
    })),
    ...growths.map((raw) => ({
      resourceId: raw.grown_resource_id,
      originId: raw.resource_id,
      cause: 'growth' as const,
      chance: raw.grown_resource_chance,
    })),
  ]
  for (const row of rows) {
    if ([row.resourceId, row.originId, row.chance].some((n) => typeof n !== 'number')) {
      throw new GameDataFormatError(
        `resource_desc/resource_growth_recipe_desc: origem de recurso sem id ou chance (${row.originId})`
      )
    }
  }
  return rows.filter((row) => row.resourceId !== 0 && row.originId !== 0)
}

const extractedStacks = (stacks: { item_stack: RawStack }[]) =>
  stacks.map(({ item_stack: stack }) => ({ key: stackKey(stack), quantity: stack.quantity }))

/**
 * Hunting (enemy_desc): a killed animal leaves its body ("Cervus"), sometimes
 * more. The skill is the one the fight trains (Hunting; Slayer for monsters).
 * Enemies that leave nothing stay out.
 */
export function toHuntingRows(enemies: RawRow[]): ExtractionRecipeRow[] {
  return enemies
    .map((raw) => {
      if (typeof raw.enemy_type !== 'number' || !Array.isArray(raw.extracted_item_stacks)) {
        throw new GameDataFormatError(
          `enemy_desc: linha sem enemy_type ou extracted_item_stacks (${raw.enemy_type})`
        )
      }
      const skill = single<RawRow>(
        raw.experience_per_damage_dealt ?? [],
        'skill',
        'extraction',
        raw.enemy_type
      )
      return {
        source: 'enemy' as const,
        gameId: raw.enemy_type,
        resourceId: null,
        verb: raw.huntable ? 'Hunt' : 'Slay',
        skillId: skill?.skill_id ?? null,
        skillLevel: null,
        toolTypeId: null,
        toolTier: null,
        outputs: extractedStacks(raw.extracted_item_stacks),
      }
    })
    .filter((row) => row.outputs.length > 0)
}

/**
 * The game's probabilities are weights: it rolls between 0 and their sum
 * (ItemListDesc::roll in BitCraftPublic), so 299 and 1 are 299/300 and 1/300,
 * and a lone 0.9 always comes out. Stored as chances, every reader can trust them.
 */
export function toItemListRows(lists: RawRow[]): ItemListRow[] {
  return lists.map((raw) => {
    const sum = raw.possibilities.reduce((total: number, p: RawRow) => total + p.probability, 0)
    return {
      gameId: raw.id,
      name: raw.name,
      possibilities: raw.possibilities.map((possibility: RawRow) => ({
        // shortcut: all weights 0 stay 0 (the game takes the first one); no such list in the data
        probability: sum > 0 ? possibility.probability / sum : 0,
        items: possibility.items.map((stack: RawStack) => ({
          key: stackKey(stack),
          quantity: stack.quantity,
        })),
      })),
    }
  })
}

/**
 * Every recipe in the game has one skill, at most one tool and at most one
 * station. Rather than silently dropping data, stop when a patch changes that.
 */
function single<T>(
  values: T[],
  what: string,
  kind: RecipeKind | 'extraction',
  id: number
): T | null {
  if (values.length > 1) {
    throw new GameDataFormatError(
      `A receita ${kind} ${id} tem ${values.length} exigências de ${what}; o esquema só guarda uma. ` +
        'Crie uma migration que leve essas exigências para uma tabela própria.'
    )
  }
  return values[0] ?? null
}

function requirements(raw: RawRow, kind: RecipeKind | 'extraction') {
  const level = single<RawRow>(raw.level_requirements ?? [], 'skill', kind, raw.id)
  const tool = single<RawRow>(raw.tool_requirements ?? [], 'ferramenta', kind, raw.id)
  return {
    skillId: level?.skill_id ?? null,
    skillLevel: level?.level ?? null,
    toolTypeId: tool?.tool_type ?? null,
    toolTier: tool?.level ?? null,
  }
}

const round = (value: number) => Math.round(value * 1000) / 1000

export function toCraftingRecipeRows(
  recipes: RawRow[],
  names: Map<ItemKey, string>,
  plantingRows: PlantingRow[] = []
): RecipeRow[] {
  const plantings = new Map(plantingRows.map((row) => [row.seed.key, row]))
  const stacks = (raw: RawStack[]) => raw.map((s) => ({ key: stackKey(s), quantity: s.quantity }))
  // What the retired Grows made and the import left out (isCropPlant): a recipe
  // that takes one (its Husk) would make its Products from nothing
  const plants = new Set(
    recipes
      .filter((raw) => isDeveloperRecipe(raw) && raw.name === 'Grow {0}')
      .flatMap((raw) => stacks(raw.crafted_item_stacks).map((s) => s.key))
      .filter((key) => !names.has(key))
  )
  return recipes.flatMap((raw) => {
    let inputs = stacks(raw.consumed_item_stacks)
    let outputs = stacks(raw.crafted_item_stacks)
    let building = raw.building_requirement ?? null
    let hidden = Boolean(raw.hide_without_required_knowledge)
    if (isDeveloperRecipe(raw)) {
      const planting = plantingOf(raw, names, plantings)
      if (!planting) return []
      ;({ inputs, outputs } = planting)
      building = null
      hidden = false
    } else if (inputs.some((s) => plants.has(s.key))) {
      return []
    }

    return [
      {
        kind: 'crafting' as const,
        gameId: raw.id,
        name: resolveRecipeName(raw.name, names.get(outputs[0]?.key), names.get(inputs[0]?.key)),
        verb: verbOf(raw.name),
        actionsRequired: raw.actions_required,
        timePerAction: round(raw.time_requirement),
        staminaPerAction: round(raw.stamina_requirement),
        ...requirements(raw, 'crafting'),
        buildingTypeId: building?.building_type ?? null,
        buildingTier: building?.tier ?? null,
        isPassive: Boolean(raw.is_passive),
        hiddenWithoutKnowledge: hidden,
        shards: 0,
        pavingTier: null,
        inputs,
        outputs,
      },
    ]
  })
}

/**
 * The one exception: the Farming Field (building 1031) requires the knowledge
 * too, yet players build it, for the Tropical Rice seedlings ("fields only make
 * rice seedlings now", lavendell.town/guides/content/farming.md, read
 * 2026-12-03). Its other kinds (rows, Large, Ancient...) stay out.
 */
const FARMING_FIELD_BUILDING_ID = 1031

export function toConstructionRecipeRows(
  recipes: RawRow[],
  buildingNames: Map<number, string>
): RecipeRow[] {
  return recipes
    .filter(
      (raw) => !isDeveloperRecipe(raw) || raw.building_description_id === FARMING_FIELD_BUILDING_ID
    )
    .map((raw) => {
      const stacks = [
        ...(raw.consumed_item_stacks ?? []),
        ...(raw.consumed_cargo_stacks ?? []),
      ] as RawStack[]

      return {
        kind: 'construction' as const,
        gameId: raw.id,
        name: buildingNames.get(raw.building_description_id) ?? raw.name,
        verb: 'Build',
        actionsRequired: raw.actions_required,
        timePerAction: round(raw.time_requirement),
        staminaPerAction: round(raw.stamina_requirement),
        ...requirements(raw, 'construction'),
        buildingTypeId: null,
        buildingTier: null,
        isPassive: false,
        hiddenWithoutKnowledge: false,
        shards: raw.consumed_shards ?? 0,
        pavingTier: raw.required_paving_tier ?? null,
        inputs: stacks.map((s) => ({ key: stackKey(s), quantity: s.quantity })),
        outputs: [],
      }
    })
}
