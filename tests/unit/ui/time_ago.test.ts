import { createElement } from 'react'
import { renderToString } from 'react-dom/server'
import { afterEach, describe, expect, test, vi } from 'vitest'
import { TimeAgo } from '@/components/ui/time_ago'

describe('TimeAgo', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  test('the server draws the same text at any time, so the hydration matches it', () => {
    const value = new Date('2026-11-30T17:05:00Z')
    vi.useFakeTimers({ now: new Date('2026-11-30T17:05:24Z') })
    const first = renderToString(createElement(TimeAgo, { value }))
    vi.setSystemTime(new Date('2026-11-30T17:06:25Z'))

    expect(renderToString(createElement(TimeAgo, { value }))).toBe(first)
    expect(first).toContain('em 30/11/2026 às 14:05')
    expect(first).toContain('dateTime="2026-11-30T17:05:00.000Z"')
  })

  test('nothing without a date', () => {
    expect(renderToString(createElement(TimeAgo, { value: null }))).toBe('')
  })
})
