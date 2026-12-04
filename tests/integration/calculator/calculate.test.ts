import { beforeEach, describe, expect, test } from 'vitest'
import { db } from '@/lib/db'
import { calculate } from '@/services/calculator/calculate'
import { emptyState } from '@/services/calculator/state_params'
import { fixtureTables, importTables, withSecondStrippedWoodRecipe } from '../../helpers/game_data'
import { addBothPlayers, charactersOnly, syncBothPlayers } from '../../helpers/inventory'

const itemId = async (kind: 'item' | 'cargo', gameId: number) =>
  (await db.item.findUniqueOrThrow({ where: { kind_gameId: { kind, gameId } } })).id

describe('calculation as the page shows it', () => {
  beforeEach(() => importTables())

  test('starts empty', async () => {
    const panel = await calculate(emptyState(), charactersOnly([]))
    expect(panel.empty).toBe(true)
    expect(panel.inventory).toEqual({ available: false, syncedAt: null })
  })

  test('what to gather, then the steps in rounds, by profession', async () => {
    const plank = await itemId('item', 1030)
    const panel = await calculate(
      { ...emptyState(), targets: [{ itemId: plank, quantity: 10 }] },
      charactersOnly([])
    )

    // Round 1 gathers; nothing in stock, so the crafts (log, stripped wood,
    // plank) take rounds 2 to 4, each waiting
    expect(panel.materials.map((m) => [m.item.name, m.owned, m.needed, m.complete])).toEqual([
      ['Rough Wood Trunk', 0, 10, false],
    ])
    expect(panel.materialsDone).toBe(0)
    expect(panel.rounds.map((r) => r.round)).toEqual([2, 3, 4])
    // Forestry gathers the trunk and splits it; Carpentry does the rest
    expect(panel.materialGroups.map((g) => g.name)).toEqual(['Forestry'])
    expect(panel.rounds.map((r) => r.professions.map((p) => p.name))).toEqual([
      ['Forestry'],
      ['Carpentry'],
      ['Carpentry'],
    ])
    // "Por profissão": each profession's gathering and crafts, in round order
    expect(
      panel.professions.map((p) => [
        p.name,
        p.skill,
        p.entries.map(
          (e) => `R${e.round} ${e.kind === 'material' ? e.row.item.name : e.step.item.name}`
        ),
      ])
    ).toEqual([
      ['Carpentry', 'Carpentry', ['R3 Rough Stripped Wood', 'R4 Rough Plank']],
      ['Forestry', 'Forestry', ['R1 Rough Wood Trunk', 'R2 Rough Wood Log']],
    ])
    // Each card of a step: what they have of it / what it takes
    const card = (i: { have: number; need: number; item: { name: string } }) =>
      `${i.have}/${i.need} ${i.item.name}`
    expect(panel.rounds[0].steps[0].inputs.map(card)).toEqual(['0/10 Rough Wood Trunk'])
    const planks = panel.rounds.at(-1)!.steps[0]
    expect([planks.inputs.map(card), planks.have, planks.needed]).toEqual([
      ['0/20 Rough Stripped Wood'],
      0,
      10,
    ])
    // Nothing done yet: nothing to hide
    expect(panel.doneCount).toBe(0)
  })

  test("what is gathered links to BitJita's map, with the character of whoever looks", async () => {
    const plank = await itemId('item', 1030)
    const trunk = await itemId('cargo', 1010)
    const state = { ...emptyState(), targets: [{ itemId: plank, quantity: 10 }] }
    const marks = 'res=70'

    // Only the trunk comes from the world: the crafted items have no link
    const anonymous = await calculate(state, charactersOnly([]))
    expect(Object.keys(anonymous.mapUrls)).toEqual([String(trunk)])
    expect(anonymous.mapUrls[trunk]).toMatch(new RegExp(`^https://bitjita.com/map#l=.*&${marks}$`))

    // One they already have keeps its 📍: its card still shows in "Coletar"
    const owned = await calculate({ ...state, owned: { [trunk]: 10 } }, charactersOnly([]))
    expect(owned.mapUrls[trunk]).toBe(anonymous.mapUrls[trunk])

    const { userId } = await addBothPlayers()
    const mine = await calculate(state, charactersOnly([]), userId)
    expect(mine.mapUrls[trunk]).toMatch(
      new RegExp(`^https://bitjita.com/map#5/6400/8744&l=.*&${marks}&pid=100000000000000001$`)
    )
  })

  test('an item a later round takes as it is: "Faça só" where it is transformed, "Vai para" on its cards', async () => {
    const plank = await itemId('item', 1030)
    const stripped = await itemId('item', 1020)
    // 10 planks take 20 stripped wood (round 4); 5 more stay as they are, a target
    const panel = await calculate(
      {
        ...emptyState(),
        targets: [
          { itemId: plank, quantity: 10 },
          { itemId: stripped, quantity: 5 },
        ],
      },
      charactersOnly([])
    )

    const steps = panel.rounds.flatMap((r) => r.steps)
    const planks = steps.find((s) => s.itemId === plank)!
    expect(planks.keepLabel).toBe('Faça só 10 Rough Plank')
    const strippedStep = steps.find((s) => s.itemId === stripped)!
    const lines = (routes: (typeof strippedStep)['routes']) =>
      routes?.routes.map((r) =>
        r.stops.map((s) => ('item' in s ? `${s.amount} ${s.item.name}` : s.building)).join(' → ')
      )
    expect(lines(strippedStep.routes)).toEqual([
      '20 Rough Stripped Wood → 10 Rough Plank',
      '5 Rough Stripped Wood',
    ])
    expect(planks.inputs[0].routes).toBe(strippedStep.routes)
    // The trunk's routes go all the way: 1 trunk splits into 2 logs
    expect(lines(panel.materials[0].routes)).toEqual([
      '10 Rough Wood Trunk → 20 Rough Wood Log → 20 Rough Stripped Wood → 10 Rough Plank',
      '2.5 Rough Wood Trunk → 5 Rough Wood Log → 5 Rough Stripped Wood',
    ])
    // The plank is only kept as a target: no routes; nothing to keep where the stripped wood is made
    expect([planks.routes, strippedStep.keepLabel]).toEqual([null, null])
  })

  test('with enough for every step, nothing to keep', async () => {
    const plank = await itemId('item', 1030)
    const stripped = await itemId('item', 1020)
    const state = {
      ...emptyState(),
      targets: [
        { itemId: plank, quantity: 10 },
        { itemId: stripped, quantity: 5 },
      ],
    }
    const planksOf = async (owned: number) =>
      (await calculate({ ...state, owned: { [stripped]: owned } }, charactersOnly([]))).rounds
        .flatMap((r) => r.steps)
        .find((s) => s.itemId === plank)!.keepLabel
    // 20 for the planks + 5 kept: 24 is short, 25 covers both
    expect([await planksOf(24), await planksOf(25)]).toEqual(['Faça só 10 Rough Plank', null])
  })

  test('raw choices and owned quantities change the result', async () => {
    const plank = await itemId('item', 1030)
    const stripped = await itemId('item', 1020)
    const panel = await calculate(
      {
        ...emptyState(),
        targets: [{ itemId: plank, quantity: 10 }],
        choices: { [stripped]: 'raw' },
        owned: { [stripped]: 5 },
      },
      charactersOnly([])
    )

    const node = panel.trees[0].children[0]
    expect([node.fromOwned, node.ownedSource, node.reasonLabel]).toEqual([
      5,
      'manual',
      'tratado como matéria-prima',
    ])
    expect(panel.materials.map((m) => m.item.name)).toEqual(['Rough Stripped Wood'])
    // Stripped wood as raw material: no gathering gives it, so it leaves round 1
    expect(panel.materialGroups).toEqual([])
    expect(panel.otherSources?.entries.map((m) => m.item.name)).toEqual(['Rough Stripped Wood'])
  })

  test('"Outras fontes": the cheapest traveler, bought whole, and the Hex Coin in total', async () => {
    const plank = await itemId('item', 1030)
    const stripped = await itemId('item', 1020)
    const hexCoin = await itemId('item', 1)
    const state = {
      ...emptyState(),
      targets: [{ itemId: plank, quantity: 10 }],
      choices: { [stripped]: 'raw' as const },
      owned: { [stripped]: 5 },
    }

    // 15 of 20 stripped wood missing: 2 purchases of 10 at Brico (2 each beats Rumbagh's 3)
    const panel = await calculate(state, charactersOnly([]))
    const row = panel.otherSources!.entries[0]
    expect([row.cost, row.purchaseLabel]).toEqual([
      40,
      'Brico: 10 por 20 Hex Coin · exige Construction Nv 20 e missão → 40 Hex Coin',
    ])
    expect(panel.otherSources!.hexCoinLabel).toBe('40 Hex Coin para comprar')

    // The plan asks for Hex Coin itself: the total adds it, and its line goes with it,
    // even when a gathering gives some
    const tables = fixtureTables()
    tables.extraction_recipe_desc[0].extracted_item_stacks.push({
      item_stack: { item_id: 1, quantity: 1, item_type: 'Item', durability: 0 },
      probability: 0.1,
    })
    await importTables(tables)
    const withCoins = await calculate(
      { ...state, targets: [...state.targets, { itemId: hexCoin, quantity: 500 }] },
      charactersOnly([])
    )
    const coins = withCoins.otherSources!.entries.find((m) => m.itemId === hexCoin)!
    expect(coins.purchaseLabel).toBeNull()
    expect(withCoins.gathered.map((m) => m.itemId)).not.toContain(hexCoin)
    expect(withCoins.otherSources!.hexCoinLabel).toBe(
      'Total: 540 Hex Coin (40 para comprar + 500 do plano)'
    )
  })

  /*
   * With the group's inventory (claim chests not read): 68 Rough Plank,
   * 10 Rough Stripped Wood, 27 Rough Wood Log. A plank takes 2 stripped
   * wood; stripped wood takes 1 log.
   */

  test('once synced, the inventory fills "já tenho" by default', async () => {
    const { playerIds } = await syncBothPlayers()
    const plank = await itemId('item', 1030)
    const panel = await calculate(
      { ...emptyState(), targets: [{ itemId: plank, quantity: 10 }] },
      charactersOnly(playerIds)
    )

    expect(panel.inventory).toMatchObject({ available: true })
    expect([panel.trees[0].fromOwned, panel.trees[0].ownedSource]).toEqual([10, 'inventory'])
    // The card counts all they have, even more than the plan takes: 68/10
    const planks = panel.rounds.flatMap((r) => r.steps).find((s) => s.itemId === plank)!
    expect([planks.done, planks.have, planks.needed]).toEqual([true, 68, 10])
  })

  test('a value typed by hand wins, even 0; the rest comes from the inventory', async () => {
    const { playerIds } = await syncBothPlayers()
    const plank = await itemId('item', 1030)
    const stripped = await itemId('item', 1020)
    const panel = await calculate(
      {
        ...emptyState(),
        targets: [{ itemId: plank, quantity: 10 }],
        owned: { [plank]: 0, [stripped]: 3 },
      },
      charactersOnly(playerIds)
    )

    const node = panel.trees[0]
    expect([node.fromOwned, node.ownedSource]).toEqual([0, 'manual'])
    // 10 planks need 20 stripped wood: 3 typed by hand, 17 logs from the inventory
    const strippedNode = node.children[0]
    expect([strippedNode.fromOwned, strippedNode.ownedSource]).toEqual([3, 'manual'])
    expect([strippedNode.children[0].fromOwned, strippedNode.children[0].ownedSource]).toEqual([
      17,
      'inventory',
    ])
  })

  test('without characters read: only what was typed', async () => {
    const { playerIds } = await addBothPlayers()
    const plank = await itemId('item', 1030)
    const panel = await calculate(
      { ...emptyState(), targets: [{ itemId: plank, quantity: 10 }] },
      charactersOnly(playerIds)
    )

    expect(panel.inventory).toEqual({ available: false, syncedAt: null })
    expect([panel.trees[0].fromOwned, panel.trees[0].ownedSource]).toEqual([0, null])
  })

  test('"Coletar" says who has each raw material', async () => {
    const { playerIds } = await syncBothPlayers()
    const plank = await itemId('item', 1030)
    const log = await itemId('item', 1010)
    // 30 planks, ignoring the ones in stock: 60 stripped wood, 10 in stock; logs as raw material
    const panel = await calculate(
      {
        ...emptyState(),
        targets: [{ itemId: plank, quantity: 30 }],
        owned: { [plank]: 0 },
        choices: { [log]: 'raw' },
      },
      charactersOnly(playerIds)
    )

    const logs = panel.materials.find((m) => m.item.id === log)!
    expect(logs.holders.map((h) => h.owner)).toEqual(['Nimbus', 'Quartz'])
    // The planks' card of stripped wood: the 10 in stock of the 60 they take
    const steps = panel.rounds.flatMap((r) => r.steps)
    const planks = steps.find((s) => s.itemId === plank)!
    expect(planks.inputs.map((i) => [i.have, i.need])).toEqual([[10, 60]])
    const stripped = steps.find((s) => s.item.name === 'Rough Stripped Wood')!
    expect([stripped.have, stripped.needed]).toEqual([10, 60])
    // Each card knows where the item is, for its tooltip: the same for input and output
    const where = (holders: typeof stripped.holders) =>
      holders.map((h) => `${h.owner} ${h.quantity}: ${h.places.map((p) => p.name).join(', ')}`)
    expect(where(planks.inputs[0].holders)).toEqual(where(stripped.holders))
    expect(where(stripped.holders)).toEqual(['Nimbus 9: Mochila', "Quartz 1: Quartz's Cart (II)"])
  })

  test('a building: what it takes, then building it as the last round', async () => {
    const house = await db.recipe.findUniqueOrThrow({
      where: { kind_gameId: { kind: 'construction', gameId: 50 } },
    })
    const panel = await calculate(
      {
        ...emptyState(),
        buildings: [{ recipeId: house.id, quantity: 1 }],
      },
      charactersOnly([])
    )

    expect(panel.buildings.map((b) => [b.recipe.name, b.quantity, b.removed])).toEqual([
      ['Starter House', 1, false],
    ])
    expect(panel.buildRound?.round).toBe(panel.rounds.at(-1)!.round + 1)
    expect(panel.buildRound?.entries[0].inputs.map((i) => i.item.name)).toContain('Rough Plank')
  })
  test('"Esconder concluídos" counts the lines they have all of', async () => {
    const plank = await itemId('item', 1030)
    const stripped = await itemId('item', 1020)
    const panel = await calculate(
      {
        ...emptyState(),
        targets: [{ itemId: plank, quantity: 10 }],
        owned: { [stripped]: 20 },
      },
      charactersOnly([])
    )

    const done = [
      ...panel.materials.filter((m) => m.complete).map((m) => m.item.name),
      ...panel.rounds.flatMap((r) => r.steps.filter((s) => s.done).map((s) => s.item.name)),
    ]
    expect(done).toEqual(['Rough Stripped Wood'])
    expect(panel.doneCount).toBe(1)
  })

  test('"Trocar receita": a step made in more than one way lists them, the default first', async () => {
    await importTables(withSecondStrippedWoodRecipe())
    const plank = await itemId('item', 1030)
    const stripped = await itemId('item', 1020)
    const carve = await db.recipe.findUniqueOrThrow({
      where: { kind_gameId: { kind: 'crafting', gameId: 106 } },
    })
    const state = { ...emptyState(), targets: [{ itemId: plank, quantity: 10 }] }
    const stepOf = (panel: Awaited<ReturnType<typeof calculate>>, id: number) =>
      panel.rounds.flatMap((round) => round.steps).find((step) => step.itemId === id)!

    const panel = await calculate(state, charactersOnly([]))
    expect(
      stepOf(panel, stripped).recipes.map((r) => [
        r.inputsLabel,
        r.yieldLabel,
        r.whereLabel,
        r.isDefault,
        r.inUse,
      ])
    ).toEqual([
      ['1 Rough Wood Log', 'rende 1', 'Carpentry Station T1 · Nv 1 · 30 ações', true, true],
      ['3 Rough Wood Log', 'rende 2', 'Carpentry Station T1 · Nv 1 · 50 ações', false, false],
    ])
    // Made one way only: nothing to pick
    expect(stepOf(panel, plank).recipes).toEqual([])

    const carved = stepOf(
      await calculate({ ...state, choices: { [stripped]: carve.id } }, charactersOnly([])),
      stripped
    )
    expect(carved.recipes.map((r) => [r.isDefault, r.inUse])).toEqual([
      [true, false],
      [false, true],
    ])
    // 20 stripped wood, 2 a craft
    expect(carved.crafts).toBe(10)
  })
})
