/**
 * Who is using the app right now.
 *
 * The app sends a heartbeat (POST /api/presence) about once a minute while a
 * tab is visible, which keeps User.lastActiveAt fresh. "Online" means active
 * within ONLINE_WINDOW_MS. The admin users list, its "Online now" filter, the
 * dashboard's Live now card and the topbar chip all read this one rule.
 *
 * The old "online" flag counted unexpired Session rows, but sign-in is JWT and
 * nothing creates Session rows, so every user always showed offline.
 */
export const HEARTBEAT_MS = 60_000
export const ONLINE_WINDOW_MS = 2 * 60_000

export function onlineCutoff(now = Date.now()): Date {
  return new Date(now - ONLINE_WINDOW_MS)
}

export function isOnline(lastActiveAt: Date | string | null | undefined, now = Date.now()): boolean {
  if (!lastActiveAt) return false
  return now - new Date(lastActiveAt).getTime() < ONLINE_WINDOW_MS
}
