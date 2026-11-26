// ────────────────────────────────────────────────────────────────────────────
// Stale-chunk self-heal.
//
// Every deploy rotates the content-hashed chunk filenames. A tab open since
// before the deploy still holds the OLD names in memory, so the moment it
// lazy-loads a route it 404s on a chunk that no longer exists. That is not a
// code bug — it is a tab that needs a fresh document — and the fix is to give
// it one before the reader ever sees a broken page.
//
// This lived inside GlobalErrorHook, which only sees `window.onerror` and
// `unhandledrejection`. A chunk that fails during React's render surfaces at
// an error boundary instead, and those two boundaries knew nothing about any
// of this: they showed the error screen and filed a bug report. Eight of the
// ten client errors open in /admin/errors are that path. One definition, used
// by all three, is the whole point of this file.
// ────────────────────────────────────────────────────────────────────────────

/** Both bundlers' wordings. Turbopack says "Failed to load chunk X from module
 *  N"; webpack says "Loading chunk N failed". The app builds with Turbopack
 *  now, and the noise list still only carried webpack's phrasing — which is
 *  exactly why these were being reported as bugs. */
export function isChunkLoadError(message: string, stack?: string | null): boolean {
  const blob = `${message}\n${stack ?? ""}`
  return /Failed to load chunk .+ from module \d+/i.test(blob)
    || /Loading (CSS )?chunk [\w./~-]+ failed/i.test(blob)
    || /\bChunkLoadError\b/.test(blob)
}

/** Guards against a reload loop. A few quick misses in the same tab mean the
 *  chunk is genuinely missing rather than stale, and that IS worth reporting.
 *
 *  The guard used to be a flag that was never cleared: a tab got exactly one
 *  self-heal for its whole life. This app deploys several times a day, so the
 *  second deploy a long-lived tab lived through showed the error screen and
 *  filed a bug report instead of reloading. It is now a window: up to
 *  RELOAD_MAX_ATTEMPTS reloads within RELOAD_WINDOW_MS, spaced out so a reload
 *  that lands mid-rollout (new document, chunk served by the old container)
 *  gets another go once the switch has finished. After the window a later
 *  deploy starts a fresh count. */
const RELOAD_GUARD_KEY = "pms:chunk-reload"
const RELOAD_WINDOW_MS = 2 * 60_000
const RELOAD_MAX_ATTEMPTS = 3
const RELOAD_DELAYS_MS = [0, 2_000, 6_000]

type ReloadGuard = { first: number; count: number; last: number }

/** Two handlers (window.onerror and an error boundary) often see the same
 *  failure; the second must not spend another attempt. */
const SAME_FAILURE_MS = 1_500

function readGuard(now: number): ReloadGuard | null {
  const raw = sessionStorage.getItem(RELOAD_GUARD_KEY)
  if (!raw) return null
  try {
    const g = JSON.parse(raw) as Partial<ReloadGuard>
    if (typeof g.first !== "number" || typeof g.count !== "number") return null
    return now - g.first < RELOAD_WINDOW_MS ? { first: g.first, count: g.count, last: g.last ?? g.first } : null
  } catch {
    return null
  }
}

/**
 * Returns true when it has started (or scheduled) a recovery navigation — the
 * caller should then swallow the error and render nothing, because the
 * document is on its way out. Returns false when this is not a chunk error, or
 * when this tab has used up its attempts, in which case the caller reports as
 * usual.
 */
export function recoverFromChunkError(message: string, stack?: string | null): boolean {
  if (typeof window === "undefined") return false
  if (!isChunkLoadError(message, stack)) return false
  try {
    const now = Date.now()
    const guard = readGuard(now) ?? { first: now, count: 0, last: 0 }
    if (guard.count > 0 && now - guard.last < SAME_FAILURE_MS) return true  // already recovering
    if (guard.count >= RELOAD_MAX_ATTEMPTS) return false
    const delay = RELOAD_DELAYS_MS[guard.count] ?? RELOAD_DELAYS_MS[RELOAD_DELAYS_MS.length - 1]
    sessionStorage.setItem(RELOAD_GUARD_KEY, JSON.stringify({ first: guard.first, count: guard.count + 1, last: now }))
    // Cache-bust rather than plain reload(). A reload is allowed to serve the
    // document from cache, and a cached document names the very chunks that
    // just 404'd — so the "recovery" reproduced the failure and the second
    // occurrence got reported as a real error. Chunk errors kept arriving for
    // two weeks after the first self-heal shipped because of this.
    const u = new URL(window.location.href)
    u.searchParams.set("_r", now.toString(36))
    const go = () => window.location.replace(u.toString())
    if (delay > 0) window.setTimeout(go, delay)
    else go()
    return true
  } catch {
    return false
  }
}
