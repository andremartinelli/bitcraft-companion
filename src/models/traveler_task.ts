import { db } from '@/lib/db'

/**
 * Travelers' tasks (traveler_tasks, from the game data) and the ones each
 * character has now (game_player_tasks, from BitJita). Not quests.
 */

const ITEM = { select: { id: true, name: true, tier: true, rarity: true, iconAssetName: true } }
const TASK = {
  id: true,
  traveler: true,
  skillId: true,
  tier: true,
  description: true,
  inputs: { select: { quantity: true, item: ITEM }, orderBy: { id: 'asc' as const } },
}

/** The travelers who give tasks, each with the skill they give XP in */
export async function travelers() {
  const rows = await db.travelerTask.findMany({
    where: { removedAt: null, traveler: { not: null } },
    distinct: ['skillId'],
    orderBy: { traveler: 'asc' },
    select: { traveler: true, skillId: true, skill: { select: { name: true } } },
  })
  return rows.map((row) => ({ name: row.traveler!, skillId: row.skillId, skill: row.skill.name }))
}

/**
 * The game server's rule for a task a traveler can roll (roll_task_id in
 * BitCraftPublic's traveler_task_state.rs): every required knowledge acquired
 * and no blocking one. The level range is checked by the query.
 */
export function knowledgeAllows(
  task: { requiredKnowledgeIds: number[]; blockingKnowledgeIds: number[] },
  acquired: Set<number>
) {
  return (
    task.requiredKnowledgeIds.every((id) => acquired.has(id)) &&
    !task.blockingKnowledgeIds.some((id) => acquired.has(id))
  )
}

/**
 * Every task the travelers can roll for a character with these skill levels
 * and these acquired secondary knowledges
 */
export async function rollableTasks(
  levels: { skillId: number; level: number }[],
  acquiredKnowledgeIds: number[]
) {
  const tasks = await db.travelerTask.findMany({
    where: {
      removedAt: null,
      OR: levels.map(({ skillId, level }) => ({
        skillId,
        minLevel: { lte: level },
        maxLevel: { gte: level },
      })),
    },
    orderBy: [{ minLevel: 'asc' }, { gameId: 'asc' }],
    select: { ...TASK, requiredKnowledgeIds: true, blockingKnowledgeIds: true },
  })
  const acquired = new Set(acquiredKnowledgeIds)
  return tasks.filter((task) => knowledgeAllows(task, acquired))
}

/** The tasks the character has now, as of its last read */
export async function playerTasks(gamePlayerId: number) {
  const rows = await db.gamePlayerTask.findMany({
    where: { gamePlayerId },
    orderBy: { travelerTask: { gameId: 'asc' } },
    select: { completed: true, travelerTask: { select: TASK } },
  })
  return rows.map((row) => ({ ...row.travelerTask, completed: row.completed }))
}
