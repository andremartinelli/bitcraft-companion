import type { LadderRows } from '@/services/rarity/ladder'

/**
 * Woven Shorts from T1 to T4, as the game data has them (2026-12-03), with
 * made-up ids: per tier a real piece per rarity (no list) and a "box" per
 * Craft input rarity, whose list rolls the rarity. Scrap yields and Recraft
 * costs are the shorts' (Scrap 3/9/45/150, Recraft 9/15/45 + 1 solvent).
 */
export const RARITIES = ['Common', 'Uncommon', 'Rare', 'Epic'] as const
const UP = [0.3, 0.15, 0.075, 0.0375]
const SCRAP = [3, 9, 45, 150]
const RECRAFT = [9, 15, 45]
const NAMES = [
  'Rough Woven Shorts',
  'Simple Woven Shorts',
  'Sturdy Woven Shorts',
  'Fine Woven Shorts',
]
const SCRAP_ITEM = (tier: number) => 900 + tier
const SOLVENT = (tier: number) => 950 + tier

/** The real piece of a tier and rarity (tier from 1, rarity index from 0) */
export const piece = (tier: number, rarity: number) => tier * 100 + rarity
/** The box a Craft or Recraft from a piece of that rarity outputs */
const box = (tier: number, rarity: number) => tier * 100 + 50 + rarity

export function wovenShorts(topTier = 4): LadderRows {
  const items: LadderRows['items'] = []
  const recipes: LadderRows['recipes'] = []
  let recipeId = 1
  for (let tier = 1; tier <= topTier; tier++) {
    const name = NAMES[tier - 1]
    const cap = tier - 1
    for (let r = 0; r <= cap; r++) {
      items.push({ id: piece(tier, r), name, tier, rarity: RARITIES[r], list: null })
      recipes.push({
        id: recipeId++,
        verb: 'Scrap',
        inputs: [{ itemId: piece(tier, r), quantity: 1 }],
        outputs: [{ itemId: SCRAP_ITEM(tier), quantity: SCRAP[r] }],
      })
    }
    if (tier === 1) {
      recipes.push({
        id: recipeId++,
        verb: 'Craft',
        inputs: [{ itemId: 181, quantity: 4 }],
        outputs: [{ itemId: piece(1, 0), quantity: 1 }],
      })
      continue
    }
    // A Craft per input rarity (the previous tier's pieces), and a Recraft below the cap
    for (let r = 0; r <= cap; r++) {
      const roll =
        r < cap
          ? [
              { itemId: piece(tier, r), probability: 1 - UP[r] },
              { itemId: piece(tier, r + 1), probability: UP[r] },
            ]
          : [{ itemId: piece(tier, r), probability: 1 }]
      items.push({ id: box(tier, r), name, tier, rarity: RARITIES[r], list: roll })
      if (r <= cap - 1)
        recipes.push({
          id: recipeId++,
          verb: 'Craft',
          inputs: [
            { itemId: piece(tier - 1, r), quantity: 1 },
            { itemId: 400 + tier, quantity: 4 },
          ],
          outputs: [{ itemId: box(tier, r), quantity: 1 }],
        })
      if (r < cap)
        recipes.push({
          id: recipeId++,
          verb: 'Recraft',
          inputs: [
            { itemId: piece(tier, r), quantity: 1 },
            { itemId: SCRAP_ITEM(tier), quantity: RECRAFT[r] },
            { itemId: SOLVENT(tier), quantity: 1 },
          ],
          outputs: [{ itemId: box(tier, r), quantity: 1 }],
        })
    }
  }
  return {
    names: NAMES.slice(0, topTier).map((name, index) => ({ tier: index + 1, name })),
    items,
    recipes,
  }
}

export const scrapItem = SCRAP_ITEM
export const solvent = SOLVENT
