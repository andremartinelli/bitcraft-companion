import type { Ladder } from '@/services/rarity/ladder'

/**
 * Plays the game's rarity rolls many times (Monte Carlo) for a strategy, as a
 * player would at the bench. Pure and deterministic: a seeded RNG, so the
 * page and the action that creates the plan get the same numbers.
 *
 * Both strategies follow two rules:
 * - keep one piece, scrap the rest: at a tier, keep the best piece below the
 *   rarity needed there and scrap every other failure; when the scrap pays a
 *   Recraft of the kept piece, roll it; a better piece replaces it, and the
 *   old one goes to scrap;
 * - stop as soon as the target comes out.
 *
 * "final": every piece goes up to the target tier, whatever its rarity.
 * "ladder" (step by step): below the target, only pieces at the lowest of the
 * target rarity and the tier cap go up.
 *
 * The bench is worked top down: a Recraft at the highest tier that can pay
 * one, else a Craft from the highest tier with a piece ready to go up, else a
 * new bottom piece.
 */

export const STRATEGIES = ['final', 'ladder'] as const
export type Strategy = (typeof STRATEGIES)[number]

export interface SimulationInput {
  ladder: Ladder
  /** Rarity index of the target, at the ladder's top tier */
  target: number
  strategy: Strategy
  /** Scrap they already have, by tier index (missing: 0) */
  startingScrap: number[]
  /** At most; fewer once the runs spent the action budget (after MIN_RUNS) */
  runs: number
  seed: number
  /** Actions (Crafts and Recrafts) one run may take; past it, the run never finishes */
  maxActions?: number
}

/** What one run took, by tier index (bottom first) */
export interface RunResult {
  /** False when it went past the cap on actions: it fits no batch */
  finished: boolean
  crafts: number[]
  recrafts: number[]
  scraps: number[]
  /** Scrap the Recrafts spent */
  scrapSpent: number[]
  /** By solvent (index in `solventIds`) */
  solvents: number[]
}

export interface Simulation {
  runs: RunResult[]
  /** The solvents the Recrafts take, in the order of RunResult.solvents */
  solventIds: number[]
}

/** Actions one run may take: 20,000 crafts is no plan for a player */
export const MAX_ACTIONS = 20_000
/** The runs stop at the budget of actions, but never before this many */
export const MIN_RUNS = 1_000
export const ACTION_BUDGET = 4_000_000
/** More unfinished runs than this, and the strategy is too unlikely: 99% can't be planned */
export const MAX_UNFINISHED = 0.01

/** mulberry32: small, fast and good enough for dice */
export function seededRandom(seed: number) {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/**
 * Null when more than 1% of the runs need more than `maxActions`: too
 * unlikely to plan. Bounded: the runs stop once they spent ACTION_BUDGET
 * (after MIN_RUNS), so the page answers quickly; the seed keeps it the same.
 */
export function simulate(input: SimulationInput): Simulation | null {
  const { ladder, target, strategy, startingScrap, seed } = input
  const maxActions = input.maxActions ?? MAX_ACTIONS
  const tiers = ladder.tiers
  const top = tiers.length - 1
  const solventIds = [
    ...new Set(
      tiers.flatMap((t) => t.recraft.flatMap((r) => r?.solvents.map((s) => s.itemId) ?? []))
    ),
  ]
  const solventIndex = new Map(solventIds.map((id, index) => [id, index]))
  const needed = tiers.map((tier, index) =>
    index === top ? target : strategy === 'ladder' ? Math.min(target, tier.cap) : 0
  )
  const random = seededRandom(seed)
  const runs: RunResult[] = []
  let spent = 0
  let unfinished = 0

  for (let n = 0; n < input.runs && (n < MIN_RUNS || spent < ACTION_BUDGET); n++) {
    const result: RunResult = {
      finished: true,
      crafts: tiers.map(() => 0),
      recrafts: tiers.map(() => 0),
      scraps: tiers.map(() => 0),
      scrapSpent: tiers.map(() => 0),
      solvents: solventIds.map(() => 0),
    }
    const kept = tiers.map(() => -1)
    const scrap = tiers.map((_, index) => startingScrap[index] ?? 0)
    const ready: number[][] = tiers.map(() => [])

    const toScrap = (tier: number, rarity: number) => {
      result.scraps[tier]++
      scrap[tier] += tiers[tier].scrapYield[rarity] ?? 0
    }
    /** A piece came out at a tier: true when it is the target */
    const land = (tier: number, rarity: number) => {
      if (rarity >= needed[tier]) {
        if (tier === top) return true
        ready[tier].push(rarity)
        return false
      }
      const keptRarity = kept[tier]
      if (keptRarity < 0 || rarity > keptRarity) {
        if (keptRarity >= 0) toScrap(tier, keptRarity)
        kept[tier] = rarity
      } else toScrap(tier, rarity)
      return false
    }

    let done = false
    for (let actions = 0; !done; actions++) {
      if (actions >= maxActions) {
        result.finished = false
        break
      }
      spent++
      let acted = false
      for (let tier = top; tier >= 1 && !acted; tier--) {
        const keptRarity = kept[tier]
        const recraft = keptRarity >= 0 ? tiers[tier].recraft[keptRarity] : null
        if (recraft && scrap[tier] >= recraft.scrap) {
          scrap[tier] -= recraft.scrap
          result.scrapSpent[tier] += recraft.scrap
          result.recrafts[tier]++
          for (const s of recraft.solvents)
            result.solvents[solventIndex.get(s.itemId)!] += s.quantity
          kept[tier] = -1
          done = land(tier, random() < recraft.up ? keptRarity + 1 : keptRarity)
          acted = true
        } else if (ready[tier - 1].length) {
          const rarity = ready[tier - 1].pop()!
          result.crafts[tier]++
          const up = tiers[tier].craftUp[rarity] ?? 0
          done = land(tier, up > 0 && random() < up ? rarity + 1 : rarity)
          acted = true
        }
      }
      if (!acted) {
        result.crafts[0]++
        ready[0].push(0)
      }
    }
    runs.push(result)
    // Hopeless (Mythic step by step): stop as soon as over 1% of the runs, and over 10, failed
    if (!result.finished) unfinished++
    if (unfinished > MIN_RUNS * MAX_UNFINISHED && unfinished > runs.length * MAX_UNFINISHED)
      return null
  }
  return unfinished > runs.length * MAX_UNFINISHED ? null : { runs, solventIds }
}
