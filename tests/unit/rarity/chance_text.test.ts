import { describe, expect, test } from 'vitest'
import { chanceLines, introPieceChance, pieceChanceText, rarityFeminine } from '@/services/rarity/chance_text'

describe('chance in words', () => {
  test("the owner's two lines, 12 tools, Rare", () => {
    const lines = chanceLines({ steps: [50, 75, 90, 95], pieces: 12, noun: 'ferramenta', rarity: 2, pieceName: 'Emarium Axe' })
    expect(lines[0]).toBe('Depois do lote 1: 50% de chance de as 12 ferramentas saírem Raras. Cada ferramenta sozinha tem cerca de 94% (0,944¹² ≈ 50%).')
    expect(lines[1]).toBe('Depois dos 2 lotes: 75% de chance de as 12 saírem Raras. Cada uma sozinha tem cerca de 98% (0,976¹² ≈ 75%).')
    expect(lines[3]).toBe('Depois dos 4 lotes: 95% de chance de as 12 saírem Raras. Cada uma sozinha tem cerca de 99,6% (0,9957¹² ≈ 95%).')
  })
  test('one piece: no per-piece part', () => {
    expect(chanceLines({ steps: [50], pieces: 1, noun: 'peça', rarity: 2, pieceName: 'Emarium Axe' }))
      .toEqual(['Depois do lote 1: 50% de chance de a Emarium Axe sair Rara.'])
  })
  test('decimals grow near 100%, never 100%', () => {
    expect(pieceChanceText(99, 12)).toBe('cerca de 99,9% (0,9992¹² ≈ 99%)')
    expect(pieceChanceText(99, 60)).toBe('cerca de 99,98% (0,99983⁶⁰ ≈ 99%)')
  })
  test('intro sentence for a set at 90%', () => {
    expect(introPieceChance({ chance: 90, pieces: 12, noun: 'ferramenta', rarity: 2 }))
      .toBe('Para isso, cada ferramenta sozinha precisa sair Rara com cerca de 99,1% de chance (0,9913¹² ≈ 90%).')
    expect(introPieceChance({ chance: 90, pieces: 1, noun: 'peça', rarity: 2 })).toBeNull()
  })
  test('feminine rarity names', () => {
    expect(rarityFeminine(1, true)).toBe('Incomuns')
    expect(rarityFeminine(5, false)).toBe('Mítica')
  })
})
