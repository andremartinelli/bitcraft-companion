'use client'

import { Heading, HStack, NativeSelect, Stack, Text } from '@chakra-ui/react'
import { useOptimistic, useTransition } from 'react'
import { updateFarmWaitHours, updateIngredientSeeds } from '@/app/(app)/account/actions'
import { FARM_WAIT_HOURS, type INGREDIENT_SEEDS_MODES } from '@/validators/user'

type Mode = (typeof INGREDIENT_SEEDS_MODES)[number]

const MODES: Record<Mode, string> = {
  farm: 'Mais eficiente: multiplicar na fazenda',
  upgrade: 'Fazer todas pelo Upgrade',
}

/** "" is no limit */
const WAITS = [
  { value: '', label: 'Sem limite' },
  ...FARM_WAIT_HOURS.map((hours) => ({ value: String(hours), label: `${hours} h` })),
]

/** A labeled select that saves on change */
function SettingSelect({
  label,
  value,
  options,
  save,
}: {
  label: string
  value: string
  options: { value: string; label: string }[]
  save: (value: string) => Promise<void>
}) {
  const [, startTransition] = useTransition()
  const [shown, setShown] = useOptimistic(value)
  return (
    <HStack as="label" gap="2" textStyle="sm" wrap="wrap">
      <Text as="span" color="fg.muted">
        {label}
      </Text>
      <NativeSelect.Root size="xs" width="auto">
        <NativeSelect.Field
          value={shown}
          bg="bg"
          onChange={(event) => {
            const next = event.currentTarget.value
            startTransition(async () => {
              setShown(next)
              await save(next)
            })
          }}
        >
          {options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </NativeSelect.Field>
        <NativeSelect.Indicator />
      </NativeSelect.Root>
    </HStack>
  )
}

/**
 * "Sementes do Chemical Catalyst" (decided 2026-12-03): the seeds an
 * ingredient takes are multiplied on the farm, the way that takes the fewest
 * berries, or the plan makes them all by the Upgrade down to T1; and the
 * longest the farms may wait (none by default). Saved on change.
 */
export function IngredientSeeds({ value, waitHours }: { value: Mode; waitHours: number | null }) {
  return (
    <Stack gap="3" borderWidth="1px" rounded="l2" bg="bg" p="4" mb="6">
      <Heading as="h2" size="md">
        Sementes do Chemical Catalyst
      </Heading>
      <Text textStyle="sm" color="fg.muted">
        O Chemical Catalyst leva 10 sementes do seu tier. O mais eficiente é fazer só um plantio (5
        sementes) pelo Upgrade e multiplicar na fazenda: cada plantio de 5 devolve ≈ 8, e cada
        semente pelo Upgrade custa 2 fertilizantes e 5 sementes do tier de baixo. As sementes ficam
        em &quot;Outras fontes&quot;, com os plantios e a espera; o 1º Upgrade e o fertilizante
        entram nas Etapas. Pelo Upgrade, o plano faz todas elas.
      </Text>
      <SettingSelect
        label="Sementes que entram como ingrediente"
        value={value}
        options={Object.entries(MODES).map(([mode, label]) => ({ value: mode, label }))}
        save={(mode) => updateIngredientSeeds(mode)}
      />
      <Text textStyle="sm" color="fg.muted">
        As plantas crescem enquanto você faz outras coisas, então por padrão a espera não tem
        limite. Com um limite, a fazenda começa com mais sementes pelo Upgrade (mais berries, menos
        ciclos), contando a espera dos tiers de baixo.
      </Text>
      <SettingSelect
        label="Espera máxima da fazenda"
        value={waitHours === null ? '' : String(waitHours)}
        options={WAITS}
        save={(hours) => updateFarmWaitHours(hours === '' ? null : Number(hours))}
      />
    </Stack>
  )
}
