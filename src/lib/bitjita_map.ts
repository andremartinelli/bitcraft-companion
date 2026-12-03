import type { MapSources } from '@/models/item'

// shortcut: BitJita's map has no documented link format; this is the hash its own "copy link"
// writes (read 2026-12-03). If the map stops marking, compare with a link copied from it.
const MAP_URL = 'https://bitjita.com/map'

/**
 * A camera position in the link (zoom/north/east: zoom 5 at the world's
 * center). Without one, the map fits the camera to every node it plots, far
 * from the character; with one, it only flies to the character, keeping zoom 5.
 */
const START_VIEW = '5/6400/8744'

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
 * leaves the other players out). Without a character, the map frames the
 * item's nodes. Null when the map has nothing to mark.
 */
export function bitjitaMapUrl(
  { resources, enemies }: MapSources,
  playerEntityId: string | null
): string | null {
  if (!resources.length && !enemies.length) return null
  const parts = playerEntityId ? [START_VIEW] : []
  parts.push(`l=${HIDDEN_LAYERS.map((layer) => `-${layer}`).join(',')}`)
  if (resources.length) parts.push(`res=${resources.join(',')}`)
  if (enemies.length) parts.push(`mob=${enemies.join(',')}`)
  if (playerEntityId) parts.push(`pid=${playerEntityId}`)
  return `${MAP_URL}#${parts.join('&')}`
}
