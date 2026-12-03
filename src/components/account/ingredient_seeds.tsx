'use client'

import { Heading, HStack, NativeSelect, Stack, Text } from '@chakra-ui/react'
import { useOptimistic, useTransition } from 'react'
import { updateIngredientSeeds } from '@/app/(app)/account/actions'
import type { INGREDIENT_SEEDS_MODES } from '@/validators/user'

type Mode = (typeof INGREDIENT_SEEDS_MODES)[number]

const LABELS: Record<Mode, string> = {
  farm: 'Multiplicar na fazenda (fora do plano)',
  upgrade: 'Fazer pelo Upgrade (no plano)',
}

/**
 * "Sementes do Chemical Catalyst" (decided 2026-12-03): the seeds an
 * ingredient takes go to "Outras fontes", multiplied on the farm, or the plan
 * makes them by the Upgrade down to T1. Saved on change.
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
        O Chemical Catalyst leva 10 sementes do seu tier. Na fazenda, elas ficam em &quot;Outras
        fontes&quot;: faça poucas pelo Upgrade e plante e replante (cada planta devolve mais
        sementes do que levou). Pelo Upgrade, o plano faz todas elas, descendo até o T1.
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
