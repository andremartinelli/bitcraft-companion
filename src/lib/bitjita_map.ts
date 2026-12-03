import type { MapSources } from '@/models/item'

// shortcut: BitJita's map has no documented link format; this is the hash its own "copy link"
// writes (read 2026-12-03). If the map stops marking, compare with a link copied from it.
const MAP_URL = 'https://bitjita.com/map'

/** The map's layers shown by default, hidden so only the item and the character stand out */
const HIDDEN_LAYERS = [
  'claim',
  'dungeon',
  'empire-resource',
  'event',
  'grid',
  'label',
  'ruined-city',
  'temple',
  'territory',
  'traveler-camp',
  'uncharted',
  'wonder',
]

/**
 * "Onde encontrar": BitJita's map with only the item's resources and
 * creatures and the account's character (entityId; the map flies to it and
 * leaves the other players out). Null when the map has nothing to mark.
 */
export function bitjitaMapUrl(
  { resources, enemies }: MapSources,
  playerEntityId: string | null
): string | null {
  if (!resources.length && !enemies.length) return null
  const parts = [`l=${HIDDEN_LAYERS.map((layer) => `-${layer}`).join(',')}`]
  if (resources.length) parts.push(`res=${resources.join(',')}`)
  if (enemies.length) parts.push(`mob=${enemies.join(',')}`)
  if (playerEntityId) parts.push(`pid=${playerEntityId}`)
  return `${MAP_URL}#${parts.join('&')}`
}
