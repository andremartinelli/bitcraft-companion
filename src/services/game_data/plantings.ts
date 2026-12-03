import type { RawRow } from '@/services/game_data/source'
import { GameDataFormatError, itemKey, type StackRow } from '@/services/game_data/transform'

/**
 * A crop as the game plants it (placeable_* tables): 5 seeds on Fertile
 * Ground, then each step until the harvest. In the data on 2026-12-03 every
 * crop takes 3 fertilizer and 1 Water Bucket (which gives an Empty Bucket
 * back), grows T1 5 min, T2 30 min, T3 1 h, T4 to T10 2 h once watered, and
 * the harvest gives 5 "Products" (an item list with the seeds and the crop).
 */
export interface PlantingRow {
  seed: StackRow
  /** What the steps before the harvest consume: fertilizer and Water Bucket */
  consumed: StackRow[]
  /** The growth, in minutes: the middle of the game's random range */
  growMinutes: number
  harvest: StackRow[]
}

const stack = (s: RawRow): StackRow => ({
  key: itemKey(s.item_type === 'Cargo' ? 'cargo' : 'item', s.item_id),
  quantity: s.quantity,
})

/**
 * Follows each placement (placeable_placement_desc) through its placeables:
 * an interaction (placeable_interaction_desc) consumes items and turns it
 * into the next one, a growth (placeable_growth_desc) waits `time` seconds,
 * a random time between time[0] and time[1] (get_duration in the server's
 * growth_timer.rs). Only chains with one way forward at each step that end
 * in a harvest: rice (treat or harvest, withered or not) and traps stay out.
 */
export function toPlantingRows(
  placements: RawRow[],
  interactions: RawRow[],
  growths: RawRow[]
): PlantingRow[] {
  const actionsOf = new Map<number, RawRow[]>()
  for (const raw of interactions) {
    actionsOf.set(raw.placeable_id, [...(actionsOf.get(raw.placeable_id) ?? []), raw])
  }
  const growthOf = new Map<number, RawRow>(growths.map((raw) => [raw.placeable_id, raw]))
  const only = (outcomes: RawRow[] | null | undefined) =>
    outcomes?.length === 1 && outcomes[0].probability >= 1 ? outcomes[0].placeable_id : null

  return placements.flatMap((raw) => {
    if (typeof raw.placed_placeable_id !== 'number' || !raw.input_item) {
      throw new GameDataFormatError(
        `placeable_placement_desc: linha sem placed_placeable_id ou input_item (${raw.id})`
      )
    }
    const consumed: StackRow[] = []
    let seconds = 0
    let placeable: number | null = raw.placed_placeable_id
    // A crop takes 4 steps; the bound only stops a loop in the data
    for (let step = 0; placeable && step < 10; step++) {
      const growth = growthOf.get(placeable)
      const actions = actionsOf.get(placeable) ?? []
      if (growth && !actions.length) {
        const [low = 0, high = low] = growth.time ?? []
        seconds += (low + high) / 2
        placeable = only(growth.outcomes_v2)
        continue
      }
      if (growth || actions.length !== 1) return []
      const [action] = actions
      consumed.push(...(action.consumed_item_stacks ?? []).map(stack))
      const next = only(action.on_destroy_outcomes)
      if (next) {
        placeable = next
        continue
      }
      const harvest = [...(action.on_destroy_yield ?? []), ...(action.output_item_stacks ?? [])]
      if (!harvest.length || !seconds || action.on_destroy_outcomes?.length) return []
      return [
        {
          seed: stack(raw.input_item),
          consumed,
          growMinutes: seconds / 60,
          harvest: harvest.map(stack),
        },
      ]
    }
    return []
  })
}
