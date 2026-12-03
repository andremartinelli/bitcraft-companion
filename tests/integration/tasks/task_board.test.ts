import { beforeEach, describe, expect, test } from 'vitest'
import { db } from '@/lib/db'
import { holdersLabel } from '@/services/inventory/professions'
import { taskBoard } from '@/services/tasks/task_board'
import { importTables } from '../../helpers/game_data'
import { syncBothPlayers } from '../../helpers/inventory'

const summary = (
  tasks: {
    tier: number
    completed: boolean
    lines: { item: { name: string }; quantity: number; have: number }[]
  }[]
) =>
  tasks.map((task) => [
    task.tier,
    task.completed,
    task.lines.map((line) => `${line.quantity} ${line.item.name} (tem ${line.have})`),
  ])

describe("the travelers' tasks page", () => {
  let userId: number

  beforeEach(async () => {
    await importTables()
    userId = (await syncBothPlayers()).userId
  })

  test("the character's tasks now, and the ones the travelers can roll, with how many it has", async () => {
    const board = (await taskBoard(userId))!

    // Construction 57740 XP = level 25. Only travelers with tasks: Brico
    expect(board.travelers.map((t) => [t.name, t.skill, t.level])).toEqual([
      ['Brico', 'Construction', 25],
    ])
    const [brico] = board.travelers
    // Only the account's character counts outside a plan: Nimbus has 50 of the 68 planks
    expect(summary(brico.current)).toEqual([
      [1, false, ['5 Rough Plank (tem 50)']],
      [2, false, ['3 Simple Plank (tem 1)', '2 Rough Wood Trunk (tem 3)']],
    ])
    // Nimbus has "Construction Tasks Tier 2" (7002), not the blocking 7004; 9001 has no knowledge rule
    expect(summary(brico.possible)).toEqual([
      [1, false, ['5 Rough Plank (tem 50)']],
      [2, false, ['3 Simple Plank (tem 1)', '2 Rough Wood Trunk (tem 3)']],
      [2, false, ['10 Rough Wood Scraps (tem 7)']],
    ])
    // Where each item is, and in which places, like the plan's "Coletar"
    expect(holdersLabel(brico.current[0].lines[0].holders)).toBe(
      'Nimbus 50 (Settlement Stash 40, Banco 10)'
    )
    expect(holdersLabel(brico.current[1].lines[0].holders)).toMatch(/^Nimbus 1 \([^,]+\)$/)
  })

  test("the level must be within the task's range", async () => {
    // 35660 XP = level 21: task 9003 asks for level 25
    await db.gamePlayer.updateMany({ data: { skills: { '15': 35660 } } })
    await db.travelerTask.update({ where: { gameId: 9001 }, data: { maxLevel: 20 } })
    const [brico] = (await taskBoard(userId))!.travelers
    expect(brico.level).toBe(21)
    expect(summary(brico.possible)).toEqual([
      [2, false, ['3 Simple Plank (tem 1)', '2 Rough Wood Trunk (tem 3)']],
    ])
  })

  test('without the required knowledge, only the tasks without a rule', async () => {
    await db.gamePlayer.updateMany({ data: { acquiredKnowledgeIds: [] } })
    const [brico] = (await taskBoard(userId))!.travelers
    expect(summary(brico.possible)).toEqual([[1, false, ['5 Rough Plank (tem 50)']]])
  })

  test('a blocking knowledge takes the task out', async () => {
    await db.gamePlayer.updateMany({ data: { acquiredKnowledgeIds: [7002, 7004] } })
    const [brico] = (await taskBoard(userId))!.travelers
    expect(summary(brico.possible)).toEqual([[1, false, ['5 Rough Plank (tem 50)']]])
  })

  test('an account without a character has no board', async () => {
    const other = await db.user.create({ data: { email: 'x@example.com', password: '-' } })
    expect(await taskBoard(other.id)).toBeNull()
  })
})
