'use client'

import { useSyncExternalStore } from 'react'
import { formatAgo, formatDateTime } from '@/lib/format'

const noSubscribe = () => () => {}
// Whole seconds: React reads it twice in a row and expects the same value
const currentSecond = () => Math.floor(Date.now() / 1000)

/**
 * "há 25 segundos". The server and the browser's hydration never share the
 * same "now", so both draw the absolute time ("em 30/11/2026 às 14:05") and
 * the browser switches to the relative one right after hydrating. A later
 * mount draws the relative one at once. It does not tick: it updates when its
 * parent renders again.
 */
export function TimeAgo({ value }: { value: Date | null }) {
  const second = useSyncExternalStore(noSubscribe, currentSecond, () => null)
  if (!value) return null

  return (
    <time dateTime={value.toISOString()}>
      {second === null ? `em ${formatDateTime(value)}` : formatAgo(value, new Date(second * 1000))}
    </time>
  )
}
