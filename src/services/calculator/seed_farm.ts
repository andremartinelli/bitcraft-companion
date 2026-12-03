/**
 * How a farm multiplies seeds (decided 2026-12-03, lavendell.town farming
 * guide): plant every full batch of 5, replant the harvest, until there are
 * enough. Pure, for the planner (production_planner, PlanResult.farms).
 */

/**
 * A planting in the game: 5 seeds on Fertile Ground, 3 fertilizer of the
 * tier and 1 Water Bucket (the bucket comes back). The Grow recipes of the
 * game data (1 seed + 1 fertilizer + 1 bucket) are developer-only.
 */
export const SEEDS_PER_PLANTING = 5
export const FERTILIZER_PER_PLANTING = 3

/**
 * Minutes a crop takes to grow once watered, by tier: T1 5 min, T2 30 min,
 * T3 1 h, T4 to T10 2 h (lavendell.town farming guide; T1 to T3 match what
 * the owner timed in the game, 2026-12-03)
 */
export const growMinutes = (tier: number) => [5, 30, 60][tier - 1] ?? 120

const EPSILON = 1e-9

export interface FarmShape {
  /** Seeds made by the Upgrade for the first planting */
  upgrade: number
  /** Plantings of wild seeds for the first planting (T1, no Upgrade) */
  wild: number
  /** Every planting of 5, the wild ones included */
  plantings: number
  /** Waits for the crops to grow */
  cycles: number
}

/** Plants every full batch of 5 from `seeds` until there are `needed` */
function grow(seeds: number, needed: number, multiplier: number) {
  let plantings = 0
  let cycles = 0
  while (seeds < needed - EPSILON) {
    const batches = Math.floor(seeds / SEEDS_PER_PLANTING + EPSILON)
    if (!batches) break
    seeds += batches * SEEDS_PER_PLANTING * (multiplier - 1)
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
 */
export function farmShape({
  needed,
  owned,
  multiplier,
  canUpgrade,
  maxCycles = Infinity,
}: {
  needed: number
  owned: number
  multiplier: number
  canUpgrade: boolean
  maxCycles?: number
}): FarmShape {
  const missing = Math.max(0, needed - owned)
  if (canUpgrade) {
    const shapeOf = (upgrade: number) => ({
      upgrade,
      wild: 0,
      ...grow(owned + upgrade, needed, multiplier),
    })
    // Cycles only go down as the start grows: the smallest start within the limit
    let low = Math.min(missing, Math.max(0, SEEDS_PER_PLANTING - owned))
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
    const rest = grow(owned + wild * SEEDS_PER_PLANTING * multiplier, needed, multiplier)
    return {
      upgrade: 0,
      wild,
      plantings: wild + rest.plantings,
      cycles: (wild ? 1 : 0) + rest.cycles,
    }
  }
  let wild = owned >= SEEDS_PER_PLANTING - EPSILON || missing <= EPSILON ? 0 : 1
  // The wild plantings are one wait: more of them cut the replanting
  while (shapeOf(wild).cycles > maxCycles && wild * SEEDS_PER_PLANTING * multiplier < missing)
    wild++
  return shapeOf(wild)
}
