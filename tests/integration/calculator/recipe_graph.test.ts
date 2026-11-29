import { gunzipSync, gzipSync } from 'node:zlib'
import { describe, expect, test } from 'vitest'
import { db } from '@/lib/db'
import {
  buildRecipeGraph,
  deserializeGraph,
  getRecipeGraph,
  loadGraphRows,
} from '@/services/calculator/recipe_graph'
import { importTables } from '../../helpers/game_data'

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

    const graph = deserializeGraph(new Uint8Array(gzipSync(JSON.stringify(old))))
    expect([graph.purchases.size, graph.hexCoinId]).toEqual([0, null])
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
