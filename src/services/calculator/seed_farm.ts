/**
 * How a farm multiplies seeds (decided 2026-12-03): plant every full batch,
 * replant the harvest, until there are enough. Pure, for the planner
 * (production_planner, PlanResult.farms).
 */

/**
 * A planting in the game: 5 seeds on Fertile Ground, 3 fertilizer of the
 * tier and 1 Water Bucket (the bucket comes back). The import reads each
 * crop's numbers from the game data (placeable_* tables, RecipeGraph.plantings);
 * these are the same numbers (2026-12-03), only for a snapshot made before.
 * The Grow recipes of the game data (1 seed + 1 fertilizer + 1 bucket) are
 * developer-only.
 */
export const SEEDS_PER_PLANTING = 5
export const FERTILIZER_PER_PLANTING = 3

/** Minutes a crop takes to grow once watered, by tier: the game data's, as above */
export const growMinutes = (tier: number) => [5, 30, 60][tier - 1] ?? 120

const EPSILON = 1e-9

export interface FarmShape {
  /** Seeds made by the Upgrade for the first planting */
  upgrade: number
  /** Plantings of wild seeds for the first planting (T1, no Upgrade) */
  wild: number
  /** Every planting, the wild ones included */
  plantings: number
  /** Waits for the crops to grow */
  cycles: number
}

/** Plants every full batch of `perPlanting` from `seeds` until there are `needed` */
function grow(seeds: number, needed: number, multiplier: number, perPlanting: number) {
  let plantings = 0
  let cycles = 0
  while (seeds < needed - EPSILON) {
    const batches = Math.floor(seeds / perPlanting + EPSILON)
    if (!batches) break
    seeds += batches * perPlanting * (multiplier - 1)
    plantings += batches
    cycles++
  }
  return { plantings, cycles }
}

/**
 * The farm with the fewest berries that takes at most `maxCycles` waits.
 * Every seed by the Upgrade costs 2 fertilizer and 5 seeds of the tier below,
 * against ~2 berries a seed on the farm: so it starts from what they have, or
 * one planting (5 seeds), and only the wait limit makes it start with more.
 * Without an Upgrade (T1), the first plantings are of wild seeds, a wait each.
 * shortcut: a wild planting counts as one of the crop's own (5 seeds → 5
 * Products in the game data, 2026-12-03); give it its own numbers if a patch splits them.
 */
export function farmShape({
  needed,
  owned,
  multiplier,
  canUpgrade,
  maxCycles = Infinity,
  perPlanting = SEEDS_PER_PLANTING,
}: {
  needed: number
  owned: number
  multiplier: number
  canUpgrade: boolean
  maxCycles?: number
  /** Seeds a planting takes */
  perPlanting?: number
}): FarmShape {
  const missing = Math.max(0, needed - owned)
  if (canUpgrade) {
    const shapeOf = (upgrade: number) => ({
      upgrade,
      wild: 0,
      ...grow(owned + upgrade, needed, multiplier, perPlanting),
    })
    // Cycles only go down as the start grows: the smallest start within the limit
    let low = Math.min(missing, Math.max(0, perPlanting - owned))
    let high = missing
    if (shapeOf(low).cycles <= maxCycles) return shapeOf(low)
    while (high - low > 1) {
      const mid = Math.floor((low + high) / 2)
      if (shapeOf(mid).cycles <= maxCycles) high = mid
      else low = mid
    }
    return shapeOf(high)
  }
  const shapeOf = (wild: number) => {
    const rest = grow(owned + wild * perPlanting * multiplier, needed, multiplier, perPlanting)
    return {
      upgrade: 0,
      wild,
      plantings: wild + rest.plantings,
      cycles: (wild ? 1 : 0) + rest.cycles,
    }
  }
  let wild = owned >= perPlanting - EPSILON || missing <= EPSILON ? 0 : 1
  // The wild plantings are one wait: more of them cut the replanting
  while (shapeOf(wild).cycles > maxCycles && wild * perPlanting * multiplier < missing) wild++
  return shapeOf(wild)
}
