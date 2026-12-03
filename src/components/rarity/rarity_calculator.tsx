'use client'

import {
  Alert,
  Badge,
  Box,
  Button,
  Card,
  Field,
  Heading,
  HStack,
  List,
  NativeSelect,
  SimpleGrid,
  Spinner,
  Stack,
  Text,
  Wrap,
} from '@chakra-ui/react'
import { useState, useTransition, type ReactNode } from 'react'
import { createRarityPlan } from '@/app/(app)/rarity/actions'
import { ItemIcon } from '@/components/items/item_icon'
import { ChanceLines, RarityExplainer } from '@/components/rarity/rarity_explainer'
import { useUrlFilters } from '@/components/search/use_url_filters'
import { formatNumber } from '@/lib/format'
import { CHANCE_STEPS } from '@/services/rarity/batches'
import { rarityName } from '@/services/rarity/plan_state'
import type { RarityPage, RaritySubject } from '@/services/rarity/rarity_calculator'

type StrategyView = RarityPage['strategies'][number]
type Batch = StrategyView['batches'][number]

interface TierView {
  tier: number
  name: string
}

interface RarityCalculatorProps {
  /** What "Criar plano" makes: the piece, or the set */
  subject: RaritySubject
  /** The piece's name, or the set's ("Ferramentas T3") */
  name: string
  pieceCount: number
  /** The scrap they have, counted first */
  scrap: { name: string; quantity: number }[]
  chance: number
  target: number
  rarities: number[]
  tiers: TierView[]
  solventNames: Record<number, string>
  strategies: StrategyView[]
  /** The chance after each batch, in words */
  chanceLines: string[]
  /** A set's chance per piece, or null for a single piece */
  introPieceChance: string | null
  inventoryControls: ReactNode
}

/** "Sturdy" of "Sturdy Woven Shorts": the tier's material, enough beside its T */
const short = (name: string) => name.split(' ')[0]

/** "T1 8 Rough · T2 8 Simple": the counts above zero, by tier */
function byTier(tiers: TierView[], values: number[], prefix = '') {
  return tiers
    .map((tier, index) => ({ tier, value: values[index] }))
    .filter(({ value }) => value > 0)
    .map(({ tier, value }) => `${prefix}${formatNumber(value)} ${short(tier.name)}`)
    .join(' · ')
}

const minus = (a: number[], b: number[] | undefined) => a.map((value, i) => value - (b?.[i] ?? 0))

function BatchRow({
  batch,
  previous,
  index,
  tiers,
  solventIds,
  solventNames,
}: {
  batch: Batch
  previous: Batch | undefined
  index: number
  tiers: TierView[]
  solventIds: number[]
  solventNames: Record<number, string>
}) {
  const plus = previous ? '+' : ''
  const crafts = byTier(tiers, minus(batch.crafts, previous?.crafts), plus)
  const recrafts = byTier(tiers, minus(batch.recrafts, previous?.recrafts), plus)
  const scraps = minus(batch.scraps, previous?.scraps).reduce((a, b) => a + b, 0)
  const solvents = solventIds
    .map((id, i) => ({
      name: solventNames[id],
      n: batch.solvents[i] - (previous?.solvents[i] ?? 0),
    }))
    .filter(({ n }) => n > 0)
    .map(({ name, n }) => `${formatNumber(n)} ${name}`)
    .join(', ')
  return (
    <Box borderTopWidth={index ? '1px' : undefined} pt={index ? '2' : undefined}>
      <Text fontWeight="semibold" textStyle="sm">
        Lote {index + 1} · até {batch.chance}%
      </Text>
      <Text textStyle="sm">Fabricar: {crafts || 'nada a mais'}</Text>
      {recrafts && (
        <Text textStyle="sm">
          Recraft: até {recrafts}
          {solvents && ` (${solvents})`}
        </Text>
      )}
      {scraps > 0 && (
        <Text textStyle="sm" color="fg.muted">
          Scrap: até {plus}
          {formatNumber(scraps)} peças
        </Text>
      )}
    </Box>
  )
}

function StrategyColumn({
  view,
  tiers,
  solventNames,
  onCreate,
  creating,
  error,
}: {
  view: StrategyView
  tiers: TierView[]
  solventNames: Record<number, string>
  onCreate: () => void
  creating: boolean
  error: string | null
}) {
  const last = view.batches.at(-1)
  const round = (values: number[]) => values.map((v) => Math.round(v * 10) / 10)
  return (
    <Card.Root size="sm">
      <Card.Header>
        <Heading size="md">{view.label}</Heading>
        {view.badges.length > 0 && (
          <Wrap gap="1.5">
            {view.badges.map((badge) => (
              <Badge
                key={badge}
                colorPalette="green"
                title="Pelo menos 10% melhor que a outra estratégia, na chance escolhida"
              >
                {badge}
              </Badge>
            ))}
          </Wrap>
        )}
      </Card.Header>
      <Card.Body gap="3">
        {view.tooUnlikely ? (
          <Alert.Root status="warning">
            <Alert.Indicator />
            <Alert.Title>
              Improvável demais: mais de 1% das tentativas simuladas passam de 20.000 crafts e
              Recrafts. Tente a outra estratégia ou uma raridade menor.
            </Alert.Title>
          </Alert.Root>
        ) : (
          <>
            <Stack gap="2">
              {view.batches.map((batch, index) => (
                <BatchRow
                  key={batch.chance}
                  batch={batch}
                  previous={view.batches[index - 1]}
                  index={index}
                  tiers={tiers}
                  solventIds={view.solventIds}
                  solventNames={solventNames}
                />
              ))}
            </Stack>
            {view.average && (
              <Box borderTopWidth="1px" pt="2">
                <Text fontWeight="semibold" textStyle="sm">
                  Média
                </Text>
                <Text textStyle="sm">Fabricar: {byTier(tiers, round(view.average.crafts))}</Text>
                {byTier(tiers, round(view.average.recrafts)) && (
                  <Text textStyle="sm">Recraft: {byTier(tiers, round(view.average.recrafts))}</Text>
                )}
              </Box>
            )}
            {last && (
              <Box borderTopWidth="1px" pt="2">
                <Text fontWeight="semibold" textStyle="sm" mb="1">
                  Matéria-prima até {last.chance}%
                </Text>
                <Wrap gap="1.5">
                  {view.materials.map((material) => (
                    <HStack
                      key={material.itemId}
                      gap="1"
                      borderWidth="1px"
                      rounded="l2"
                      px="1.5"
                      py="0.5"
                      textStyle="xs"
                      title={
                        material.missing > 0
                          ? `Faltam ${formatNumber(Math.ceil(material.missing))}`
                          : 'Você já tem tudo'
                      }
                    >
                      <ItemIcon assetName={material.iconAssetName} size="4" />
                      <Text as="span">
                        {material.approximate ? '≈ ' : ''}
                        {formatNumber(Math.ceil(material.needed))} {material.name}
                      </Text>
                    </HStack>
                  ))}
                </Wrap>
              </Box>
            )}
            <Stack gap="1">
              <Button size="sm" onClick={onCreate} disabled={creating} alignSelf="start">
                {creating && <Spinner size="xs" />}
                Criar plano com o lote 1
              </Button>
              {error && (
                <Text textStyle="sm" color="fg.error">
                  {error}
                </Text>
              )}
            </Stack>
          </>
        )}
        <Box borderTopWidth="1px" pt="2">
          <Text fontWeight="semibold" textStyle="sm" mb="1">
            Como fazer
          </Text>
          <List.Root as="ol" textStyle="sm" ps="5" gap="1">
            {view.howTo.map((step) => (
              <List.Item key={step}>{step}</List.Item>
            ))}
          </List.Root>
        </Box>
      </Card.Body>
    </Card.Root>
  )
}

/**
 * The rarity, the chance (in the URL), the scrap counted, and the two
 * strategies side by side, each with its batches, average, raw materials,
 * "Criar plano" and how-to.
 */
export function RarityCalculator({
  subject,
  name,
  pieceCount,
  scrap,
  chance,
  target,
  rarities,
  tiers,
  solventNames,
  strategies,
  chanceLines,
  introPieceChance,
  inventoryControls,
}: RarityCalculatorProps) {
  const { update, pending } = useUrlFilters()
  const [creating, startCreating] = useTransition()
  const [errors, setErrors] = useState<Record<string, string | null>>({})
  const top = tiers.at(-1)!
  const set = pieceCount > 1

  const create = (strategy: StrategyView['strategy']) =>
    startCreating(async () => {
      const result = await createRarityPlan({ subject, rarity: target, strategy, chance })
      setErrors({ [strategy]: result.error })
    })

  return (
    <Stack gap="4">
      <HStack gap="4" wrap="wrap" align="end">
        <Heading size="lg">
          {name}{' '}
          <Text as="span" color="fg.muted">
            {set ? `${pieceCount} peças` : `T${top.tier}`}
          </Text>
        </Heading>
        <Field.Root width="auto">
          <Field.Label>Raridade</Field.Label>
          <NativeSelect.Root size="sm" width="auto">
            <NativeSelect.Field
              bg="bg"
              value={target}
              onChange={(event) => update({ rarity: event.currentTarget.value })}
            >
              {rarities.map((rarity) => (
                <option key={rarity} value={rarity}>
                  {rarityName(rarity)}
                </option>
              ))}
            </NativeSelect.Field>
            <NativeSelect.Indicator />
          </NativeSelect.Root>
        </Field.Root>
        <Field.Root width="auto">
          <Field.Label>Chance</Field.Label>
          <NativeSelect.Root size="sm" width="auto">
            <NativeSelect.Field
              bg="bg"
              value={chance}
              onChange={(event) => update({ chance: event.currentTarget.value })}
            >
              {CHANCE_STEPS.map((step) => (
                <option key={step} value={step}>
                  {step}%
                </option>
              ))}
            </NativeSelect.Field>
            <NativeSelect.Indicator />
          </NativeSelect.Root>
        </Field.Root>
        {pending && <Spinner size="sm" color="fg.muted" />}
      </HStack>
      <Text textStyle="sm" color="fg.muted">
        {set
          ? `Quanto fabricar para ter ${chance}% de chance de tirar as ${pieceCount} peças de ${name} em ${rarityName(target)}, todas elas.`
          : `Quanto fabricar para ter ${chance}% de chance de tirar pelo menos uma ${top.name} ${rarityName(target)}.`}{' '}
        {introPieceChance && `${introPieceChance} `}
        Cada lote leva a chance ao próximo degrau; o plano começa com o lote 1 e o botão &quot;Mais
        um lote&quot; do plano acrescenta o seguinte.{' '}
        {scrap.length
          ? `Considerando a sucata que você tem${set ? ', dividida igualmente entre as peças' : ''}: ${scrap
              .map((s) => `${formatNumber(s.quantity)} ${s.name}`)
              .join(', ')}.`
          : 'Você não tem sucata desses tiers no inventário.'}
      </Text>
      <ChanceLines lines={chanceLines} />
      <RarityExplainer />
      {inventoryControls}
      <SimpleGrid columns={{ base: 1, lg: 2 }} gap="4">
        {strategies.map((view) => (
          <StrategyColumn
            key={view.strategy}
            view={view}
            tiers={tiers}
            solventNames={solventNames}
            onCreate={() => create(view.strategy)}
            creating={creating}
            error={errors[view.strategy] ?? null}
          />
        ))}
      </SimpleGrid>
    </Stack>
  )
}
