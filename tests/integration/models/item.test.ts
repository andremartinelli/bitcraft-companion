import { NextRequest } from 'next/server'
import { beforeEach, describe, expect, test } from 'vitest'
import { GET } from '@/app/api/items/search/route'
import { bitjitaMapUrl } from '@/lib/bitjita_map'
import { db } from '@/lib/db'
import { createUser } from '@/services/auth/create_user'
import { createSessionToken, SESSION_COOKIE } from '@/services/auth/session_token'
import {
  consumingRecipes,
  findActiveItem,
  mapSources,
  producingRecipes,
  searchBuildings,
  searchItems,
} from '@/models/item'
import { importTables, withHunting, withResourceOrigins } from '../../helpers/game_data'

const itemByGameId = (gameId: number) =>
  db.item.findUniqueOrThrow({ where: { kind_gameId: { kind: 'item', gameId } } })

describe('items', () => {
  beforeEach(() => importTables())

  test('a producer through a random output, with its chance', async () => {
    const bark = await itemByGameId(1050)
    const producers = await producingRecipes(bark.id)

    expect(producers).toHaveLength(1)
    expect(producers[0].recipe.name).toBe('Split Rough Wood Trunk into Rough Wood Log Output')
    expect(producers[0].chance).toBe(0.25)
  })

  test('how to get an item and where it is used, buildings included', async () => {
    const plank = await itemByGameId(1030)

    const producers = await producingRecipes(plank.id)
    expect(producers.map((p) => [p.recipe.name, p.quantity, p.chance])).toEqual([
      ['Treat Rough Stripped Wood Into Rough Plank', 1, null],
    ])
    const consumers = (await consumingRecipes(plank.id)).map((r) => r.name)
    expect(consumers).toHaveLength(3)
    expect(consumers).toContain('Craft Simple Plank')
    expect(consumers).toContain('Starter House')
  })

  test("where an item is on BitJita's map: the resources and creatures that give it", async () => {
    await importTables(withHunting())
    const cargo = (gameId: number) =>
      db.item.findUniqueOrThrow({ where: { kind_gameId: { kind: 'cargo', gameId } } })

    // Resource 70 gives the trunk directly; resource 71 the log inside a random output
    expect(await mapSources((await cargo(1010)).id)).toEqual({ resources: [70], enemies: [] })
    expect(await mapSources((await itemByGameId(1010)).id)).toEqual({
      resources: [71],
      enemies: [],
    })
    // A creature is its enemy type
    expect(await mapSources((await cargo(4)).id)).toEqual({ resources: [], enemies: [7] })
    // Made by a recipe only: nothing on the map
    expect(await mapSources((await itemByGameId(1030)).id)).toEqual({ resources: [], enemies: [] })

    // A gathering that left the game, or one imported before the resource id was kept, marks nothing
    await db.extractionRecipe.updateMany({ where: { resourceId: 70 }, data: { resourceId: null } })
    await db.extractionRecipe.updateMany({
      where: { resourceId: 71 },
      data: { removedAt: new Date() },
    })
    expect(await mapSources((await cargo(1010)).id)).toEqual({ resources: [], enemies: [] })
    expect(await mapSources((await itemByGameId(1010)).id)).toEqual({ resources: [], enemies: [] })
  })

  test('a resource born from another also marks, on the map, what it is born from', async () => {
    await importTables(withResourceOrigins())

    // Smooth Gypsite: the Fine Gypsite Pit grows from the pit that depleted Garnet Sand may leave
    const gypsite = await mapSources((await itemByGameId(706688339)).id)
    expect(gypsite).toEqual({ resources: [93502474, 541862086, 1999373592], enemies: [] })
    expect(bitjitaMapUrl(gypsite, null)).toContain('res=93502474,541862086,1999373592')
    // A cycle ends: Exposed ← Cracked ← Hardened ← Exposed
    expect(await mapSources((await itemByGameId(1985074940)).id)).toEqual({
      resources: [716999604, 1688237161, 1772923809],
      enemies: [],
    })
  })

  test('an item that left the game has no page', async () => {
    const plank = await itemByGameId(1030)
    expect(await findActiveItem(plank.id)).not.toBeNull()

    await db.item.update({ where: { id: plank.id }, data: { removedAt: new Date() } })
    expect(await findActiveItem(plank.id)).toBeNull()
    expect((await searchItems('rough plank')).map((i) => i.id)).not.toContain(plank.id)
  })

  test('the search needs 2 letters and puts what is crafted first', async () => {
    expect(await searchItems('p')).toEqual([])

    // A recipe makes the first three (shorter names first); the others only
    // come from gathering, a random output or scrapping
    expect((await searchItems('rough')).map((i) => i.name)).toEqual([
      'Rough Plank',
      'Rough Stripped Wood',
      'Rough Wood Log Output',
      'Rough Wood Log',
      'Rough Tree Bark',
      'Rough Wood Trunk',
      'Rough Wood Scraps',
    ])
  })

  test('the picker finds buildings too', async () => {
    expect((await searchBuildings('house')).map((b) => b.name)).toEqual(['Starter House'])
    expect(await searchBuildings('h')).toEqual([])
  })

  test('GET /api/items/search answers items and buildings as JSON, with a session', async () => {
    const user = await createUser({ email: 'a@example.com', password: 'a-long-enough-password' })
    const token = await createSessionToken(user.id)
    const search = (query: string, cookie?: string) =>
      GET(
        new NextRequest(`http://localhost/api/items/search${query}`, {
          headers: cookie ? { cookie: `${SESSION_COOKIE}=${cookie}` } : {},
        })
      )

    const response = await search('?q=rough', token)
    const body = await response.json()
    expect(response.status).toBe(200)
    expect(body.items.map((i: { name: string }) => i.name)).toContain('Rough Plank')
    expect(body.buildings).toEqual([])
    expect(await (await search('', token)).json()).toEqual({ items: [], buildings: [] })

    // No session, or the account was deleted: 401
    expect((await search('?q=rough')).status).toBe(401)
    await db.user.delete({ where: { id: user.id } })
    expect((await search('?q=rough', token)).status).toBe(401)
  })
})
