import { accountPlayerIds, findAccountPlayer } from '@/models/game_player'
import { playerTasks, rollableTasks, travelers } from '@/models/traveler_task'
import { taskInventoryScope } from '@/services/inventory/scope'
import type { ItemHolder } from '@/services/inventory/professions'
import { holdersByItem, stockTotals } from '@/services/inventory/stock'
import { levelFromXp } from '@/services/tasks/skill_level'

/**
 * The "Tasks" page (decided 26/11/2026): per traveler, the tasks the
 * account's character has now and the ones the traveler can roll for it, each
 * item with how many the account has in the inventories it ticks in
 * "Inventários" (services/inventory/scope: taskInventoryScope).
 *
 * "Can roll" is the game server's rule (decided 03/12/2026, roll_task_id in
 * BitCraftPublic): the character's level in the task's skill within its
 * range, and the task's secondary knowledges (models/traveler_task:
 * knowledgeAllows). The knowledges come from BitJita with the inventory; the
 * quests grant them ("The Best Ingredients (I)" → "Cooking Tasks Tier 2").
 */

export interface TaskLine {
  item: {
    id: number
    name: string
    tier: number
    rarity: string | null
    iconAssetName: string | null
  }
  quantity: number
  have: number
  /** Who has it and how many, the most first, as the plan's "Coletar" shows */
  holders: ItemHolder[]
}

export interface BoardTask {
  id: number
  tier: number
  description: string
  completed: boolean
  lines: TaskLine[]
}

export interface TravelerBoard {
  name: string
  skill: string
  level: number
  current: BoardTask[]
  possible: BoardTask[]
}

/**
 * The characters the Tasks page reads on BitJita: the account's own (its tasks
 * and knowledges), even when left out of "você tem", and the ones ticked there
 */
export async function taskSyncPlayerIds(userId: number) {
  const [mine, scope] = await Promise.all([accountPlayerIds(userId), taskInventoryScope(userId)])
  return [...new Set([...mine, ...scope.playerIds])]
}

export async function taskBoard(userId: number) {
  const player = await findAccountPlayer(userId)
  if (!player) return null

  const skills = (player.skills ?? {}) as Record<string, number>
  const all = (await travelers()).map((traveler) => ({
    ...traveler,
    level: levelFromXp(skills[traveler.skillId] ?? 0),
  }))
  // Whose inventory "você tem" counts: the account's "Inventários" menu
  const scope = await taskInventoryScope(userId)
  if (!all.length) return { syncedAt: player.lastSyncedAt, travelers: [], scope }
  const [current, possible, totals, holders] = await Promise.all([
    playerTasks(player.id),
    rollableTasks(all, player.acquiredKnowledgeIds),
    stockTotals(scope),
    holdersByItem(scope),
  ])

  type Task = Omit<(typeof current)[number], 'completed'>
  const toBoard = (task: Task, completed = false): BoardTask => ({
    id: task.id,
    tier: task.tier,
    description: task.description,
    completed,
    lines: task.inputs.map(({ item, quantity }) => ({
      item,
      quantity,
      have: totals.get(item.id) ?? 0,
      holders: holders.get(item.id) ?? [],
    })),
  })

  const travelersBoard: TravelerBoard[] = all.map((traveler) => ({
    name: traveler.name,
    skill: traveler.skill,
    level: traveler.level,
    current: current
      .filter((task) => task.skillId === traveler.skillId)
      .map((task) => toBoard(task, task.completed)),
    possible: possible
      .filter((task) => task.skillId === traveler.skillId)
      .map((task) => toBoard(task)),
  }))
  return { syncedAt: player.lastSyncedAt, travelers: travelersBoard, scope }
}
