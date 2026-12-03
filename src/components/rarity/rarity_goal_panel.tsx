'use client'

import { Alert, Button, HStack, Link, Spinner, Stack, Text } from '@chakra-ui/react'
import NextLink from 'next/link'
import { useState, useTransition } from 'react'
import { addRarityBatch } from '@/app/(app)/rarity/actions'

interface RarityGoalPanelProps {
  planId: number
  /** "Raridade: Sturdy Woven Shorts (Raro), só no tier final, lote 1 de 3 (até 50%)." */
  line: string
  /** The next batch, or null when the plan has all of them */
  next: { batch: number; chance: number } | null
  /** The goal on /rarity */
  href: string
}

/** A plan made on /rarity: its goal and "Mais um lote" */
export function RarityGoalPanel({ planId, line, next, href }: RarityGoalPanelProps) {
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)
  return (
    <Alert.Root status="info" mb="4">
      <Alert.Indicator />
      <Stack gap="2" flex="1">
        <Alert.Title>{line}</Alert.Title>
        <Alert.Description>
          Não saiu a raridade com o que está no plano? O próximo lote leva a chance ao próximo
          degrau.{' '}
          <Link asChild variant="underline">
            <NextLink href={href}>Ver na calculadora de raridade</NextLink>
          </Link>
        </Alert.Description>
        <HStack gap="2" wrap="wrap">
          {next ? (
            <Button
              size="sm"
              disabled={pending}
              onClick={() =>
                startTransition(async () => setError((await addRarityBatch(planId)).error))
              }
            >
              {pending && <Spinner size="xs" />}
              Mais um lote (lote {next.batch}, até {next.chance}%)
            </Button>
          ) : (
            <Text textStyle="sm">O plano já tem todos os lotes até a chance escolhida.</Text>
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
