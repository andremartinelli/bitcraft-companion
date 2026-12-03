import { countLabel, groupRounds, type CalculatorPanel } from '@/services/calculator/presenter'

export type Step = CalculatorPanel['rounds'][number]['steps'][number]

export type RungInput = {
  tier: number
  name: string
  itemIds: number[]
  rule: string[]
  numbers: string | null
}

/**
 * "Por degrau": the equipment pieces of each tier get their own box (in rung
 * order, the panel's order inside); everything else stays in rounds 2, 3, …
 */
export function rungView(panel: Pick<CalculatorPanel, 'rounds'>, rungs: RungInput[]) {
  const steps = panel.rounds.flatMap((r) => r.steps)
  const rungOf = (s: Step) => rungs.findIndex((r) => r.itemIds.includes(s.itemId))
  const rest = steps.filter((s) => rungOf(s) < 0)
  const roundNumbers = [...new Set(rest.map((s) => s.round))].sort((a, b) => a - b)
  return {
    prepRounds: groupRounds(rest, (s) => roundNumbers.indexOf(s.round) + 2),
    rungs: rungs.map((rung, i) => {
      const own = steps.filter((s) => rungOf(s) === i)
      return {
        ...rung,
        steps: own,
        countLabel: countLabel(own),
        complete: own.every((s) => s.done),
      }
    }),
  }
}

export type RungView = ReturnType<typeof rungView>
