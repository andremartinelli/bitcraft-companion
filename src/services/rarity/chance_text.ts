// The chance of a rarity goal in plain Portuguese: batch by batch and piece by piece.

const FEMININE = ['Comum', 'Incomum', 'Rara', 'Épica', 'Lendária', 'Mítica'] // index: RARITIES

export const rarityFeminine = (rarity: number, plural: boolean) =>
  plural ? FEMININE[rarity].replace(/m$/, 'n') + 's' : FEMININE[rarity]

const SUPERSCRIPT = '⁰¹²³⁴⁵⁶⁷⁸⁹'
const superscript = (n: number) => [...String(n)].map((d) => SUPERSCRIPT[Number(d)]).join('')
const fmt = (n: number, d: number) =>
  new Intl.NumberFormat('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d }).format(n)

/** Chance (percent) each piece needs so that all `pieces` come out with `step` percent. */
export const pieceChance = (step: number, pieces: number) => 100 * (step / 100) ** (1 / pieces)

// 0 decimals below 99, 1 from 99, 2 when 1 decimal would print 100,0
function parts(step: number, pieces: number) {
  const p = pieceChance(step, pieces)
  const d = p < 99 ? 0 : p.toFixed(1) === '100.0' ? 2 : 1
  return {
    percent: `${fmt(p, d)}%`,
    power: `(${fmt(p / 100, d + 3)}${superscript(pieces)} ≈ ${step}%)`,
  }
}

export function pieceChanceText(step: number, pieces: number) {
  const { percent, power } = parts(step, pieces)
  return `cerca de ${percent} ${power}`
}

export type Noun = 'ferramenta' | 'peça'

export function chanceLines(input: {
  steps: number[]
  pieces: number
  noun: Noun
  rarity: number
  pieceName: string
}) {
  const { steps, pieces, noun, rarity, pieceName } = input
  return steps.map((step, i) => {
    const head = i === 0 ? 'Depois do lote 1' : `Depois dos ${i + 1} lotes`
    if (pieces === 1)
      return `${head}: ${step}% de chance de a ${pieceName} sair ${rarityFeminine(rarity, false)}.`
    const all = `${step}% de chance de as ${pieces}${i === 0 ? ` ${noun}s` : ''} saírem ${rarityFeminine(rarity, true)}`
    return `${head}: ${all}. Cada ${i === 0 ? noun : 'uma'} sozinha tem ${pieceChanceText(step, pieces)}.`
  })
}

export function introPieceChance(input: {
  chance: number
  pieces: number
  noun: Noun
  rarity: number
}) {
  if (input.pieces === 1) return null
  const { percent, power } = parts(input.chance, input.pieces)
  return `Para isso, cada ${input.noun} sozinha precisa sair ${rarityFeminine(input.rarity, false)} com cerca de ${percent} de chance ${power}.`
}
