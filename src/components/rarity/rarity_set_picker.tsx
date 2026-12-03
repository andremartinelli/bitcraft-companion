'use client'

import { Field, HStack, NativeSelect, Spinner } from '@chakra-ui/react'
import { useRouter } from 'next/navigation'
import { useTransition } from 'react'

export interface RaritySetOption {
  /** "tools", or "metal:Plated" for a style of the metal set */
  value: string
  label: string
  tiers: { tier: number; label: string }[]
}

/**
 * "Planos rápidos": a whole set at a rarity (every tool of a tier, an armor
 * set). Picking the set and the tier opens it on /rarity.
 */
export function RaritySetPicker({
  options,
  current,
}: {
  options: RaritySetOption[]
  /** The set on the page, as in RaritySetOption.value, and its tier */
  current: { value: string; tier: number } | null
}) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const go = (value: string, tier?: number) => {
    const option = options.find((o) => o.value === value)
    if (!option) return
    const [set, style] = value.split(':')
    const chosen = option.tiers.find((t) => t.tier === tier) ?? option.tiers[0]
    const query = new URLSearchParams({ set, tier: String(chosen.tier) })
    if (style) query.set('style', style)
    startTransition(() => router.push(`/rarity?${query}`))
  }
  const selected = options.find((o) => o.value === current?.value)

  return (
    <HStack gap="3" wrap="wrap" align="end" mb="4">
      <Field.Root width="auto">
        <Field.Label>…ou um plano rápido</Field.Label>
        <NativeSelect.Root size="sm" width="auto">
          <NativeSelect.Field
            bg="bg"
            value={current?.value ?? ''}
            onChange={(event) => go(event.currentTarget.value, current?.tier)}
          >
            <option value="" disabled>
              Escolha um conjunto
            </option>
            {options.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </NativeSelect.Field>
          <NativeSelect.Indicator />
        </NativeSelect.Root>
      </Field.Root>
      {selected && (
        <Field.Root width="auto">
          <Field.Label>Tier</Field.Label>
          <NativeSelect.Root size="sm" width="auto">
            <NativeSelect.Field
              bg="bg"
              value={current!.tier}
              onChange={(event) => go(selected.value, Number(event.currentTarget.value))}
            >
              {selected.tiers.map((tier) => (
                <option key={tier.tier} value={tier.tier}>
                  {tier.label}
                </option>
              ))}
            </NativeSelect.Field>
            <NativeSelect.Indicator />
          </NativeSelect.Root>
        </Field.Root>
      )}
      {pending && <Spinner size="sm" color="fg.muted" />}
    </HStack>
  )
}
