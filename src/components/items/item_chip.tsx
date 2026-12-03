'use client'

import { Badge, Box, Text } from '@chakra-ui/react'
import NextLink from 'next/link'
import { LuMapPin } from 'react-icons/lu'
import type { ReactNode } from 'react'
import { ItemIcon } from '@/components/items/item_icon'
import { formatNumber, rarityLabel } from '@/lib/format'

/** The rarities that show (Common shows nothing), each with its color */
const RARITY_COLORS: Record<string, string> = {
  Uncommon: 'green',
  Rare: 'blue',
  Epic: 'purple',
  Legendary: 'orange',
  Mythic: 'red',
}

export interface ChipItem {
  id: number
  name: string
  tier: number
  rarity: string | null
  iconAssetName: string | null
}

interface ItemChipProps {
  item: ChipItem
  /** "2×" before the name */
  quantity?: number | null
  /** In place of the quantity: "300/456" in the Steps */
  amount?: ReactNode
  /** Something the recipe produces: tinted with the accent color */
  output?: boolean
  /** They have all of it (the Steps): a green border */
  complete?: boolean
  /** BitJita's map with where the item is ("Onde encontrar"): a 📍 at the end, in a new tab */
  mapUrl?: string | null
}

function Chip({
  output,
  complete,
  children,
}: {
  output?: boolean
  complete?: boolean
  children: ReactNode
}) {
  return (
    <Box
      as="span"
      display="inline-flex"
      alignItems="center"
      gap="1.5"
      px="2"
      py="0.5"
      rounded="md"
      borderWidth="1px"
      borderColor={complete ? 'green.solid' : output ? 'colorPalette.muted' : 'border'}
      bg={output ? 'colorPalette.subtle' : 'bg'}
      textStyle="sm"
      lineHeight="short"
    >
      {children}
    </Box>
  )
}

/**
 * Link to an item page: "2× [icon] Rough Plank T1 Raro". With a place on
 * the map, a 📍 after it: a second link inside the same border, since a link
 * can't hold another.
 */
export function ItemChip({ item, quantity, amount, output, complete, mapUrl }: ItemChipProps) {
  const rarity = rarityLabel(item.rarity)
  const content = (
    <>
      {quantity !== undefined && quantity !== null && (
        <Text as="span" fontWeight="semibold" fontVariantNumeric="tabular-nums">
          {formatNumber(quantity)}×
        </Text>
      )}
      {amount}
      <ItemIcon assetName={item.iconAssetName} />
      <Text as="span" _hover={{ textDecoration: 'underline' }}>
        {item.name}
      </Text>
      {item.tier > 0 && (
        <Badge size="xs" variant="outline" colorPalette="gray">
          T{item.tier}
        </Badge>
      )}
      {rarity && (
        <Badge size="xs" colorPalette={RARITY_COLORS[item.rarity!] ?? 'gray'}>
          {rarity}
        </Badge>
      )}
    </>
  )
  if (!mapUrl) {
    return (
      <NextLink href={`/items/${item.id}`} className="item-chip">
        <Chip output={output} complete={complete}>
          {content}
        </Chip>
      </NextLink>
    )
  }
  return (
    // "item-chip > span" is the bordered chip, as above: a done step strikes it through
    <span className="item-chip">
      <Chip output={output} complete={complete}>
        <Box asChild display="inline-flex" alignItems="center" gap="1.5">
          <NextLink href={`/items/${item.id}`}>{content}</NextLink>
        </Box>
        <Box
          asChild
          display="inline-flex"
          alignItems="center"
          alignSelf="stretch"
          ps="1.5"
          borderStartWidth="1px"
          color="fg.muted"
          _hover={{ color: 'fg' }}
        >
          <a
            href={mapUrl}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`Onde encontrar ${item.name} no mapa da BitJita`}
            title="Onde encontrar (mapa da BitJita)"
          >
            <LuMapPin size="14" aria-hidden />
          </a>
        </Box>
      </Chip>
    </span>
  )
}

/** A name that is not an item page (a building): same look, no link */
export function StaticChip({ children, output }: { children: ReactNode; output?: boolean }) {
  return <Chip output={output}>{children}</Chip>
}
