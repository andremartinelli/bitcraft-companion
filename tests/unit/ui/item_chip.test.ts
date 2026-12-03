import { ChakraProvider } from '@chakra-ui/react'
import { createElement } from 'react'
import { renderToString } from 'react-dom/server'
import { describe, expect, test } from 'vitest'
import { ItemChip } from '@/components/items/item_chip'
import { system } from '@/components/ui/theme'

const item = { id: 8673, name: 'Pyrelite Ore Chunk', tier: 2, rarity: null, iconAssetName: null }
const render = (props: { mapUrl?: string }) =>
  renderToString(
    createElement(ChakraProvider, {
      value: system,
      children: createElement(ItemChip, { item, ...props }),
    })
  )
const links = (html: string) => [...html.matchAll(/<a [^>]*>/g)].map((match) => match[0])

describe('ItemChip', () => {
  test('a card is one link, to the item page', () => {
    const html = render({})
    expect(links(html)).toHaveLength(1)
    expect(links(html)[0]).toContain('href="/items/8673"')
  })

  test('with a place on the map: a 📍 that opens it in a new tab, beside the item link, not inside it', () => {
    const mapUrl = 'https://bitjita.com/map#res=61'
    const html = render({ mapUrl })

    expect(links(html)).toHaveLength(2)
    expect(html).not.toMatch(/<a [^>]*>(?:(?!<\/a>).)*<a /s)
    const map = links(html)[1]
    expect(map).toContain(`href="${mapUrl}"`)
    expect(map).toContain('target="_blank"')
    expect(map).toContain('rel="noopener noreferrer"')
    expect(map).toContain('aria-label="Onde encontrar Pyrelite Ore Chunk no mapa da BitJita"')
  })
})
