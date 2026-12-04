/**
 * How a farm multiplies seeds (decided 2026-12-03): plant every full batch,
 * replant the harvest, until there are enough. The plantings a crop takes
 * (100 Sturdy Wispweave Filament: 4) are plantings of the same farm, and
 * their seeds come back too. Pure, for the planner (production_planner,
 * PlanResult.farms).
 */

/**
 * A planting in the game: 5 seeds on Fertile Ground (with 3 fertilizer of the
 * tier and 1 Water Bucket). The import reads each crop's planting from the
 * game data (placeable_* tables) into its Grow recipe and its wait into
 * RecipeGraph.plantings; these are the same numbers (2026-12-03).
 */
export const SEEDS_PER_PLANTING = 5

/** Minutes a crop takes to grow once watered, by tier: for a snapshot made before the waits were read */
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

/**
 * Plants every full batch of `perPlanting` from `seeds` until there are
 * `needed` and `crops` plantings were done. Once the seeds are enough, a
 * cycle plants only the crop plantings still to do.
 */
function grow(
  seeds: number,
  needed: number,
  crops: number,
  multiplier: number,
  perPlanting: number
) {
  let plantings = 0
  let cycles = 0
  while (seeds < needed - EPSILON || plantings < crops) {
    const batches = Math.floor(seeds / perPlanting + EPSILON)
    if (!batches) break
    const planted = seeds < needed - EPSILON ? batches : Math.min(batches, crops - plantings)
    seeds += planted * perPlanting * (multiplier - 1)
    plantings += planted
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
 * shortcut: a wild planting gives the seeds of the crop's own (5 seeds → 5
 * Products in the game data, 2026-12-03); give it its own numbers if a patch
 * splits them. Its harvest of the crop is not counted.
 */
export function farmShape({
  needed,
  owned,
  crops = 0,
  multiplier,
  canUpgrade,
  maxCycles = Infinity,
  perPlanting = SEEDS_PER_PLANTING,
}: {
  /** Seeds to end with, for the ingredients that take them */
  needed: number
  owned: number
  /** Plantings the plan takes for the crop itself (its harvest); each gives its seeds back */
  crops?: number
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
      ...grow(owned + upgrade, needed, crops, multiplier, perPlanting),
    })
    // Cycles only go down as the start grows: the smallest start within the limit.
    // `high` does it all in one cycle: the crops' seeds, and the ingredients' kept aside
    let high = Math.max(0, needed + crops * perPlanting - owned)
    let low = Math.min(high, Math.max(0, perPlanting - owned))
    if (shapeOf(low).cycles <= maxCycles) return shapeOf(low)
    while (high - low > 1) {
      const mid = Math.floor((low + high) / 2)
      if (shapeOf(mid).cycles <= maxCycles) high = mid
      else low = mid
    }
    return shapeOf(high)
  }
  // The wild plantings only start the farm: the Steps plant the crop from its own seeds
  const shapeOf = (wild: number) => {
    const rest = grow(
      owned + wild * perPlanting * multiplier,
      needed,
      crops,
      multiplier,
      perPlanting
    )
    return {
      upgrade: 0,
      wild,
      plantings: wild + rest.plantings,
      cycles: (wild ? 1 : 0) + rest.cycles,
    }
  }
  let wild = owned >= perPlanting - EPSILON || (missing <= EPSILON && !crops) ? 0 : 1
  // The wild plantings are one wait: more of them cut the replanting
  while (
    shapeOf(wild).cycles > maxCycles &&
    wild * perPlanting * multiplier < needed + crops * perPlanting - owned
  )
    wild++
  return shapeOf(wild)
}
