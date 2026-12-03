import type { Metadata } from 'next'
import { NoCharacterNotice } from '@/components/game_players/no_character_notice'
import { SyncControls } from '@/components/inventory/sync_controls'
import { PageHeader } from '@/components/layout/page_header'
import { RarityCalculator } from '@/components/rarity/rarity_calculator'
import { RaritySearch } from '@/components/rarity/rarity_search'
import { RaritySetPicker, type RaritySetOption } from '@/components/rarity/rarity_set_picker'
import { requireUser } from '@/lib/session'
import { searchRarityItems } from '@/models/rarity_ladder'
import { inventoryFreshness } from '@/services/game_sync/stale_sync'
import { METAL_STYLES, quickPlanCatalog } from '@/services/plans/quick_plans'
import { RARITY_SETS } from '@/services/rarity/plan_state'
import { rarityPage, type RaritySubject } from '@/services/rarity/rarity_calculator'
import { DEFAULT_CHANCE, rarityQuerySchema } from '@/validators/rarity'
import { parseSearchParams, type SearchParams } from '@/validators/search_params'

export const metadata: Metadata = { title: 'Raridade' }

/**
 * GET /rarity?item=&rarity=&chance=: how much to make to get an equipment
 * piece (or, with set=&tier=&style=, every piece of a quick plan) at a rarity, with the chance chosen, under the two strategies, batch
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
  const style = query.style ?? METAL_STYLES[0]
  const subject: RaritySubject | null =
    query.set && query.tier
      ? { set: { key: query.set, tier: query.tier, style } }
      : query.item
        ? { itemId: query.item }
        : null
  const [items, catalog, page] = await Promise.all([
    searchRarityItems(query.q),
    quickPlanCatalog(),
    // No rarity asked: the highest the item's tier allows
    subject ? rarityPage(user.id, subject, query.rarity ?? 0, chance) : null,
  ])
  // The sets and tools of "Planos rápidos", from T2: a T1 piece has no rarity
  const sets: RaritySetOption[] = catalog
    .filter((entry) => (RARITY_SETS as readonly string[]).includes(entry.key))
    .flatMap((entry) =>
      (entry.styles ?? [null]).map((s) => ({
        value: s ? `${entry.key}:${s}` : entry.key,
        label: s ? `${entry.label} · ${s}` : entry.label,
        tiers: entry.tiers.filter((t) => t.tier >= 2).map(({ tier, label }) => ({ tier, label })),
      }))
    )
    .filter((option) => option.tiers.length > 0)
  const freshness = page ? await inventoryFreshness(page.scope.playerIds) : null

  return (
    <>
      <PageHeader
        title="Raridade"
        description="Quanto fabricar para tirar uma peça de equipamento numa raridade, com a chance que você escolher. A sorte nunca some: a chance vai até 99%."
      />
      <RaritySearch q={query.q ?? ''} items={items} />
      <RaritySetPicker
        options={sets}
        current={
          subject && 'set' in subject
            ? {
                value: query.set === 'metal' ? `metal:${style}` : query.set!,
                tier: subject.set.tier,
              }
            : null
        }
      />
      {subject && !page && (
        <p>
          {'set' in subject
            ? 'Esse conjunto não tem raridade sorteada no craft nesse tier.'
            : 'Esse item não tem raridade sorteada no craft. Busque uma peça de equipamento.'}
        </p>
      )}
      {subject && page && (
        <RarityCalculator
          subject={subject}
          name={page.name}
          pieceCount={page.pieceCount}
          scrap={page.scrap}
          chance={chance}
          target={page.target}
          rarities={page.rarities}
          tiers={page.tiers}
          solventNames={page.itemNames}
          strategies={page.strategies}
          chanceLines={page.chanceLines}
          introPieceChance={page.introPieceChance}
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
