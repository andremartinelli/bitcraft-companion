'use client'

import {
  Alert,
  Box,
  Button,
  Flex,
  Heading,
  HStack,
  NativeSelect,
  Portal,
  Stack,
  Text,
  Tooltip,
} from '@chakra-ui/react'
import { createContext, Fragment, use, useState, useSyncExternalStore, type ReactNode } from 'react'
import { LuCircleCheck } from 'react-icons/lu'
import { RecipePicker } from '@/components/calculator/recipe_picker'
import { ItemChip, StaticChip, type ChipItem } from '@/components/items/item_chip'
import { ItemIcon } from '@/components/items/item_icon'
import { EmptyNotice } from '@/components/layout/empty_notice'
import { OtherStepsSelect } from '@/components/calculator/other_steps_select'
import { CommitInput } from '@/components/ui/commit_input'
import { DetailsSummary as Summary, RememberedDetails } from '@/components/ui/remembered_details'
import { formatNumber } from '@/lib/format'
import type { RungView } from '@/services/rarity/rung_view'
import type { CalculatorPanel, PresentedNode } from '@/services/calculator/presenter'
import {
  haveTone,
  isOtherProfession,
  mineFirst,
  PLANT_VERB,
  PLANTING_PLACE,
  type OtherStepsMode,
  type StepsSetting,
} from '@/services/calculator/steps_view'

type Round = CalculatorPanel['rounds'][number]
type Step = Round['steps'][number]
type Material = CalculatorPanel['materials'][number]
type Build = NonNullable<CalculatorPanel['buildRound']>['entries'][number]
type Input = Step['inputs'][number]
type Holder = Step['holders'][number]
type Routes = Step['routes']
type ProfessionSteps = CalculatorPanel['professions'][number]

/** "Concluídos: Colapsar": finished boxes start closed (remembered apart) */
const CollapseDone = createContext(false)

/** BitJita's map of each item that has a place on it, by item id: the 📍 on its cards */
const MapUrls = createContext<Record<number, string>>({})

interface ResultProps {
  panel: CalculatorPanel
  /** Where the open rounds are remembered: "/calculator", "/plans/3" */
  storageKey: string
  onChoice: (itemId: number, value: string) => void
  onOwned: (itemId: number, value: string) => void
  /** "Minhas profissões" and what to do with the other professions' steps */
  stepsSetting: StepsSetting
  /** In a plan: "Etapas de outras profissões" for this account, in this plan */
  saveOtherSteps?: (mode: OtherStepsMode) => Promise<void>
  /** A rarity plan's Steps by rung (computed on the server: the grouping imports the database), which add "Por degrau", the default view */
  byRung?: RungView
}

function Hint({ children }: { children: ReactNode }) {
  return (
    <Text textStyle="sm" color="fg.muted">
      {children}
    </Text>
  )
}

/** One line of a round: the cards, then what to know about them */
function Row({ done, children }: { done?: boolean; children: ReactNode }) {
  return (
    <Flex
      as="li"
      data-done={done ? '' : undefined}
      gap="2"
      wrap="wrap"
      align="center"
      textStyle="sm"
      py="1.5"
      borderTopWidth="1px"
      color={done ? 'fg.muted' : undefined}
      textDecoration={done ? 'line-through' : undefined}
      px="2"
      // A card is its own box: the line's strike would stop at its edge
      css={{ '&[data-done] .item-chip > span': { textDecoration: 'line-through' } }}
    >
      {children}
    </Flex>
  )
}

function Ready({ children }: { children: ReactNode }) {
  return (
    <HStack as="span" gap="1" color="green.fg" fontWeight="medium" textDecoration="none">
      <LuCircleCheck aria-hidden />
      {children}
    </HStack>
  )
}

const Muted = ({ children, title }: { children: ReactNode; title?: string }) => (
  <Text as="span" color="fg.muted" title={title}>
    {children}
  </Text>
)

const TONE_COLORS = { red: 'red.fg', yellow: 'yellow.fg', green: 'green.fg' } as const

/** "300/456" inside a card: what they have, colored by how much of it, over what it takes */
function HaveNeed({
  have,
  need,
  approximate,
}: {
  have: number
  need: number
  approximate?: boolean
}) {
  return (
    <Text as="span" fontWeight="semibold" fontVariantNumeric="tabular-nums">
      {approximate ? '≈ ' : ''}
      <Text as="span" color={TONE_COLORS[haveTone(have, need)]}>
        {formatNumber(have)}
      </Text>
      /{formatNumber(need)}
    </Text>
  )
}

/**
 * A card of the Steps: "300/456 [icon] Item", with a green border once they
 * have all of it, and a 📍 to BitJita's map when the item has a place on it
 */
function StepChip({
  item,
  have,
  need,
  approximate,
}: {
  item: ChipItem
  have: number
  need: number
  approximate?: boolean
}) {
  return (
    <ItemChip
      item={item}
      complete={haveTone(have, need) === 'green'}
      amount={<HaveNeed have={have} need={need} approximate={approximate} />}
      mapUrl={use(MapUrls)[item.id]}
    />
  )
}

const TipTitle = ({ children }: { children: ReactNode }) => (
  <Text textStyle="xs" opacity="0.7" textTransform="uppercase" letterSpacing="wide">
    {children}
  </Text>
)

/**
 * "≈ 15 [icon] Basic Berry → 20 [icon] Basic Fertilizer → 1× Kiln": a line
 * breaks only between two stops, never inside a name; one stop alone is the item
 * kept as the plan's target
 */
function RouteLine({ route }: { route: NonNullable<Routes>['routes'][number] }) {
  const approx = route.approximate ? '≈ ' : ''
  return (
    // A bullet marks where each route starts; a broken line goes on indented after it
    <HStack align="start" gap="1.5">
      <Text as="span" aria-hidden>
        •
      </Text>
      <Flex wrap="wrap" columnGap="1.5" align="center">
        {route.stops.map((stop, index) => (
          <HStack key={index} gap="1" whiteSpace="nowrap">
            {index > 0 && <Text as="span">→</Text>}
            <Text as="span" fontWeight="semibold" fontVariantNumeric="tabular-nums">
              {approx}
              {formatNumber(stop.amount)}
              {'building' in stop && '×'}
            </Text>
            {'item' in stop && <ItemIcon assetName={stop.item.iconAssetName} size="4" />}
            <Text as="span">{'item' in stop ? stop.item.name : stop.building}</Text>
          </HStack>
        ))}
        {route.stops.length === 1 && (
          <Text as="span" whiteSpace="nowrap">
            → alvo do plano
          </Text>
        )}
      </Flex>
    </HStack>
  )
}

/**
 * A card's tooltip, on hover or focus: each route of the item to the plan's
 * target ("Vai para"), and where they keep it: each owner (a character or a
 * claim) and each of its places, a chest by its name. A seed the harvest gives
 * back also says so, and how to get the first ones ("Semente"); a seed
 * multiplied on the farm, how and how many plantings. As wide as its
 * longest line, up to the screen's width.
 */
function CardTip({
  holders,
  routes,
  seedLines,
  children,
}: {
  holders: Holder[]
  routes: Routes
  seedLines?: string[] | null
  children: ReactNode
}) {
  if (!holders.length && !routes && !seedLines) return children
  return (
    <Tooltip.Root openDelay={150} closeDelay={50} lazyMount unmountOnExit>
      <Tooltip.Trigger asChild>
        <span>{children}</span>
      </Tooltip.Trigger>
      <Portal>
        <Tooltip.Positioner>
          <Tooltip.Content maxW="calc(100vw - 2rem)">
            <Tooltip.Arrow>
              <Tooltip.ArrowTip />
            </Tooltip.Arrow>
            <Stack gap="2" py="0.5">
              {seedLines && (
                <Box>
                  <TipTitle>Semente</TipTitle>
                  {seedLines.map((line) => (
                    <Text key={line}>{line}</Text>
                  ))}
                </Box>
              )}
              {routes && (
                <Stack gap="0.5">
                  <TipTitle>
                    Vai para · {routes.approximate ? '≈ ' : ''}
                    {formatNumber(routes.total)}
                  </TipTitle>
                  {routes.routes.map((route, index) => (
                    <RouteLine key={index} route={route} />
                  ))}
                  {routes.more > 0 && (
                    <Text opacity="0.7">
                      + {formatNumber(routes.more)}{' '}
                      {routes.more === 1 ? 'outro caminho' : 'outros caminhos'}
                    </Text>
                  )}
                </Stack>
              )}
              {holders.length > 0 && (
                <Stack gap="1.5">
                  <TipTitle>Onde está</TipTitle>
                  {holders.map((holder) => (
                    <Box key={holder.owner}>
                      <Text fontWeight="semibold">
                        {holder.owner} · {formatNumber(holder.quantity)}
                      </Text>
                      {holder.places.map((place) => (
                        <Text key={place.name} ps="3">
                          {place.name}: {formatNumber(place.quantity)}
                        </Text>
                      ))}
                    </Box>
                  ))}
                </Stack>
              )}
            </Stack>
          </Tooltip.Content>
        </Tooltip.Positioner>
      </Portal>
    </Tooltip.Root>
  )
}

/**
 * "[300/456 Unfired Brick] + [32/32 Water Bucket] → [0/160 Sturdy Brick]":
 * what the crafts take, then what they make (the output, passed as children)
 */
function Flow({
  inputs,
  approximate,
  children,
}: {
  inputs: Input[]
  approximate?: boolean
  children: ReactNode
}) {
  return (
    <>
      {inputs.map((input, index) => (
        <Fragment key={`${input.item.id}:${index}`}>
          {index > 0 && <Muted>+</Muted>}
          <CardTip holders={input.holders} routes={input.routes} seedLines={input.seedLines}>
            <StepChip
              item={input.item}
              have={input.have}
              need={input.need}
              approximate={approximate}
            />
          </CardTip>
        </Fragment>
      ))}
      {inputs.length > 0 && <Muted>→</Muted>}
      {children}
    </>
  )
}

/** "⚠️ Faça só 10 Rough Plank": one line below the cards */
const KeepWarning = ({ label }: { label: string | null }) =>
  label && (
    <Text as="span" flexBasis="full" color="orange.fg">
      ⚠️ {label}
    </Text>
  )

/** Where a step is done: station (or tool) and level; the recipe's name in the tooltip */
function StepWhere({ step }: { step: Step }) {
  const recipe = step.recipe
  const where = step.where
  return (
    <>
      {recipe && where && (
        <Muted title={recipe.name}>
          {'· '}
          {where.place ?? 'sem estação'}
          {where.level ? ` · Nv ${where.level}` : ''}
        </Muted>
      )}
    </>
  )
}

function MaterialRow({ row }: { row: Material }) {
  return (
    <Row done={row.complete}>
      <CardTip holders={row.holders} routes={row.routes} seedLines={row.seedLines}>
        <StepChip item={row.item} have={row.have} need={row.needed} approximate={row.approximate} />
      </CardTip>
      {!row.complete ? (
        <Text as="span" color="orange.fg">
          faltam {row.approximate ? '≈ ' : ''}
          {formatNumber(row.missing)}
        </Text>
      ) : null}
      {!row.complete && row.purchaseLabel && <Muted>{row.purchaseLabel}</Muted>}
    </Row>
  )
}

function StepRow({ step, onChoice }: { step: Step; onChoice: ResultProps['onChoice'] }) {
  const output = (
    <CardTip holders={step.holders} routes={step.routes}>
      <StepChip
        item={step.item}
        have={step.have}
        need={step.needed}
        approximate={step.approximate}
      />
    </CardTip>
  )
  return (
    <Row done={step.done}>
      {step.done ? (
        output
      ) : (
        <Flow inputs={step.inputs} approximate={step.approximate}>
          {output}
        </Flow>
      )}
      {step.recipes.length > 0 && <RecipePicker step={step} onChoice={onChoice} />}
      <StepWhere step={step} />
      {step.done ? null : step.ready ? (
        <Ready>pronto para fazer</Ready>
      ) : (
        step.wholeReadyCrafts > 0 && (
          <Muted>
            {formatNumber(step.wholeReadyCrafts)} de {formatNumber(step.wholeCrafts)} já dá para
            fazer
          </Muted>
        )
      )}
      <KeepWarning label={step.keepLabel} />
    </Row>
  )
}

function BuildRow({ build }: { build: Build }) {
  const recipe = build.recipe
  return (
    <Row>
      <Flow inputs={build.inputs}>
        <StaticChip>
          <Text as="span" fontWeight="semibold" fontVariantNumeric="tabular-nums">
            {formatNumber(build.quantity)}×
          </Text>
          {recipe.name}
        </StaticChip>
      </Flow>
      <Muted>
        {'· '}
        {recipe.skillName ?? 'Construção'}
        {recipe.skillLevel ? ` Nv ${recipe.skillLevel}` : ''}
        {recipe.toolName ? ` · ${recipe.toolName} T${recipe.toolTier}` : ''}
      </Muted>
      {build.ready && <Ready>pronto para construir</Ready>}
      <KeepWarning label={build.keepLabel} />
    </Row>
  )
}

function RoundBox({
  title,
  count,
  rememberKey,
  complete,
  collapsed = false,
  children,
}: {
  title: string
  count: string
  rememberKey: string
  complete: boolean
  /** Another profession's, with "Colapsar": starts closed (remembered apart) */
  collapsed?: boolean
  children: ReactNode
}) {
  const closed = collapsed || (use(CollapseDone) && complete)
  return (
    <RememberedDetails
      key={String(closed)}
      rememberKey={closed ? `${rememberKey}:closed` : rememberKey}
      defaultOpen={!closed}
      complete={complete}
      borderWidth="1px"
      rounded="l2"
      bg="bg"
      px="4"
      mb="3"
    >
      <Summary>
        <Text fontWeight="semibold">{title}</Text>
        <Text textStyle="sm" color="fg.muted">
          {count}
        </Text>
      </Summary>
      <Box pb="3">{children}</Box>
    </RememberedDetails>
  )
}

function ProfessionBox({
  name,
  count,
  rememberKey,
  complete,
  collapsed = false,
  children,
}: {
  name: string
  count: string
  rememberKey: string
  complete: boolean
  collapsed?: boolean
  children: ReactNode
}) {
  const closed = collapsed || (use(CollapseDone) && complete)
  return (
    <RememberedDetails
      key={String(closed)}
      rememberKey={closed ? `${rememberKey}:closed` : rememberKey}
      defaultOpen={!closed}
      complete={complete}
      mb="2"
    >
      <Summary py="1">
        <Text textStyle="sm" fontWeight="semibold">
          {name}
        </Text>
        <Text textStyle="xs" color="fg.muted">
          {count}
        </Text>
      </Summary>
      <Box as="ul" listStyleType="none">
        {children}
      </Box>
    </RememberedDetails>
  )
}

function TreeNode({
  node,
  depth,
  onChoice,
  onOwned,
}: {
  node: PresentedNode
  depth: number
  onChoice: ResultProps['onChoice']
  onOwned: ResultProps['onOwned']
}) {
  const approx = node.approximate ? '≈ ' : ''
  const selected = node.options.find((option) => option.selected)?.value ?? ''
  return (
    <Box
      ml={depth ? '3' : '0'}
      pl={depth ? '3' : '0'}
      borderLeftWidth={depth ? '1px' : '0'}
      borderColor="border"
    >
      <Flex gap="2" wrap="wrap" align="center" py="1" textStyle="sm">
        <Text minW="14" textAlign="end" fontWeight="semibold" fontVariantNumeric="tabular-nums">
          {approx}
          {formatNumber(node.needed)}
        </Text>
        <ItemChip item={node.item} />
        {node.recipe ? (
          <Muted>
            {approx}
            {formatNumber(node.crafts)}× {node.recipe.name}
            {node.where?.fertileGround
              ? ` · ${PLANTING_PLACE}`
              : node.recipe.stationName &&
                ` · ${node.recipe.stationName} T${node.recipe.stationTier}`}
            {node.recipe.skillName &&
              ` · ${node.recipe.skillName}${node.where?.fertileGround ? '' : ` Nv ${node.recipe.skillLevel}`}`}
          </Muted>
        ) : (
          node.reasonLabel && (
            <Text as="span" color="fg.muted" fontStyle="italic">
              {node.reasonLabel}
            </Text>
          )
        )}
        <HStack gap="2" ml="auto" wrap="wrap" minW="0">
          {node.options.length > 1 && (
            <NativeSelect.Root size="xs" width="64" maxW="full">
              <NativeSelect.Field
                aria-label={`Receita para ${node.item.name}`}
                value={selected}
                onChange={(event) => onChoice(node.item.id, event.currentTarget.value)}
                bg="bg"
              >
                {node.options.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </NativeSelect.Field>
              <NativeSelect.Indicator />
            </NativeSelect.Root>
          )}
          <HStack as="label" gap="1.5" color="fg.muted" textStyle="xs">
            já tenho
            <CommitInput
              key={`${node.item.id}:${node.owned ?? ''}`}
              size="xs"
              width="24"
              bg="bg"
              min={0}
              value={node.owned === null ? '' : String(node.owned)}
              placeholder={String(node.inventoryQuantity ?? 0)}
              title={
                node.inventoryQuantity === null
                  ? undefined
                  : `${formatNumber(node.inventoryQuantity)} no seu inventário; digite um valor para usar outro`
              }
              aria-label={`Quantos ${node.item.name} vocês já têm`}
              onCommit={(value) => onOwned(node.item.id, value)}
            />
          </HStack>
        </HStack>
      </Flex>
      {node.fromOwned > 0 && (
        <Text textStyle="xs" color="fg.muted" ml="16" mb="1">
          usando {formatNumber(node.fromOwned)}{' '}
          {node.ownedSource === 'inventory' ? 'do inventário' : 'que vocês informaram'} · faltam{' '}
          {approx}
          {formatNumber(node.missing)}
        </Text>
      )}
      {node.children.map((child, index) => (
        <TreeNode
          key={index}
          node={child}
          depth={depth + 1}
          onChoice={onChoice}
          onOwned={onOwned}
        />
      ))}
    </Box>
  )
}

const noSubscribe = () => () => {}

/**
 * A choice of the Steps remembered by this browser for each calculation
 * (each plan, the calculator): "Concluídos", "Por profissão". The
 * server draws the fallback and the browser's choice follows when the page
 * hydrates. With storage blocked it still changes, without memory.
 */
function useStoredChoice<T extends string>(key: string, fallback: T, values: readonly T[]) {
  const stored = useSyncExternalStore(
    noSubscribe,
    () => {
      try {
        const saved = localStorage.getItem(key) as T | null
        return saved !== null && values.includes(saved) ? saved : fallback
      } catch {
        return fallback
      }
    },
    () => fallback
  )
  // What was chosen here, for this calculation only (another plan reuses the component)
  const [chosen, setChosen] = useState<{ key: string; value: T } | null>(null)
  const value = chosen?.key === key ? chosen.value : stored
  const choose = (next: T) => {
    setChosen({ key, value: next })
    try {
      localStorage.setItem(key, next)
    } catch {
      // Storage blocked: nothing to remember with
    }
  }
  return [value, choose] as const
}

/** "3 itens · 1 completo" */
const countOf = (total: number, done: number) =>
  `${total} ${total === 1 ? 'item' : 'itens'}${done ? ` · ${done} ${done === 1 ? 'completo' : 'completos'}` : ''}`

const DONE_MODES = ['show', 'collapse', 'hide'] as const
const VIEWS = ['round', 'profession'] as const
const RUNG_VIEWS = ['rung', 'round', 'profession'] as const
const VIEW_LABELS = { rung: 'Por degrau', round: 'Por rodada', profession: 'Por profissão' }

/**
 * The calculation: round 1 gathers the raw materials; the next ones make
 * each item once, in an order that works; buildings last. The full tree, to
 * change recipes and "já tenho", stays folded at the end.
 */
export function CalculatorResult({
  panel,
  storageKey,
  onChoice,
  onOwned,
  stepsSetting,
  saveOtherSteps,
  byRung,
}: ResultProps) {
  const [doneMode, setDoneMode] = useStoredChoice(`done-steps:${storageKey}`, 'show', DONE_MODES)
  const hideDone = doneMode === 'hide'
  const [view, setView] = useStoredChoice(
    `steps-view:${storageKey}`,
    byRung ? 'rung' : 'round',
    byRung ? RUNG_VIEWS : VIEWS
  )
  const mine = stepsSetting.professions
  const mode = stepsSetting.otherSteps
  const other = (skill: string | null) =>
    isOtherProfession(skill, mine, stepsSetting.allProfessions)
  /** The professions to draw, the account's first; with "Esconder", without the others */
  const visible = <T extends { skill: string | null }>(groups: T[], gatheringFirst = false) =>
    mineFirst(
      mode === 'hide' ? groups.filter((g) => !other(g.skill)) : groups,
      mine,
      gatheringFirst
    )
  const collapsed = (skill: string | null) => mode === 'collapse' && other(skill)
  const rungItems = new Set(byRung?.rungs.flatMap((r) => r.itemIds))
  const inRung = (step: Step) => rungItems.has(step.itemId)
  /** What "Esconder" leaves out that is still to do: said, so the plan doesn't look complete */
  const hiddenCount =
    mode === 'hide'
      ? panel.professions
          .filter((group) => other(group.skill))
          .flatMap((group) => group.entries)
          // "Por degrau": the rung steps are the plan's goal, always shown
          .filter((entry) => entry.kind === 'material' || !(view === 'rung' && inRung(entry.step)))
          .filter((entry) => (entry.kind === 'material' ? !entry.row.complete : !entry.step.done))
          .length
      : 0

  /** Each round's crafts by profession; "Por degrau" passes its renumbered preparation rounds */
  const renderCrafts = (rounds: Round[], prep: boolean) =>
    rounds.map((round: Round) => {
      const professions = visible(round.professions)
      // Every profession of the round hidden: nothing to draw
      if (!professions.length) return null
      return (
        <RoundBox
          key={round.round}
          title={`${prep ? 'Preparar · ' : ''}Rodada ${round.round}`}
          count={round.countLabel}
          rememberKey={`${storageKey}:${prep ? 'prep' : 'round'}:${round.round}`}
          complete={round.complete}
        >
          {professions.map((profession) => (
            <ProfessionBox
              key={profession.key}
              name={profession.name}
              count={profession.countLabel}
              rememberKey={`${storageKey}:${prep ? 'prep' : 'round'}:${round.round}:${profession.key}`}
              complete={profession.complete}
              collapsed={collapsed(profession.skill)}
            >
              {profession.entries.map((step) => (
                <StepRow key={`${step.itemId}:${step.recipeId}`} step={step} onChoice={onChoice} />
              ))}
            </ProfessionBox>
          ))}
        </RoundBox>
      )
    })

  const renderGather = (prep = false) => (
    <RoundBox
      title={`${prep ? 'Preparar · ' : ''}Rodada 1 · Coletar`}
      count={
        panel.gathered.length
          ? `${panel.materialsDone} de ${panel.gathered.length} completas`
          : 'nada a coletar'
      }
      rememberKey={`${storageKey}:round:1`}
      complete={panel.gatherComplete}
    >
      {visible(panel.materialGroups).map((group) => (
        <ProfessionBox
          key={group.key}
          name={group.name}
          count={`${group.entries.length} ${group.entries.length === 1 ? 'item' : 'itens'}${
            group.doneCount
              ? ` · ${group.doneCount} ${group.doneCount === 1 ? 'completo' : 'completos'}`
              : ''
          }`}
          rememberKey={`${storageKey}:round:1:${group.key}`}
          complete={group.complete}
          collapsed={collapsed(group.skill)}
        >
          {group.entries.map((row) => (
            <MaterialRow key={row.itemId} row={row} />
          ))}
        </ProfessionBox>
      ))}
      <Hint>
        {panel.gathered.length
          ? 'Passe o mouse em um card para ver onde está o item.'
          : panel.otherSources
            ? 'Nada para coletar no mundo.'
            : 'Nada para coletar: vocês já têm tudo.'}
      </Hint>
    </RoundBox>
  )

  /** "Por rodada": gathering by profession, then each round's crafts by profession */
  const renderRounds = () => (
    <>
      {renderGather()}
      {renderCrafts(panel.rounds, false)}
    </>
  )

  if (panel.empty) {
    return (
      <EmptyNotice>
        Adicione itens ou construções (um Loom, um Kiln...) para ver a matéria-prima e as etapas até
        o fim da cadeia. Em cada etapa dá para trocar a receita ou marcar o que vocês já têm.
      </EmptyNotice>
    )
  }

  return (
    <Stack gap="4">
      {panel.warnings.length > 0 && (
        <Alert.Root status="warning">
          <Alert.Indicator />
          <Alert.Content>
            {panel.warnings.map((warning) => (
              <Alert.Description key={warning}>{warning}</Alert.Description>
            ))}
          </Alert.Content>
        </Alert.Root>
      )}

      <MapUrls value={panel.mapUrls}>
        <CollapseDone value={doneMode === 'collapse'}>
          <Box
            as="section"
            aria-labelledby="calc-steps"
            data-hide-done={hideDone ? '' : undefined}
            // Done lines, and rounds or professions with nothing left
            css={{
              '&[data-hide-done] :is([data-done], details[data-complete])': { display: 'none' },
            }}
          >
            <Flex align="center" justify="space-between" gap="3" mb="1" wrap="wrap">
              <HStack gap="3" wrap="wrap">
                <Heading id="calc-steps" size="lg">
                  Etapas
                </Heading>
                <HStack gap="0" role="group" aria-label="Agrupar as etapas">
                  {(byRung ? RUNG_VIEWS : VIEWS).map((value) => (
                    <Button
                      key={value}
                      size="xs"
                      variant={view === value ? 'subtle' : 'ghost'}
                      aria-pressed={view === value}
                      onClick={() => setView(value)}
                    >
                      {VIEW_LABELS[value]}
                    </Button>
                  ))}
                </HStack>
              </HStack>
              <HStack gap="1" wrap="wrap">
                {panel.doneCount > 0 && (
                  <OtherStepsSelect
                    label={`Concluídos (${panel.doneCount})`}
                    value={doneMode}
                    save={async (mode) => setDoneMode(mode)}
                  />
                )}
              </HStack>
            </Flex>
            <Flex mb="3" gap="3" wrap="wrap" justify="space-between" align="baseline">
              <Hint>
                {view === 'round'
                  ? 'Primeiro, coletar a matéria-prima. Depois, cada item uma vez, somando a árvore inteira: uma rodada só depende das anteriores e, dentro dela, vai por estação. '
                  : view === 'rung'
                    ? 'Primeiro, preparar os materiais. Depois, cada degrau sobe as peças um tier, seguindo a regra dele. '
                    : 'Cada profissão com a coleta e a fabricação dela, na ordem das rodadas. '}
                No card, o que vocês têm / o que precisa: vermelho abaixo de 60%, amarelo até 99%,
                verde completo. <strong>Riscado é o que vocês já têm:</strong> não precisa fazer nem
                coletar o que vai nele.
              </Hint>
              {saveOtherSteps && mine.length > 0 && (
                <OtherStepsSelect value={mode} save={saveOtherSteps} />
              )}
            </Flex>
            {hiddenCount > 0 && (
              <Box mb="3" px="3" py="2" rounded="l2" bg="orange.subtle" textStyle="sm">
                {hiddenCount} {hiddenCount === 1 ? 'etapa' : 'etapas'} de outras profissões{' '}
                {hiddenCount === 1 ? 'escondida' : 'escondidas'}: o plano ainda não está completo.
              </Box>
            )}

            {panel.otherSources && (
              <RoundBox
                title={panel.otherSources.name}
                count={[
                  countOf(panel.otherSources.entries.length, panel.otherSources.doneCount),
                  panel.otherSources.hexCoinLabel,
                ]
                  .filter(Boolean)
                  .join(' · ')}
                rememberKey={`${storageKey}:other-sources`}
                complete={panel.otherSources.complete}
              >
                <Box as="ul" listStyleType="none">
                  {panel.otherSources.entries.map((row) => (
                    <MaterialRow key={row.itemId} row={row} />
                  ))}
                </Box>
              </RoundBox>
            )}

            {view === 'rung' && byRung ? (
              <>
                {renderGather(true)}
                {renderCrafts(byRung.prepRounds, true)}
                {byRung.rungs.map((rung, i) =>
                  // A rung with nothing to craft at its tier is left out
                  rung.steps.length ? (
                    <RoundBox
                      key={rung.tier}
                      title={`Degrau ${i + 1} · T${rung.tier} ${rung.name}`}
                      count={rung.countLabel}
                      rememberKey={`${storageKey}:rung:${rung.tier}`}
                      complete={rung.complete}
                    >
                      {rung.rule.map((line) => (
                        <Hint key={line}>{line}</Hint>
                      ))}
                      {rung.numbers && <Hint>{rung.numbers}</Hint>}
                      {rung.steps.map((step) => (
                        <StepRow
                          key={`${step.itemId}:${step.recipeId}`}
                          step={step}
                          onChoice={onChoice}
                        />
                      ))}
                    </RoundBox>
                  ) : null
                )}
              </>
            ) : view === 'profession' ? (
              visible(panel.professions, true).map((profession: ProfessionSteps) => {
                const gather = profession.entries.flatMap((e) => (e.kind === 'material' ? [e] : []))
                const steps = profession.entries.flatMap((e) => (e.kind === 'step' ? [e] : []))
                const planted = (e: (typeof steps)[number]) => e.step.recipe?.verb === PLANT_VERB
                // Farming: first what is made, then what is planted (decided 2026-11-27)
                const stepBoxes = [
                  { key: 'craft', name: 'Fabricar', entries: steps.filter((e) => !planted(e)) },
                  { key: 'plant', name: 'Plantar', entries: steps.filter(planted) },
                ]
                const gatherDone = gather.filter((e) => e.row.complete).length
                return (
                  <RoundBox
                    key={profession.key}
                    title={profession.name}
                    count={profession.countLabel}
                    rememberKey={`${storageKey}:profession:${profession.key}`}
                    complete={profession.complete}
                    collapsed={collapsed(profession.skill)}
                  >
                    {gather.length > 0 && (
                      <ProfessionBox
                        name="Coletar"
                        count={countOf(gather.length, gatherDone)}
                        rememberKey={`${storageKey}:profession:${profession.key}:gather`}
                        complete={gatherDone === gather.length}
                      >
                        {gather.map((entry) => (
                          <MaterialRow key={entry.row.itemId} row={entry.row} />
                        ))}
                      </ProfessionBox>
                    )}
                    {stepBoxes.map((box) => {
                      if (!box.entries.length) return null
                      const done = box.entries.filter((e) => e.step.done).length
                      return (
                        <ProfessionBox
                          key={box.key}
                          name={box.name}
                          count={countOf(box.entries.length, done)}
                          rememberKey={`${storageKey}:profession:${profession.key}:${box.key}`}
                          complete={done === box.entries.length}
                        >
                          {box.entries.map((entry) => (
                            <StepRow
                              key={`${entry.step.itemId}:${entry.step.recipeId}`}
                              step={entry.step}
                              onChoice={onChoice}
                            />
                          ))}
                        </ProfessionBox>
                      )
                    })}
                  </RoundBox>
                )
              })
            ) : (
              renderRounds()
            )}
            {!panel.rounds.length && !panel.buildRound && (
              <Hint>Nada para fabricar: vocês já têm tudo.</Hint>
            )}

            {panel.buildRound && (
              <RoundBox
                title={`Rodada ${panel.buildRound.round} · Construir`}
                count={`${panel.buildRound.entries.length} ${panel.buildRound.entries.length === 1 ? 'construção' : 'construções'}`}
                rememberKey={`${storageKey}:round:build`}
                complete={false}
              >
                <Box as="ul" listStyleType="none">
                  {panel.buildRound.entries.map((build) => (
                    <BuildRow key={build.recipeId} build={build} />
                  ))}
                </Box>
              </RoundBox>
            )}
          </Box>
        </CollapseDone>
      </MapUrls>

      <RememberedDetails
        rememberKey="calc:tree"
        defaultOpen={false}
        borderWidth="1px"
        rounded="l2"
        bg="bg"
        px="4"
      >
        <Summary>
          <Heading as="h2" size="lg">
            Árvore de produção
          </Heading>
          <Text textStyle="sm" color="fg.muted">
            trocar receitas e corrigir o &quot;já tenho&quot;
          </Text>
        </Summary>
        <Stack gap="2" pb="4">
          <Hint>
            Troque a receita de cada etapa ou informe quanto vocês já têm. &quot;≈&quot; marca
            valores médios de saídas aleatórias.
          </Hint>
          {panel.buildTrees.map((build) => (
            <Box key={build.recipe.id}>
              <Flex gap="2" align="center" py="1" textStyle="sm">
                <Text minW="14" textAlign="end" fontWeight="semibold">
                  {formatNumber(build.quantity)}
                </Text>
                <StaticChip>{build.recipe.name}</StaticChip>
                <Muted>
                  construção
                  {build.recipe.skillName
                    ? ` · ${build.recipe.skillName} Nv ${build.recipe.skillLevel}`
                    : ''}
                </Muted>
              </Flex>
              {build.children.map((child, index) => (
                <TreeNode
                  key={index}
                  node={child}
                  depth={1}
                  onChoice={onChoice}
                  onOwned={onOwned}
                />
              ))}
            </Box>
          ))}
          {panel.trees.map((node, index) => (
            <TreeNode key={index} node={node} depth={0} onChoice={onChoice} onOwned={onOwned} />
          ))}
        </Stack>
      </RememberedDetails>
    </Stack>
  )
}
