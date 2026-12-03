'use client'

import { Badge, Button, HStack, Input, Spinner, Text, Wrap } from '@chakra-ui/react'
import NextLink from 'next/link'
import { ItemIcon } from '@/components/items/item_icon'
import { useUrlFilters } from '@/components/search/use_url_filters'
import type { RarityItem } from '@/models/rarity_ladder'

/** The search box of /rarity: equipment pieces (those with a Recraft), one per tier */
export function RaritySearch({ q, items }: { q: string; items: RarityItem[] }) {
  const { updateLater, pending } = useUrlFilters()
  return (
    <>
      <HStack mb="2" gap="2">
        <Input
          type="search"
          size="sm"
          maxW="md"
          bg="bg"
          defaultValue={q}
          placeholder="Peça de equipamento (ex.: woven shorts, pickaxe)"
          aria-label="Buscar peça"
          autoComplete="off"
          onChange={(event) => updateLater({ q: event.currentTarget.value.trim() })}
        />
        {pending && <Spinner size="sm" color="fg.muted" />}
      </HStack>
      {items.length > 0 && (
        <Wrap gap="1.5" mb="4">
          {items.map((item) => (
            <Button key={item.id} asChild size="xs" variant="outline" bg="bg">
              <NextLink href={`/rarity?item=${item.id}`}>
                <ItemIcon assetName={item.iconAssetName} size="4" />
                {item.name}
                <Badge size="xs" variant="outline">
                  T{item.tier}
                </Badge>
              </NextLink>
            </Button>
          ))}
        </Wrap>
      )}
      {q.length >= 2 && !items.length && (
        <Text color="fg.muted" mb="4">
          Nenhuma peça de equipamento encontrada.
        </Text>
      )}
    </>
  )
}
