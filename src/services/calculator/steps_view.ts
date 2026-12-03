/**
 * How the Steps show each profession for the account looking (decided
 * 2026-11-27): its professions ("Minhas profissões") first, and the steps of
 * the others shown, collapsed or hidden. Pure, for the client component.
 */

export type OtherStepsMode = 'show' | 'collapse' | 'hide'

/** The account's profession names and what to do with the others */
export interface StepsSetting {
  professions: string[]
  /** Every profession of "Minhas profissões": other skills (Construction, Taming...) always show */
  allProfessions: string[]
  otherSteps: OtherStepsMode
}

/**
 * Someone else's profession: one of the professions the account doesn't do.
 * "Any profession", no recipe (skill null) and skills that are not
 * professions (Construction, Taming...) never are, and an account with no
 * profession marked has none.
 */
export const isOtherProfession = (skill: string | null, mine: string[], all: string[]) =>
  mine.length > 0 && skill !== null && all.includes(skill) && !mine.includes(skill)

/** The gathering professions: first in the view by profession (decided 2026-11-27) */
export const GATHERING_PROFESSIONS = ['Fishing', 'Foraging', 'Hunting', 'Mining', 'Forestry']

/** The verb of planting recipes (Farming): their own "Plantar" box */
export const PLANT_VERB = 'Grow'

/**
 * Where a crop is planted in the game (decided 2026-12-03): on the Fertile
 * Ground paving. The Farming Field and level of the crops' Grow recipes come
 * from a developer-only knowledge ("The Art of Cheating"), so they never
 * show. Rice seedlings are still made at a Farming Field.
 */
export const PLANTING_PLACE = 'plante em Fertile Ground'

/**
 * Where a recipe is done ("Kiln T3", "Hammer T2", a crop on Fertile Ground;
 * null when nothing says) and its level (none for a crop).
 * `fertileGround`: a planting of a crop (presenter: a Grow that takes fertilizer)
 */
export function whereOf(
  recipe: {
    stationName: string | null
    stationTier: number | null
    toolName: string | null
    toolTier: number | null
    skillLevel: number | null
  },
  fertileGround = false
) {
  if (fertileGround) return { place: PLANTING_PLACE, level: null, fertileGround }
  const place = recipe.stationName
    ? `${recipe.stationName} T${recipe.stationTier}`
    : recipe.toolName
      ? `${recipe.toolName} T${recipe.toolTier}`
      : null
  return { place, level: recipe.skillLevel || null, fertileGround }
}

/**
 * The account's professions first, then the others, keeping the order within
 * each. `gatheringFirst`: within each, the gathering professions first
 */
export function mineFirst<T extends { skill: string | null }>(
  groups: T[],
  mine: string[],
  gatheringFirst = false
) {
  const rank = (group: T) =>
    (group.skill !== null && mine.includes(group.skill) ? 0 : 2) +
    (gatheringFirst && GATHERING_PROFESSIONS.includes(group.skill ?? '') ? 0 : 1)
  return groups
    .map((group, index) => ({ group, index }))
    .sort((a, b) => rank(a.group) - rank(b.group) || a.index - b.index)
    .map(({ group }) => group)
}

/**
 * The color of what they have in a card of the Steps (decided 2026-11-29):
 * under 60% of what it takes, red; up to 99%, yellow; all of it, green.
 */
export function haveTone(have: number, need: number): 'red' | 'yellow' | 'green' {
  if (have >= need - 1e-9) return 'green'
  return have / need < 0.6 ? 'red' : 'yellow'
}
