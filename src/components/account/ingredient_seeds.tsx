'use client'

import { Heading, HStack, NativeSelect, Stack, Text } from '@chakra-ui/react'
import { useOptimistic, useTransition } from 'react'
import { updateIngredientSeeds } from '@/app/(app)/account/actions'
import type { INGREDIENT_SEEDS_MODES } from '@/validators/user'

type Mode = (typeof INGREDIENT_SEEDS_MODES)[number]

const LABELS: Record<Mode, string> = {
  farm: 'Mais eficiente: multiplicar na fazenda',
  upgrade: 'Fazer todas pelo Upgrade',
}

/**
 * "Sementes do Chemical Catalyst" (decided 2026-12-03): the seeds an
 * ingredient takes are multiplied on the farm, the way that takes the fewest
 * berries, or the plan makes them all by the Upgrade down to T1. Saved on change.
 */
export function IngredientSeeds({ value }: { value: Mode }) {
  const [, startTransition] = useTransition()
  const [shown, setShown] = useOptimistic(value)
  return (
    <Stack gap="3" borderWidth="1px" rounded="l2" bg="bg" p="4" mb="6">
      <Heading as="h2" size="md">
        Sementes do Chemical Catalyst
      </Heading>
      <Text textStyle="sm" color="fg.muted">
        O Chemical Catalyst leva 10 sementes do seu tier. O mais eficiente é fazer só um plantio
        (5 sementes) pelo Upgrade e multiplicar na fazenda: cada plantio de 5 devolve ≈ 8, e
        cada semente pelo Upgrade custa 2 fertilizantes e 5 sementes do tier de baixo. As
        sementes ficam em &quot;Outras fontes&quot;, com os plantios e a espera; o 1º Upgrade e o
        fertilizante entram nas Etapas. Pelo Upgrade, o plano faz todas elas.
      </Text>
      <HStack as="label" gap="2" textStyle="sm">
        <Text as="span" color="fg.muted">
          Sementes que entram como ingrediente
        </Text>
        <NativeSelect.Root size="xs" width="auto">
          <NativeSelect.Field
            value={shown}
            bg="bg"
            onChange={(event) => {
              const mode = event.currentTarget.value as Mode
              startTransition(async () => {
                setShown(mode)
                await updateIngredientSeeds(mode)
              })
            }}
          >
            {Object.entries(LABELS).map(([mode, text]) => (
              <option key={mode} value={mode}>
                {text}
              </option>
            ))}
          </NativeSelect.Field>
          <NativeSelect.Indicator />
        </NativeSelect.Root>
      </HStack>
    </Stack>
  )
}
