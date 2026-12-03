import type { Metadata } from 'next'
import { NoCharacterNotice } from '@/components/game_players/no_character_notice'
import { SyncControls } from '@/components/inventory/sync_controls'
import { PageHeader } from '@/components/layout/page_header'
import { RarityCalculator } from '@/components/rarity/rarity_calculator'
import { RaritySearch } from '@/components/rarity/rarity_search'
import { requireUser } from '@/lib/session'
import { searchRarityItems } from '@/models/rarity_ladder'
import { inventoryFreshness } from '@/services/game_sync/stale_sync'
import { rarityPage } from '@/services/rarity/rarity_calculator'
import { DEFAULT_CHANCE, rarityQuerySchema } from '@/validators/rarity'
import { parseSearchParams, type SearchParams } from '@/validators/search_params'

export const metadata: Metadata = { title: 'Raridade' }

/**
 * GET /rarity?item=&rarity=&chance=: how much to make to get an equipment
 * piece at a rarity, with the chance chosen, under the two strategies, batch
 * by batch. The scrap the account's character and counted claims have counts
 * first. "Criar plano" makes a plan of a strategy's first batch.
 */
export default async function RarityPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>
}) {
  const user = await requireUser()
  const query = parseSearchParams(rarityQuerySchema, await searchParams)
  const chance = query.chance ?? DEFAULT_CHANCE
  const [items, page] = await Promise.all([
    searchRarityItems(query.q),
    // No rarity asked: the highest the item's tier allows
    query.item ? rarityPage(user.id, query.item, query.rarity ?? 0, chance) : null,
  ])
  const freshness = page ? await inventoryFreshness(page.scope.playerIds) : null

  return (
    <>
      <PageHeader
        title="Raridade"
        description="Quanto fabricar para tirar uma peça de equipamento numa raridade, com a chance que você escolher. A sorte nunca some: a chance vai até 99%."
      />
      <RaritySearch q={query.q ?? ''} items={items} />
      {query.item && !page && (
        <p>Esse item não tem raridade sorteada no craft. Busque uma peça de equipamento.</p>
      )}
      {page && (
        <RarityCalculator
          itemId={query.item!}
          chance={chance}
          target={page.target}
          rarities={page.ladder.targetRarities}
          tiers={page.ladder.tiers.map((tier, index) => ({
            tier: tier.tier,
            name: tier.name,
            scrapName: tier.scrapItemId ? page.ladder.itemNames[tier.scrapItemId] : null,
            scrap: page.startingScrap[index],
          }))}
          solventNames={page.ladder.itemNames}
          strategies={page.strategies}
          inventoryControls={
            // Keyed: a fragment from a server component reaches the client as a list
            <>
              {!page.scope.hasMine && <NoCharacterNotice key="no-character" />}
              {freshness?.hasPlayers && <SyncControls key="sync" stale={freshness.stale} />}
            </>
          }
        />
      )}
    </>
  )
}
