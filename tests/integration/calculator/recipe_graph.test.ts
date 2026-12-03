import { gunzipSync, gzipSync } from 'node:zlib'
import { describe, expect, test } from 'vitest'
import { db } from '@/lib/db'
import {
  buildRecipeGraph,
  deserializeGraph,
  getRecipeGraph,
  loadGraphRows,
} from '@/services/calculator/recipe_graph'
import { fixtureTables, importTables } from '../../helpers/game_data'

describe('recipe graph', () => {
  test('the snapshot of the import is the graph the tables give', async () => {
    const { importId } = await importTables()

    const snapshot = await db.recipeGraphSnapshot.findUniqueOrThrow({ where: { importId } })
    expect(deserializeGraph(snapshot.data)).toEqual(buildRecipeGraph(await loadGraphRows(db)))
  })

  test('prices what a traveler sells for Hex Coin alone, by the cheapest offer', async () => {
    await importTables()
    const graph = buildRecipeGraph(await loadGraphRows(db))
    const id = async (gameId: number) =>
      (await db.item.findUniqueOrThrow({ where: { kind_gameId: { kind: 'item', gameId } } })).id

    expect(graph.hexCoinId).toBe(await id(1))
    // 10 for 20 (2 each) beats 1 for 3, even asking for a level and a quest
    expect(graph.purchases.get(await id(1020))).toEqual({
      traveler: 'Brico',
      quantity: 10,
      price: 20,
      skillName: 'Construction',
      minLevel: 20,
      needsQuest: true,
    })
    // Paid in planks too: no Hex Coin price
    expect(graph.purchases.has(await id(1060))).toBe(false)
  })

  test('a snapshot made before the prices still loads, without them', async () => {
    const { importId } = await importTables()
    const { data } = await db.recipeGraphSnapshot.findUniqueOrThrow({ where: { importId } })
    const old = JSON.parse(gunzipSync(data).toString('utf8'))
    delete old.purchases
    delete old.hexCoin
    delete old.plantings

    const graph = deserializeGraph(new Uint8Array(gzipSync(JSON.stringify(old))))
    expect([graph.purchases.size, graph.hexCoinId, graph.plantings.size]).toEqual([0, null, 0])
  })

  test("reads the crops' plantings from the game data into the snapshot", async () => {
    // The game data's Infused Wispweave: 5 Products from a planting, each ≈ 1.6 seeds
    const tables = fixtureTables()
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
    tables.item_desc.push(
      item(11007, 'Water Bucket', 'Water'),
      item(3100001, 'Infused Fertilizer', 'Fertilizer'),
      item(3100015, 'Infused Wispweave Seeds', 'Filament Seeds'),
      item(3100017, 'Sturdy Wispweave Filament', 'Filament'),
      item(3220023, 'Infused Wispweave Products', 'Wispweave Output', 3100009)
    )
    const stack = (item_id: number, quantity: number) => ({
      item_id,
      quantity,
      item_type: 'Item',
      durability: 0,
    })
    tables.item_list_desc.push({
      id: 3100009,
      name: 'Infused Wispweave Plant Output',
      possibilities: [3, 2, 1, 1, 1].map((seeds, i) => ({
        probability: 0.2,
        items: [stack(3100015, seeds), stack(3100017, 3 + i)],
      })),
    })
    const { importId } = await importTables(tables)

    const { data } = await db.recipeGraphSnapshot.findUniqueOrThrow({ where: { importId } })
    const seed = await db.item.findUniqueOrThrow({
      where: { kind_gameId: { kind: 'item', gameId: 3100015 } },
    })
    // The Basic Snap Trap of the fixtures gives nothing back: no planting
    const plantings = deserializeGraph(data).plantings
    expect([...plantings.keys()]).toEqual([seed.id])
    expect(plantings.get(seed.id)).toEqual({
      seeds: 5,
      fertilizer: 3,
      growMinutes: 60,
      multiplier: expect.closeTo(1.6),
    })
  })

  test('the graph is kept until the next import', async () => {
    await importTables()
    const first = await getRecipeGraph()
    expect(await getRecipeGraph()).toBe(first)

    await importTables()
    expect(await getRecipeGraph()).not.toBe(first)
  })

  test('without a snapshot, it is built from the tables', async () => {
    const { importId } = await importTables()
    await db.recipeGraphSnapshot.delete({ where: { importId } })
    // Another finished import, without a graph: as one made before the snapshots
    await db.gameDataImport.create({ data: { source: 'memory', finishedAt: new Date() } })

    const graph = await getRecipeGraph()
    expect(graph.recipes.size).toBeGreaterThan(0)
  })
})
