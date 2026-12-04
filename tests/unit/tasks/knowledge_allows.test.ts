import { describe, expect, test } from 'vitest'
import { knowledgeAllows } from '@/models/traveler_task'

describe('knowledgeAllows (the game server rule for a task a traveler can roll)', () => {
  const task = (requiredKnowledgeIds: number[], blockingKnowledgeIds: number[]) => ({
    requiredKnowledgeIds,
    blockingKnowledgeIds,
  })

  test('a task without a rule is allowed', () => {
    expect(knowledgeAllows(task([], []), new Set())).toBe(true)
  })

  test('every required knowledge must be acquired', () => {
    expect(knowledgeAllows(task([1, 2], []), new Set([1]))).toBe(false)
    expect(knowledgeAllows(task([1, 2], []), new Set([1, 2, 3]))).toBe(true)
  })

  test('any blocking knowledge acquired takes it out', () => {
    expect(knowledgeAllows(task([1], [3]), new Set([1, 3]))).toBe(false)
    expect(knowledgeAllows(task([], [3]), new Set([1]))).toBe(true)
  })
})
