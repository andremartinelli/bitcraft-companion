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
 * "Sementes e fazenda" (decided 2026-12-03): the seeds a plan takes and they
 * don't have, the ones an ingredient takes and the ones a crop's planting
 * takes, are multiplied on the farm, the way that takes the fewest berries,
 * or the plan makes them all by the Upgrade down to T1; and the longest the
 * farms may wait (none by default). Saved on change.
 */
export function IngredientSeeds({ value, waitHours }: { value: Mode; waitHours: number | null }) {
  return (
    <Stack gap="3" borderWidth="1px" rounded="l2" bg="bg" p="4" mb="6">
      <Heading as="h2" size="md">
        Sementes e fazenda
      </Heading>
      <Text textStyle="sm" color="fg.muted">
        Vale para toda semente que o plano usa e você não tem: as que uma receita consome (um
        Chemical Catalyst leva 10 sementes do seu tier) e as que se plantam para colher um item de
        planta (100 Sturdy Wispweave Filament são 4 plantios de 5 Infused Wispweave Seeds). O mais
        eficiente é começar com as que você tem, ou com um plantio (5 sementes) pelo Upgrade, e
        multiplicar na fazenda: cada plantio de 5 devolve ≈ 8 sementes junto com a colheita, e cada
        semente pelo Upgrade custa 2 fertilizantes e 5 sementes do tier de baixo. No T1, o 1º
        plantio é de sementes selvagens. As sementes ficam em &quot;Outras fontes&quot;, com os
        plantios e a espera; o 1º Upgrade e o fertilizante entram nas Etapas. Pelo Upgrade, o plano
        faz todas as que faltam.
      </Text>
      <SettingSelect
        label="Sementes que faltam"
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
