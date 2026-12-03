import { bitjitaMapUrl } from '@/lib/bitjita_map'
import { accountPlayerEntityId } from '@/models/game_player'
import { mapSourcesByItem } from '@/models/item'
import { withInventory } from '@/services/calculator/inventory_owned'
import { plan, type CalculatorState } from '@/services/calculator/production_planner'
import { present } from '@/services/calculator/presenter'
import { planOptionsOf } from '@/models/user'
import { getRecipeGraph } from '@/services/calculator/recipe_graph'
import type { StockOwners } from '@/services/inventory/scope'

/**
 * A calculation as the page shows it: the recipe graph of the latest import,
 * "já tenho" filled from the inventory of the page's characters and claims
 * (services/inventory/scope), the plan and its presentation. The quick
 * calculator and the plans both use it, made the way the account looking
 * wants (models/user: the seeds an ingredient takes; without one, the
 * planner's defaults). Each raw material with a place on BitJita's map gets
 * its link, with the character of the account looking.
 */
export async function calculate(state: CalculatorState, owners: StockOwners, userId?: number) {
  const [graph, { planState, sources, totals, holders, inventory }, options, player] =
    await Promise.all([
      getRecipeGraph(),
      withInventory(state, owners),
      userId === undefined ? {} : planOptionsOf(userId),
      userId === undefined ? null : accountPlayerEntityId(userId),
    ])
  const result = plan(graph, planState, options)
  const places = await mapSourcesByItem(result.materials.map((m) => m.itemId))
  const mapUrls: Record<number, string> = {}
  for (const [itemId, marks] of places) {
    const url = bitjitaMapUrl(marks, player)
    if (url) mapUrls[itemId] = url
  }
  return present(graph, state, result, {
    sources,
    inventoryTotals: totals,
    holders,
    inventory,
    mapUrls,
  })
}
