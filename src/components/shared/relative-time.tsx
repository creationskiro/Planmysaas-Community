"use client"

/**
 * "3h ago" without a hydration mismatch.
 *
 * Computing "x ago" during render gives the server one answer and the browser,
 * a second later, another ("59m ago" → "1h ago"). React reports that as #418
 * and re-renders the page on the client — production, project overview,
 * 2026-09-17. Here the server and the first browser render both show the date
 * (formatted with a fixed locale and time zone); the relative wording appears
 * once the page is mounted, and keeps itself current.
 */

import { useSyncExternalStore } from "react"
import { formatDate } from "@/lib/format-stable"

export function relativeTime(then: number, now: number): string {
  const diff = (now - then) / 1000
  if (diff < 60)     return "just now"
  if (diff < 3600)   return `${Math.floor(diff / 60)}m ago`
  if (diff < 86400)  return `${Math.floor(diff / 3600)}h ago`
  if (diff < 604800) return `${Math.floor(diff / 86400)}d ago`
  return formatDate(then)
}

// A clock that ticks once a minute in the browser and is null on the server
// and during hydration, so both render the same text.
const subscribeMinute = (onTick: () => void) => {
  const t = setInterval(onTick, 60_000)
  return () => clearInterval(t)
}
const minuteNow = () => Math.floor(Date.now() / 60_000) * 60_000
const serverNow = () => null

/** Current time to the minute once mounted; null while server-rendering and
 *  hydrating. */
export function useNow(): number | null {
  return useSyncExternalStore(subscribeMinute, minuteNow, serverNow)
}

export function RelativeTime({ date }: { date: Date | string | number }) {
  const then = new Date(date).getTime()
  const now = useNow()
  if (!Number.isFinite(then)) return null
  return (
    <time dateTime={new Date(then).toISOString()} title={formatDate(then)}>
      {now === null ? formatDate(then) : relativeTime(then, now)}
    </time>
  )
}
