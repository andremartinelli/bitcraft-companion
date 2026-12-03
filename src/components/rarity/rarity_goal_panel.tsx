'use client'

import { Alert, Button, Checkbox, HStack, Link, List, Spinner, Stack, Text } from '@chakra-ui/react'
import NextLink from 'next/link'
import { ChanceLines, RarityExplainer } from '@/components/rarity/rarity_explainer'
import { DetailsSummary, RememberedDetails } from '@/components/ui/remembered_details'
import { useState, useTransition } from 'react'
import { addRarityBatch, destroyRarityBatch, updateRarityPiece } from '@/app/(app)/rarity/actions'

interface RarityGoalPanelProps {
  planId: number
  /** "Raridade: Sturdy Woven Shorts (Raro), só no tier final, lote 1 de 3 (até 50%)." */
  line: string
  /** A set's pieces, each with its batch and whether it came out; empty for a single piece */
  pieces: { itemId: number; name: string; batch: number; chance: number; done: boolean }[]
  /**
   * The next batch (a piece: its number and chance; a set: how many pieces get
   * one), or null when none is left
   */
  next: { batch?: number; chance?: number; pieces?: number } | null
  /** The goal on /rarity */
  href: string
  /** The chance after each batch, in words, and the step the plan is on */
  chance: { lines: string[]; current: number }
  /** The latest batch, the one "Voltar um lote" takes back; null when none is left */
  undoBatchId: number | null
  /** The strategy's rules, written once */
  howTo: string[]
}

/** A plan made on /rarity: its goal, a set's pieces ("Já saiu") and "Mais um lote" */
export function RarityGoalPanel({
  planId,
  line,
  pieces,
  next,
  href,
  chance,
  undoBatchId,
  howTo,
}: RarityGoalPanelProps) {
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const run = (action: () => Promise<{ error: string | null }>) =>
    startTransition(async () => setError((await action()).error))

  return (
    <Alert.Root status="info" mb="4">
      <Alert.Indicator />
      <Stack gap="2" flex="1">
        <Alert.Title>{line}</Alert.Title>
        <Alert.Description>
          {pieces.length
            ? 'Marque as peças que já saíram na raridade: o próximo lote só acrescenta as que faltam.'
            : 'Não saiu a raridade com o que está no plano? O próximo lote leva a chance ao próximo degrau.'}{' '}
          <Link asChild variant="underline">
            <NextLink href={href}>Ver na calculadora de raridade</NextLink>
          </Link>
        </Alert.Description>
        <ChanceLines lines={chance.lines} current={chance.current} />
        <RarityExplainer />
        <RememberedDetails rememberKey="rarity:how-to" defaultOpen={false}>
          <DetailsSummary>
            <Text as="span" fontWeight="semibold" textStyle="sm">
              Como fazer
            </Text>
          </DetailsSummary>
          <List.Root as="ol" textStyle="sm" ps="5" gap="1" pb="2">
            {howTo.map((step) => (
              <List.Item key={step}>{step}</List.Item>
            ))}
          </List.Root>
        </RememberedDetails>
        {pieces.length > 0 && (
          <Stack gap="1">
            {pieces.map((piece) => (
              <Checkbox.Root
                key={piece.itemId}
                size="sm"
                checked={piece.done}
                disabled={pending}
                onCheckedChange={(event) =>
                  run(() =>
                    updateRarityPiece(planId, { itemId: piece.itemId, done: !!event.checked })
                  )
                }
              >
                <Checkbox.HiddenInput />
                <Checkbox.Control />
                <Checkbox.Label>
                  {piece.name}{' '}
                  <Text as="span" color="fg.muted">
                    {piece.done ? 'já saiu' : `lote ${piece.batch} (até ${piece.chance}%)`}
                  </Text>
                </Checkbox.Label>
              </Checkbox.Root>
            ))}
          </Stack>
        )}
        <HStack gap="2" wrap="wrap">
          {next ? (
            <Button size="sm" disabled={pending} onClick={() => run(() => addRarityBatch(planId))}>
              {pending && <Spinner size="xs" />}
              {next.pieces
                ? `Mais um lote (${next.pieces} ${next.pieces === 1 ? 'peça' : 'peças'})`
                : `Mais um lote (lote ${next.batch}, até ${next.chance}%)`}
            </Button>
          ) : (
            <Text textStyle="sm">
              {pieces.length
                ? 'Nenhuma peça precisa de mais um lote.'
                : 'O plano já tem todos os lotes até a chance escolhida.'}
            </Text>
          )}
          {undoBatchId !== null && (
            <Button
              size="sm"
              variant="outline"
              disabled={pending}
              onClick={() => run(() => destroyRarityBatch(planId, undoBatchId))}
            >
              Voltar um lote
            </Button>
          )}
          {error && (
            <Text textStyle="sm" color="fg.error">
              {error}
            </Text>
          )}
        </HStack>
      </Stack>
    </Alert.Root>
  )
}
