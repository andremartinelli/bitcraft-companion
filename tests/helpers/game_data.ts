import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import GameDataImporter from '@/services/game_data/importer'
import { GAME_TABLES, MemorySource, type GameTable, type RawRow } from '@/services/game_data/source'

const FIXTURES = fileURLToPath(new URL('../fixtures/game_data/', import.meta.url))

/** A fresh, mutable copy of the fixture tables */
export function fixtureTables(): Record<GameTable, RawRow[]> {
  return Object.fromEntries(
    GAME_TABLES.map((table) => [
      table,
      JSON.parse(readFileSync(`${FIXTURES}${table}.json`, 'utf8')),
    ])
  ) as Record<GameTable, RawRow[]>
}

export function importTables(tables: Record<GameTable, RawRow[]> = fixtureTables()) {
  return new GameDataImporter().run(new MemorySource(tables))
}

/**
 * Hunting as in the real game data (ids too): hunting a Female Cervus leaves
 * a "Cervus" body, and the Hunting Station makes pelts from either body, but
 * nothing leaves a "Female Cervus" body any more.
 */
export function withHunting(tables: Record<GameTable, RawRow[]> = fixtureTables()) {
  const animal = (id: number, name: string) => ({
    id,
    name,
    description: 'An animal body that could be processed for meat and hides.',
    tier: 3,
    tag: 'Animal',
    rarity: 'Common',
  })
  const harvest = (id: number, cargoId: number) => ({
    id,
    name: 'Harvest {0}',
    time_requirement: 1,
    stamina_requirement: 1,
    building_requirement: { building_type: 44, tier: 3 },
    level_requirements: [{ skill_id: 9, level: 30 }],
    tool_requirements: [],
    consumed_item_stacks: [{ item_id: cargoId, quantity: 1, item_type: 'Cargo' }],
    crafted_item_stacks: [{ item_id: 9101, quantity: 1, item_type: 'Item' }],
    actions_required: 125,
    is_passive: false,
    hide_without_required_knowledge: false,
  })

  tables.skill_desc.push({ id: 9, name: 'Hunting' })
  tables.cargo_desc.push(animal(3, 'Female Cervus'), animal(4, 'Cervus'))
  tables.item_desc.push({
    id: 9101,
    name: 'Sturdy Raw Pelt',
    description: '',
    tier: 3,
    tag: 'Raw Pelt',
    rarity: 'Common',
    item_list_id: 0,
  })
  // The lower id takes the lost body: by id alone, it would be the default
  tables.crafting_recipe_desc.push(harvest(306000, 3), harvest(306001, 4))
  tables.enemy_desc.push(
    {
      enemy_type: 7,
      name: 'Female Cervus',
      huntable: true,
      extracted_item_stacks: [
        {
          item_stack: { item_id: 4, quantity: 1, item_type: 'Cargo', durability: null },
          probability: 1,
        },
      ],
      experience_per_damage_dealt: [{ skill_id: 9, quantity: 3.24 }],
    },
    // A monster that leaves nothing stays out
    {
      enemy_type: 40,
      name: 'Jakyl',
      huntable: false,
      extracted_item_stacks: [],
      experience_per_damage_dealt: [{ skill_id: 15, quantity: 1 }],
    }
  )
  return tables
}

/**
 * Resources born from others, as in the real game data (ids too). Depleted
 * Garnet Sand may leave an Inactive Fine Gypsite Pit (13.59%), which grows into
 * a Fine Gypsite Pit; digging it gives a "Smooth Gypsite Drop" list (Smooth
 * Gypsite, 1 in 5,000). And a cycle: a depleted Cracked Rough Quarry Rock
 * leaves an Exposed one, which grows Hardened, which grows Cracked (Cracked
 * grows Hardened too); mining the Exposed one gives Rough Braxite.
 */
export function withResourceOrigins(tables: Record<GameTable, RawRow[]> = fixtureTables()) {
  const [GARNET_SAND, INACTIVE_PIT, PIT] = [541862086, 93502474, 1999373592]
  const [CRACKED, EXPOSED, HARDENED] = [1688237161, 716999604, 1772923809]
  const resource = (id: number, name: string, leaves = 0, chance = 1) => ({
    id,
    name,
    tier: 4,
    tag: 'Resource',
    on_destroy_yield_resource_id: leaves,
    on_destroy_yield_resource_chance: chance,
  })
  const growth = (id: number, from: number, to: number) => ({
    id,
    resource_id: from,
    time: [10, 10],
    grown_resource_id: to,
    grown_resource_chance: 1,
  })
  const item = (id: number, name: string, list = 0) => ({
    id,
    name,
    description: '',
    tier: 4,
    tag: 'Material',
    rarity: 'Common',
    item_list_id: list,
  })
  const gathering = (id: number, resourceId: number, verb: string, itemId: number) => ({
    id,
    resource_id: resourceId,
    verb_phrase: verb,
    level_requirements: [],
    tool_requirements: [],
    consumed_item_stacks: [],
    extracted_item_stacks: [
      {
        item_stack: { item_id: itemId, quantity: 1, item_type: 'Item', durability: 0 },
        probability: 1,
      },
    ],
  })

  tables.resource_desc.push(
    resource(GARNET_SAND, 'Garnet Sand', INACTIVE_PIT, 0.1359),
    resource(INACTIVE_PIT, 'Inactive Fine Gypsite Pit'),
    resource(PIT, 'Fine Gypsite Pit'),
    resource(CRACKED, 'Cracked Rough Quarry Rock', EXPOSED),
    resource(EXPOSED, 'Exposed Rough Quarry Rock'),
    resource(HARDENED, 'Hardened Rough Quarry Rock')
  )
  tables.resource_growth_recipe_desc.push(
    growth(1114527948, INACTIVE_PIT, PIT),
    growth(86711788, EXPOSED, HARDENED),
    growth(761582512, HARDENED, CRACKED),
    growth(1845850074, CRACKED, HARDENED),
    // A resource that grows into nothing (despawns)
    growth(9999, PIT, 0)
  )
  tables.item_desc.push(
    item(1952387304, 'Smooth Gypsite Drop', 374611557),
    item(706688339, 'Smooth Gypsite'),
    item(1985074940, 'Rough Braxite')
  )
  tables.item_list_desc.push({
    id: 374611557,
    name: 'Smooth Gypsite Drop',
    possibilities: [
      { probability: 4999, items: [] },
      {
        probability: 1,
        items: [{ item_id: 706688339, quantity: 1, item_type: 'Item', durability: 0 }],
      },
    ],
  })
  tables.extraction_recipe_desc.push(
    gathering(912157791, PIT, 'Dig', 1952387304),
    gathering(594048654, EXPOSED, 'Mine', 1985074940)
  )
  return tables
}

/**
 * Armor pieces and tools in the shape of the real game data, for the quick
 * plans: craft results, a drop variant with no recipe, a recraft-only item,
 * two rarities of the same craft (T3) and a hand-made Flint tool next to the
 * station-made Ferralith one (T1). Also the items the settlement foundation
 * takes, with their real game ids.
 */
export function withSetsAndTools(tables: Record<GameTable, RawRow[]> = fixtureTables()) {
  const item = (id: number, name: string, tier: number, tag: string, rarity = 'Common') => ({
    id,
    name,
    description: '',
    tier,
    tag,
    rarity,
    item_list_id: 0,
  })
  const recipe = (id: number, verb: string, output: number, station: number | null) => ({
    id,
    name: `${verb} {0}`,
    time_requirement: 1,
    stamina_requirement: 1,
    building_requirement: station === null ? null : { building_type: 20, tier: station },
    level_requirements: [{ skill_id: 3, level: 1 }],
    tool_requirements: [],
    consumed_item_stacks: [{ item_id: 1030, quantity: 2, item_type: 'Item' }],
    crafted_item_stacks: [{ item_id: output, quantity: 1, item_type: 'Item' }],
    actions_required: 10,
    is_passive: false,
    hide_without_required_knowledge: false,
  })

  tables.item_desc.push(
    item(9001, 'Simple Leather Belt', 2, 'Leather Clothing'),
    item(9002, 'Simple Leather Cap', 2, 'Leather Clothing'),
    item(9003, 'Simple Leather Belt', 2, 'Leather Clothing', 'Uncommon'),
    item(9011, 'Sturdy Leather Cap', 3, 'Leather Clothing'),
    item(9012, 'Sturdy Leather Cap', 3, 'Leather Clothing', 'Uncommon'),
    item(9013, 'Sturdy Leather Gloves', 3, 'Leather Clothing'),
    item(9021, 'Simple Woven Shirt', 2, 'Cloth Clothing'),
    item(9031, 'Pyrelite Plated Helm', 2, 'Metal Armor'),
    item(9032, 'Pyrelite Duelist Helm', 2, 'Metal Armor'),
    item(9033, 'Pyrelite Plated Boots', 2, 'Metal Armor'),
    item(9041, 'Flint Axe', 1, 'Forester Tool'),
    item(9042, 'Ferralith Axe', 1, 'Forester Tool'),
    item(9043, 'Ferralith Pickaxe', 1, 'Miner Tool'),
    item(9044, 'Cooking Pot', 1, 'Cook Tool'),
    item(9051, 'Pyrelite Axe', 2, 'Forester Tool'),
    // The Hex Coin is in the base fixtures
    item(78117662, "Beginner's Settlement Research", 1, 'Research')
  )
  tables.crafting_recipe_desc.push(
    recipe(901, 'Craft', 9001, 2),
    recipe(902, 'Craft', 9002, 2),
    recipe(911, 'Craft', 9011, 3),
    recipe(912, 'Craft', 9012, 3),
    recipe(913, 'Recraft', 9013, 3),
    recipe(921, 'Craft', 9021, 2),
    recipe(931, 'Craft', 9031, 2),
    recipe(932, 'Craft', 9032, 2),
    recipe(933, 'Craft', 9033, 2),
    recipe(941, 'Craft', 9041, null),
    recipe(942, 'Craft', 9042, 1),
    recipe(943, 'Craft', 9043, 1),
    recipe(944, 'Craft', 9044, null),
    recipe(951, 'Craft', 9051, 2)
  )
  return tables
}

/**
 * Woven Shorts from T1 to T3 as the game data has them, with the rarity
 * rolls: a real piece per rarity (no list) and a "box" per Craft input
 * rarity whose list rolls it; Recraft (scrap + solvent) below the cap and
 * Scrap of every rarity. Pieces 9101 (T1), 9110-9111 (T2), 9120-9122 (T3).
 * With `withShirt`, a Woven Shirt the same way, ids + 1000: the cloth set T3.
 */
export function withWovenShorts(
  tables: Record<GameTable, RawRow[]> = fixtureTables(),
  { withShirt = false } = {}
) {
  const item = (
    id: number,
    name: string,
    tier: number,
    rarity = 'Common',
    list = 0,
    tag = 'Cloth Clothing'
  ) => ({
    id,
    name,
    description: '',
    tier,
    tag,
    rarity,
    item_list_id: list,
  })
  const stack = (item_id: number, quantity = 1) => ({ item_id, quantity, item_type: 'Item' })
  const recipe = (id: number, verb: string, inputs: object[], outputs: object[]) => ({
    id,
    name: `${verb} {0}`,
    time_requirement: 1,
    stamina_requirement: 1,
    building_requirement: null,
    level_requirements: [{ skill_id: 3, level: 1 }],
    tool_requirements: [],
    consumed_item_stacks: inputs,
    crafted_item_stacks: outputs,
    actions_required: 10,
    is_passive: false,
    hide_without_required_knowledge: false,
  })
  const roll = (id: number, stay: number, up: number, chance: number) => ({
    id,
    name: `Woven Shorts Output ${id}`,
    possibilities: [
      { probability: 1 - chance, items: [{ ...stack(stay), durability: 0 }] },
      { probability: chance, items: [{ ...stack(up), durability: 0 }] },
    ],
  })

  tables.item_desc.push(
    item(9190, 'Simple Armor Scrap', 2, 'Common', 0, 'Scrap'),
    item(9191, 'Sturdy Armor Scrap', 3, 'Common', 0, 'Scrap'),
    item(9195, 'Simple Reforging Solvent', 2, 'Default', 0, 'Reforging Solvent'),
    item(9196, 'Infused Reforging Solvent', 3, 'Default', 0, 'Reforging Solvent')
  )
  const kinds: [string, number][] = [
    ['Shorts', 0],
    ...(withShirt ? [['Shirt', 1000] as [string, number]] : []),
  ]
  for (const [kind, o] of kinds) {
    // Scrap and solvents are shared: not moved by the offset
    const id = (n: number) => ((n >= 9190 && n < 9200) || n === 1030 ? n : n + o)
    const name = (tier: string) => `${tier} Woven ${kind}`
    tables.item_desc.push(
      item(id(9101), name('Rough'), 1),
      item(id(9110), name('Simple'), 2),
      item(id(9111), name('Simple'), 2, 'Uncommon'),
      item(id(9115), name('Simple'), 2, 'Common', id(9301)),
      item(id(9120), name('Sturdy'), 3),
      item(id(9121), name('Sturdy'), 3, 'Uncommon'),
      item(id(9122), name('Sturdy'), 3, 'Rare'),
      item(id(9125), name('Sturdy'), 3, 'Common', id(9302)),
      item(id(9126), name('Sturdy'), 3, 'Uncommon', id(9303))
    )
    tables.item_list_desc.push(
      roll(id(9301), id(9110), id(9111), 0.3),
      roll(id(9302), id(9120), id(9121), 0.3),
      roll(id(9303), id(9121), id(9122), 0.15)
    )
    tables.crafting_recipe_desc.push(
      recipe(id(9201), 'Craft', [stack(id(1030), 4)], [stack(id(9101))]),
      recipe(id(9202), 'Craft', [stack(id(9101)), stack(id(1030), 4)], [stack(id(9115))]),
      recipe(
        id(9203),
        'Recraft',
        [stack(id(9110)), stack(id(9190), 9), stack(id(9195))],
        [stack(id(9115))]
      ),
      recipe(id(9204), 'Scrap', [stack(id(9110))], [stack(id(9190), 3)]),
      recipe(id(9205), 'Scrap', [stack(id(9111))], [stack(id(9190), 9)]),
      recipe(id(9206), 'Craft', [stack(id(9110)), stack(id(1030), 4)], [stack(id(9125))]),
      recipe(id(9207), 'Craft', [stack(id(9111)), stack(id(1030), 4)], [stack(id(9126))]),
      recipe(
        id(9208),
        'Recraft',
        [stack(id(9120)), stack(id(9191), 9), stack(id(9196))],
        [stack(id(9125))]
      ),
      recipe(
        id(9209),
        'Recraft',
        [stack(id(9121)), stack(id(9191), 15), stack(id(9196))],
        [stack(id(9126))]
      ),
      recipe(id(9210), 'Scrap', [stack(id(9120))], [stack(id(9191), 3)]),
      recipe(id(9211), 'Scrap', [stack(id(9121))], [stack(id(9191), 9)]),
      recipe(id(9212), 'Scrap', [stack(id(9122))], [stack(id(9191), 45)])
    )
  }
  return tables
}

/**
 * A second way to make Rough Stripped Wood (recipe 106, "Carve"): 3 logs
 * give 2, in 50 actions. The saw (101) stays the default: lower id.
 */
export function withSecondStrippedWoodRecipe(
  tables: Record<GameTable, RawRow[]> = fixtureTables()
) {
  const saw = tables.crafting_recipe_desc.find((row) => row.id === 101)
  tables.crafting_recipe_desc.push({
    ...saw,
    id: 106,
    name: 'Carve {0}',
    consumed_item_stacks: [{ item_id: 1010, quantity: 3, item_type: 'Item' }],
    crafted_item_stacks: [{ item_id: 1020, quantity: 2, item_type: 'Item' }],
    actions_required: 50,
  })
  return tables
}

/**
 * Infused Wispweave as in the game data (2026-12-03), for the planting
 * fixtures (placeable_*): the seeds, fertilizer, Water Bucket and Products
 * (an item list: ≈ 1.6 seeds and ≈ 5 filament each), the retired "Grow {0}"
 * (1 seed → 1 Plant, The Art of Cheating) and the Husk of the Plant.
 */
export function withInfusedWispweave(tables: Record<GameTable, RawRow[]> = fixtureTables()) {
  const item = (id: number, name: string, tag: string, list = 0) => ({
    id,
    name,
    description: '',
    tier: 3,
    tag,
    rarity: 'Common',
    icon_asset_name: '',
    item_list_id: list,
  })
  const stack = (item_id: number, quantity: number) => ({
    item_id,
    quantity,
    item_type: 'Item',
    durability: 0,
  })
  const recipe = (id: number, name: string, inputs: RawRow[], output: RawRow, cheat: boolean) => ({
    id,
    name,
    time_requirement: 1,
    stamina_requirement: 1,
    building_requirement: { building_type: cheat ? 34 : 33, tier: cheat ? 1 : 3 },
    level_requirements: [{ skill_id: 11, level: cheat ? 1 : 30 }],
    tool_requirements: [],
    consumed_item_stacks: inputs,
    crafted_item_stacks: [output],
    actions_required: 1,
    is_passive: false,
    hide_without_required_knowledge: cheat,
    required_knowledges: cheat ? [12345] : [],
  })
  tables.item_desc.push(
    item(11007, 'Water Bucket', 'Water'),
    item(3100001, 'Infused Fertilizer', 'Fertilizer'),
    item(3100015, 'Infused Wispweave Seeds', 'Filament Seeds'),
    item(3100016, 'Infused Wispweave Plant', 'Filament Plant'),
    item(3100017, 'Sturdy Wispweave Filament', 'Filament'),
    item(3220023, 'Infused Wispweave Products', 'Wispweave Output', 3100009)
  )
  tables.item_list_desc.push({
    id: 3100009,
    name: 'Infused Wispweave Plant Output',
    possibilities: [3, 2, 1, 1, 1].map((seeds, i) => ({
      probability: 0.2,
      items: [stack(3100015, seeds), stack(3100017, 3 + i)],
    })),
  })
  tables.crafting_recipe_desc.push(
    recipe(
      310017,
      'Grow {0}',
      [stack(3100015, 1), stack(3100001, 1), stack(11007, 1)],
      stack(3100016, 1),
      true
    ),
    recipe(310018, 'Husk into {0}', [stack(3100016, 1)], stack(3220023, 1), false)
  )
  return tables
}

/**
 * A Wispweave farm on top of withInfusedWispweave: an Upgrade into Infused
 * Wispweave Seeds (5 Simple Wispweave Seeds, which nothing makes, + 2 Infused
 * Fertilizer), and T1 as in the game data: Basic Wispweave Seeds planted from
 * their own seeds or from 5 Wild Fiberplant Seeds, 5 min each, both giving 5
 * Basic Wispweave Products (≈ 8 seeds and ≈ 25 Rough Wispweave Filament).
 */
export function withWispweaveFarm(tables: Record<GameTable, RawRow[]> = withInfusedWispweave()) {
  const item = (id: number, name: string, tier: number, tag: string, list = 0) => ({
    id,
    name,
    description: '',
    tier,
    tag,
    rarity: 'Common',
    icon_asset_name: '',
    item_list_id: list,
  })
  const stack = (item_id: number, quantity: number) => ({
    item_id,
    quantity,
    item_type: 'Item',
    durability: 0,
  })
  const recipe = (id: number, name: string, inputs: RawRow[], output: RawRow, cheat: boolean) => ({
    id,
    name,
    time_requirement: 1,
    stamina_requirement: 1,
    building_requirement: { building_type: cheat ? 34 : 33, tier: cheat ? 1 : 3 },
    level_requirements: [{ skill_id: 11, level: 1 }],
    tool_requirements: [],
    consumed_item_stacks: inputs,
    crafted_item_stacks: [output],
    actions_required: 1,
    is_passive: false,
    hide_without_required_knowledge: cheat,
    required_knowledges: cheat ? [12345] : [],
  })
  const [WILD, SEEDS, FERTILIZER, PLANT, FILAMENT, PRODUCTS, SIMPLE] = [
    3100101, 3100102, 3100103, 3100104, 3100105, 3100106, 3100107,
  ]
  tables.item_desc.push(
    item(WILD, 'Wild Fiberplant Seeds', 1, 'Filament Seeds'),
    item(SEEDS, 'Basic Wispweave Seeds', 1, 'Filament Seeds'),
    item(FERTILIZER, 'Basic Fertilizer', 1, 'Fertilizer'),
    item(PLANT, 'Basic Wispweave Plant', 1, 'Filament Plant'),
    item(FILAMENT, 'Rough Wispweave Filament', 1, 'Filament'),
    item(PRODUCTS, 'Basic Wispweave Products', 1, 'Wispweave Output', 3100108),
    item(SIMPLE, 'Simple Wispweave Seeds', 2, 'Filament Seeds')
  )
  tables.item_list_desc.push({
    id: 3100108,
    name: 'Basic Wispweave Plant Output',
    possibilities: [3, 2, 1, 1, 1].map((seeds, i) => ({
      probability: 0.2,
      items: [stack(SEEDS, seeds), stack(FILAMENT, 3 + i)],
    })),
  })
  const grow = (id: number, seedId: number) =>
    recipe(
      id,
      'Grow {0}',
      [stack(seedId, 1), stack(FERTILIZER, 1), stack(11007, 1)],
      stack(PLANT, 1),
      true
    )
  tables.crafting_recipe_desc.push(
    grow(310101, SEEDS),
    grow(310102, WILD),
    recipe(310103, 'Upgrade {0}', [stack(SIMPLE, 5), stack(3100001, 2)], stack(3100015, 1), false)
  )
  // Each seed's planting: fertilizer, water, 5 min, harvest
  for (const [n, seedId] of [WILD, SEEDS].entries()) {
    const at = 3100200 + n * 10
    const next = (placeable_id: number) => [{ probability: 1, placeable_id }]
    tables.placeable_placement_desc.push({
      id: at,
      placed_placeable_id: at + 1,
      input_item: stack(seedId, 5),
    })
    tables.placeable_interaction_desc.push(
      {
        id: at + 1,
        verb_phrase: 'Fertilizer',
        placeable_id: at + 1,
        consumed_item_stacks: [stack(FERTILIZER, 3)],
        output_item_stacks: [],
        on_destroy_outcomes: next(at + 2),
        on_destroy_yield: [],
      },
      {
        id: at + 2,
        verb_phrase: 'Water',
        placeable_id: at + 2,
        consumed_item_stacks: [stack(11007, 1)],
        output_item_stacks: [],
        on_destroy_outcomes: next(at + 3),
        on_destroy_yield: [stack(11006, 1)],
      },
      {
        id: at + 4,
        verb_phrase: 'Harvest',
        placeable_id: at + 4,
        consumed_item_stacks: [],
        output_item_stacks: [],
        on_destroy_outcomes: [],
        on_destroy_yield: [stack(PRODUCTS, 5)],
      }
    )
    tables.placeable_growth_desc.push({
      id: at + 3,
      placeable_id: at + 3,
      time: [300, 300],
      outcomes_v2: next(at + 4),
    })
  }
  return tables
}
