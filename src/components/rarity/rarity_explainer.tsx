import { List, Stack, Text } from '@chakra-ui/react'
import { DetailsSummary, RememberedDetails } from '@/components/ui/remembered_details'

/** The chance after each batch; `current` is the step a plan is on now */
export function ChanceLines({ lines, current }: { lines: string[]; current?: number }) {
  return (
    <Stack gap="0.5" textStyle="sm">
      {lines.map((line, index) => (
        <Text key={line} fontWeight={index === current ? 'semibold' : undefined}>
          {line}
          {index === current && ' ← o plano está aqui'}
        </Text>
      ))}
    </Stack>
  )
}

/** "Como funciona": how the rarity goes up, folded by default */
export function RarityExplainer() {
  return (
    <RememberedDetails rememberKey="rarity:how-it-works" defaultOpen={false}>
      <DetailsSummary>
        <Text as="span" fontWeight="semibold" textStyle="sm">
          Como funciona
        </Text>
      </DetailsSummary>
      <List.Root as="ul" textStyle="sm" ps="5" gap="1" pb="2">
        <List.Item>
          A raridade sobe ao fabricar o tier seguinte, no máximo um nível por craft: a peça sai um
          nível acima da usada com 30% de chance se ela é Comum, 15% se Incomum, 7,5% se Rara, 3,75%
          se Épica e 1,875% se Lendária. Cada tier tem um teto: T2 até Incomum, T3 até Raro, T4 até
          Épico, T5 até Lendário e T6 em diante até Mítico.
        </List.Item>
        <List.Item>
          O Scrap desmancha a peça e devolve a sucata do tier. O Recraft sorteia a peça de novo com
          sucata + Reforging Solvent; se falhar, a peça guardada continua igual.
        </List.Item>
        <List.Item>
          Os lotes são degraus de chance (50, 75, 90, 95 e 99%). A sorte nunca some: sempre pode
          faltar mais um lote, por isso não existe 100%.
        </List.Item>
        <List.Item>
          &quot;Só no tier final&quot; sobe tudo sem desmanchar até o último tier e só aí desmancha
          e faz Recraft. &quot;Degrau por degrau&quot; só deixa subir a peça que saiu com a raridade
          que o degrau pede.
        </List.Item>
      </List.Root>
    </RememberedDetails>
  )
}
