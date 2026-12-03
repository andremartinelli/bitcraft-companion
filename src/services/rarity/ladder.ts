/**
 * The "ladder" of an equipment piece: the same piece at each tier, from T1 to
 * the target, and what the game data says about its rarity. Pure: the rows
 * come from models/rarity_ladder.
 *
 * In the data, each rarity of a piece is its own item (a "real" piece, with
 * no item list). A Craft or a Recraft outputs a "box" item of the same name
 * whose list rolls the rarity: the input's, or one above it. Scrap turns a
 * real piece into the tier's scrap.
 */

export const RARITIES = ['Common', 'Uncommon', 'Rare', 'Epic', 'Legendary', 'Mythic'] as const

export const rarityIndex = (rarity: string | null) => RARITIES.indexOf(rarity as never)

export interface LadderRows {
  /** The piece's name at each tier, from models/rarity_ladder's walk down */
  names: { tier: number; name: string }[]
  /** Every item of those names: real pieces (list null) and boxes */
  items: {
    id: number
    name: string
    tier: number
    rarity: string | null
    list: { itemId: number; probability: number }[] | null
  }[]
  /** Names of the scrap and solvents their recipes take, for the page */
  otherItems?: { id: number; name: string }[]
  /** Their Craft, Recraft and Scrap recipes */
  recipes: {
    id: number
    verb: string
    inputs: { itemId: number; quantity: number }[]
    outputs: { itemId: number; quantity: number }[]
  }[]
}

export interface Recraft {
  /** Scrap of the tier it takes */
  scrap: number
  /** The other inputs: the tier's Reforging Solvent (2 for a Legendary) */
  solvents: { itemId: number; quantity: number }[]
  /** Chance of coming out one rarity above */
  up: number
}

export interface LadderTier {
  tier: number
  name: string
  /** The real piece of each rarity (index: RARITIES) */
  pieces: number[]
  /** The highest rarity the tier has */
  cap: number
  /** Chance a Craft from the previous tier's piece of each rarity comes out one above; [] at the bottom */
  craftUp: number[]
  scrapItemId: number | null
  /** Scrap a piece of each rarity gives */
  scrapYield: number[]
  /** Recraft of a piece of each rarity; null when there is none (at the cap) */
  recraft: (Recraft | null)[]
}

export interface Ladder {
  /** From the bottom (T1) to the target's tier */
  tiers: LadderTier[]
  /** Rarities the top tier's piece can be asked for: above Common, up to its cap */
  targetRarities: number[]
  /** Names of the pieces, scrap and solvents, by item id */
  itemNames: Record<number, string>
}

/** Chance the box's roll gives the piece of rarity `rarity`; 0 without a list */
function chanceOf(
  box: LadderRows['items'][number] | undefined,
  pieces: number[],
  rarity: number
): number {
  const id = pieces[rarity]
  if (!box?.list || id === undefined) return 0
  return box.list.filter((entry) => entry.itemId === id).reduce((sum, e) => sum + e.probability, 0)
}

/** Null when the piece has no rarity to roll (a single tier, or no rarity above Common) */
export function buildLadder(rows: LadderRows): Ladder | null {
  const names = [...rows.names].sort((a, b) => a.tier - b.tier)
  if (names.length < 2) return null
  const items = new Map(rows.items.map((item) => [item.id, item]))
  const usedAsInput = new Set(rows.recipes.flatMap((r) => r.inputs.map((i) => i.itemId)))

  const tiers = names.map(({ tier, name }): LadderTier => {
    const own = rows.items.filter((item) => item.name === name && item.tier === tier)
    const pieces: number[] = []
    // A real piece of each rarity; when two rows share one, the one recipes use
    for (const item of own.filter((i) => i.list === null)) {
      const rank = rarityIndex(item.rarity)
      if (rank < 0) continue
      if (
        pieces[rank] === undefined ||
        (usedAsInput.has(item.id) && !usedAsInput.has(pieces[rank]))
      )
        pieces[rank] = item.id
    }
    const cap = pieces.length - 1
    const rankOf = new Map(pieces.map((id, rank) => [id, rank]))
    const pieceInput = (recipe: LadderRows['recipes'][number]) =>
      recipe.inputs.find((input) => rankOf.has(input.itemId))

    const scrapYield = pieces.map(() => 0)
    let scrapItemId: number | null = null
    for (const recipe of rows.recipes.filter((r) => r.verb === 'Scrap')) {
      const input = pieceInput(recipe)
      if (!input || !recipe.outputs.length) continue
      scrapItemId = recipe.outputs[0].itemId
      scrapYield[rankOf.get(input.itemId)!] = recipe.outputs[0].quantity
    }

    const recraft: (Recraft | null)[] = pieces.map(() => null)
    for (const recipe of rows.recipes.filter((r) => r.verb === 'Recraft')) {
      const input = pieceInput(recipe)
      if (!input) continue
      const rank = rankOf.get(input.itemId)!
      const others = recipe.inputs.filter((i) => i !== input)
      const scrap = others.find((i) => i.itemId === scrapItemId)
      recraft[rank] = {
        scrap: scrap?.quantity ?? 0,
        solvents: others.filter((i) => i !== scrap),
        up: chanceOf(items.get(recipe.outputs[0]?.itemId), pieces, rank + 1),
      }
    }
    return { tier, name, pieces, cap, craftUp: [], scrapItemId, scrapYield, recraft }
  })

  // A Craft of tier t takes the previous tier's piece of rarity r and rolls r or r + 1
  for (let index = 1; index < tiers.length; index++) {
    const below = tiers[index - 1]
    const tier = tiers[index]
    tier.craftUp = below.pieces.map(() => 0)
    for (const recipe of rows.recipes.filter((r) => r.verb === 'Craft')) {
      const box = items.get(recipe.outputs[0]?.itemId)
      if (box?.name !== tier.name || box.tier !== tier.tier) continue
      const input = recipe.inputs.find((i) => below.pieces.includes(i.itemId))
      if (!input) continue
      const rank = below.pieces.indexOf(input.itemId)
      tier.craftUp[rank] = chanceOf(box, tier.pieces, rank + 1)
    }
  }

  const top = tiers[tiers.length - 1]
  const targetRarities = top.pieces.map((_, rank) => rank).filter((rank) => rank > 0)
  const itemNames = Object.fromEntries(
    [...rows.items, ...(rows.otherItems ?? [])].map((item) => [item.id, item.name])
  )
  return targetRarities.length ? { tiers, targetRarities, itemNames } : null
}
