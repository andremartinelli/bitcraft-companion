import { db } from '@/lib/db'
import { namesMatch, searchWords } from '@/lib/search'
import { buildLadder, type Ladder, type LadderRows } from '@/services/rarity/ladder'

/**
 * The rarity ladder of an equipment piece, read with its own small queries:
 * the recipe graph and its snapshot fold the item lists' chances into
 * expected yields, so they can't tell the rarities apart.
 */

const VERBS = ['Craft', 'Recraft', 'Scrap']
const MIN_QUERY = 2

/**
 * The piece's name at each tier: from the item, down through the Craft that
 * takes the same kind (tag) of piece of the tier below, to T1
 */
function familyNames(itemId: number) {
  return db.$queryRaw<{ name: string; tier: number }[]>`
    WITH RECURSIVE family(name, tier, tag) AS (
      SELECT name, tier, tag FROM items WHERE id = ${itemId} AND removed_at IS NULL
      UNION
      SELECT input.name, input.tier, input.tag
      FROM family f
      JOIN items output ON output.name = f.name AND output.tier = f.tier
        AND output.removed_at IS NULL
      JOIN recipe_outputs ro ON ro.item_id = output.id
      JOIN recipes r ON r.id = ro.recipe_id AND r.verb = 'Craft' AND r.removed_at IS NULL
      JOIN recipe_inputs ri ON ri.recipe_id = r.id
      JOIN items input ON input.id = ri.item_id AND input.tier = f.tier - 1
        AND input.tag IS NOT DISTINCT FROM f.tag AND input.removed_at IS NULL
    )
    SELECT name, tier FROM family ORDER BY tier, name`
}

/** Null when the item doesn't exist or has no rarity to roll */
export async function findLadder(itemId: number): Promise<Ladder | null> {
  const found = await familyNames(itemId)
  // One name per tier: data with two would be ambiguous, keep the first
  const names = found.filter((row, index) => found[index - 1]?.tier !== row.tier)
  if (names.length < 2) return null

  const ofFamily = { OR: names.map(({ name, tier }) => ({ name, tier })) }
  const io = { select: { itemId: true, quantity: true, item: { select: { name: true } } } }
  const [items, recipes] = await Promise.all([
    db.item.findMany({
      where: { removedAt: null, ...ofFamily },
      select: {
        id: true,
        name: true,
        tier: true,
        rarity: true,
        itemList: {
          select: {
            possibilities: { select: { probability: true, items: { select: { itemId: true } } } },
          },
        },
      },
    }),
    db.recipe.findMany({
      where: {
        removedAt: null,
        verb: { in: VERBS },
        OR: [
          { inputs: { some: { item: ofFamily } } },
          { outputs: { some: { item: ofFamily } } },
        ],
      },
      select: { id: true, verb: true, inputs: io, outputs: io },
    }),
  ])

  const rows: LadderRows = {
    names,
    items: items.map((item) => ({
      id: item.id,
      name: item.name,
      tier: item.tier,
      rarity: item.rarity,
      list: item.itemList
        ? item.itemList.possibilities.flatMap((p) =>
            p.items.map((entry) => ({ itemId: entry.itemId, probability: p.probability }))
          )
        : null,
    })),
    otherItems: recipes.flatMap((r) =>
      [...r.inputs, ...r.outputs].map((entry) => ({ id: entry.itemId, name: entry.item.name }))
    ),
    recipes: recipes.map((r) => ({
      id: r.id,
      verb: r.verb,
      inputs: r.inputs.map(({ itemId, quantity }) => ({ itemId, quantity })),
      outputs: r.outputs.map(({ itemId, quantity }) => ({ itemId, quantity })),
    })),
  }
  return buildLadder(rows)
}

export interface RarityItem {
  id: number
  name: string
  tier: number
  iconAssetName: string | null
}

/** The /rarity search: one item per piece and tier that has a Recraft, shorter names first */
export async function searchRarityItems(q: string | undefined, limit = 20): Promise<RarityItem[]> {
  const words = searchWords(q)
  if (!words.length || (q ?? '').trim().length < MIN_QUERY) return []
  return db.$queryRaw<RarityItem[]>`
    SELECT * FROM (
      SELECT DISTINCT ON (i.name, i.tier)
        i.id, i.name, i.tier, i.icon_asset_name AS "iconAssetName"
      FROM items i
      WHERE i.removed_at IS NULL AND ${namesMatch('i.name', words)} AND EXISTS (
        SELECT 1 FROM recipe_inputs ri JOIN recipes r ON r.id = ri.recipe_id
        WHERE ri.item_id = i.id AND r.verb = 'Recraft' AND r.removed_at IS NULL
      )
      ORDER BY i.name, i.tier, i.id
    ) pieces
    ORDER BY length(name), tier, name
    LIMIT ${limit}`
}

/** The item's piece has a Recraft at its tier: its page links to /rarity */
export async function hasRarity(itemId: number) {
  const rows = await db.$queryRaw<unknown[]>`
    SELECT 1 FROM items i
    JOIN items piece ON piece.name = i.name AND piece.tier = i.tier AND piece.removed_at IS NULL
    JOIN recipe_inputs ri ON ri.item_id = piece.id
    JOIN recipes r ON r.id = ri.recipe_id AND r.verb = 'Recraft' AND r.removed_at IS NULL
    WHERE i.id = ${itemId}
    LIMIT 1`
  return rows.length > 0
}
