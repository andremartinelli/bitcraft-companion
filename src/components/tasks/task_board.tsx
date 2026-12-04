'use client'

import { Badge, Box, Heading, HStack, Stack, Text } from '@chakra-ui/react'
import { ItemChip } from '@/components/items/item_chip'
import { formatNumber } from '@/lib/format'
import { holdersLabel } from '@/services/inventory/professions'
import type { BoardTask, TravelerBoard } from '@/services/tasks/task_board'

/** One task: each item it asks for, and how many the account has */
function TaskRow({ task }: { task: BoardTask }) {
  return (
    <HStack gap="3" wrap="wrap" py="1.5" borderTopWidth="1px" _first={{ borderTopWidth: 0 }}>
      {task.lines.map((line) => {
        const missing = line.quantity - line.have
        return (
          <Stack key={line.item.id} gap="0.5">
            <HStack gap="2">
              <ItemChip item={line.item} quantity={line.quantity} />
              <Text textStyle="sm" color={missing > 0 ? 'fg.muted' : 'fg.success'}>
                {missing > 0
                  ? `você tem ${formatNumber(line.have)} · faltam ${formatNumber(missing)}`
                  : `✅ você tem ${formatNumber(line.have)}`}
              </Text>
            </HStack>
            {line.holders.length > 0 && (
              <Text textStyle="xs" color="fg.muted">
                {/* "Nimbus 40 (Banco 30, Mochila 10) · Claim Aurora 100 (Baú Grande)", like the plan's "Coletar" */}
                {holdersLabel(line.holders)}
              </Text>
            )}
          </Stack>
        )
      })}
      <HStack gap="1.5" ml="auto">
        {task.completed && (
          <Badge size="sm" colorPalette="green">
            Concluída
          </Badge>
        )}
        <Badge size="sm" variant="outline" colorPalette="gray">
          T{task.tier}
        </Badge>
      </HStack>
    </HStack>
  )
}

function TravelerCard({ traveler, tasks }: { traveler: TravelerBoard; tasks: BoardTask[] }) {
  return (
    <Box p="3" borderWidth="1px" rounded="l2" bg="bg">
      <HStack gap="2" wrap="wrap" mb="1">
        <Heading as="h3" size="sm">
          {traveler.name}
        </Heading>
        <Text textStyle="sm" color="fg.muted">
          {traveler.skill} nível {traveler.level}
        </Text>
      </HStack>
      {tasks.map((task) => (
        <TaskRow key={task.id} task={task} />
      ))}
    </Box>
  )
}

/**
 * The tasks page: on top the tasks the character has now; below, every task
 * each traveler can give it
 */
export function TaskBoard({ travelers, read }: { travelers: TravelerBoard[]; read: boolean }) {
  const withCurrent = travelers.filter((traveler) => traveler.current.length > 0)
  return (
    <Stack gap="8">
      <Stack gap="3">
        <Heading as="h2" size="md">
          Suas tasks agora
        </Heading>
        {withCurrent.length > 0 ? (
          withCurrent.map((traveler) => (
            <TravelerCard key={traveler.name} traveler={traveler} tasks={traveler.current} />
          ))
        ) : (
          <Text textStyle="sm" color="fg.muted">
            {read
              ? 'Nenhuma task no momento. O jogo renova as tasks a cada 4 horas.'
              : 'O seu personagem ainda não foi lido: as tasks aparecem depois da sincronização.'}
          </Text>
        )}
      </Stack>
      <Stack gap="3">
        <Heading as="h2" size="md">
          Podem aparecer
        </Heading>
        <Text textStyle="sm" color="fg.muted">
          Todas as tasks que cada viajante pode sortear para o seu personagem, pela regra do jogo: o
          nível dele na habilidade e o que as quests dele liberaram (a quest de cada tier libera as
          tasks desse tier; as de dois tiers abaixo saem).
        </Text>
        {travelers.map((traveler) => (
          <TravelerCard key={traveler.name} traveler={traveler} tasks={traveler.possible} />
        ))}
      </Stack>
    </Stack>
  )
}
