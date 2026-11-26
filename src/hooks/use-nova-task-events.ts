/**
 * hooks/use-nova-task-events.ts
 *
 * Subscribes to the Nova SSE event stream for a project and fires a
 * callback when a `nova.task.complete` / `failed` event arrives whose
 * payload.kind matches the supplied filter.
 *
 * Use on artifact pages (architecture, features, phases, tech_design,
 * prompts) so they auto-refresh the moment Nova's background regenerate
 * task lands a new draft version — no more manual refresh-button click.
 *
 * Usage:
 *
 *   const projectId = useParams<{id:string}>().id
 *   useNovaTaskEvents(projectId, ["architecture.regenerate"], {
 *     onComplete: ({ kind, taskId }) => { void mutate() },
 *     onFailed:   ({ kind, error })  => { toast({ title: `${kind} failed`, kind: "error" }) },
 *   })
 *
 * Implementation notes:
 *   - One EventSource per (projectId, kindsKey) pair.
 *   - Pre-flight probe checks /api/nova/projects/[id]/events?limit=1 to
 *     distinguish 401 / 403 / 404 from genuine "stream broken." Without
 *     it, EventSource.onerror fires indistinguishably for all of those.
 *   - Auto-reconnect on stream close (the SSE route hard-closes at 290s
 *     so a long-lived page would otherwise stop receiving events).
 *   - `kinds` is matched against `event.payload.kind`. Empty array → fire
 *     for ANY task kind (rare; usually you want a specific one).
 */
"use client"

import { useEffect, useRef } from "react"

export interface NovaTaskEventInfo {
  kind:    string
  taskId?: string
  /** Full event payload — varies by event type. */
  payload: Record<string, unknown>
}

export interface UseNovaTaskEventsOptions {
  /** Fires on nova.task.complete whose payload.kind ∈ kinds (or always when kinds is empty). */
  onComplete?: (info: NovaTaskEventInfo) => void
  /** Fires on nova.task.failed (same kind matching as onComplete). */
  onFailed?:   (info: NovaTaskEventInfo) => void
  /** Fires on nova.task.started. Useful for showing a "regenerating…" pill. */
  onStarted?:  (info: NovaTaskEventInfo) => void
  /** When false, skips the stream entirely. Useful for gated/disabled pages. */
  enabled?:    boolean
}

export function useNovaTaskEvents(
  projectId: string | null | undefined,
  kinds:     readonly string[],
  options:   UseNovaTaskEventsOptions = {},
): void {
  // Stash the latest callbacks in a ref so we don't reopen the EventSource
  // every time the parent re-renders with new closures.
  const optsRef = useRef(options)
  optsRef.current = options

  // Stable string of kinds for the dep array.
  const kindsKey = kinds.slice().sort().join("|")

  useEffect(() => {
    if (!projectId) return
    if (options.enabled === false) return

    let es:        EventSource | null = null
    let cancelled = false
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null

    function dispatch(eventName: "nova.task.complete" | "nova.task.failed" | "nova.task.started", evt: MessageEvent): void {
      let parsed: Record<string, unknown> = {}
      try { parsed = JSON.parse(evt.data) } catch { return }
      const payload = (parsed.payload ?? {}) as Record<string, unknown>
      const kind    = typeof payload.kind === "string" ? payload.kind : ""
      // Filter — empty kinds[] means "any kind".
      if (kinds.length > 0 && !kinds.includes(kind)) return

      const info: NovaTaskEventInfo = {
        kind,
        taskId:  typeof parsed.taskId === "string" ? parsed.taskId : undefined,
        payload,
      }
      const cb = eventName === "nova.task.complete" ? optsRef.current.onComplete
              : eventName === "nova.task.failed"    ? optsRef.current.onFailed
                                                    : optsRef.current.onStarted
      cb?.(info)
    }

    function open() {
      if (cancelled) return

      // Pre-flight probe — surfaces 401 / 403 / 404 cleanly.
      fetch(`/api/nova/projects/${encodeURIComponent(projectId!)}/events?limit=1`, { cache: "no-store" })
        .then(probe => {
          if (cancelled || !probe.ok) return
          es = new EventSource(
            `/api/nova/projects/${encodeURIComponent(projectId!)}/events/stream?sinceMs=${Date.now()}`,
            { withCredentials: true },
          )
          es.addEventListener("nova.task.started",  e => dispatch("nova.task.started",  e as MessageEvent))
          es.addEventListener("nova.task.complete", e => dispatch("nova.task.complete", e as MessageEvent))
          es.addEventListener("nova.task.failed",   e => dispatch("nova.task.failed",   e as MessageEvent))

          // The server closes the stream every ~290s. Reconnect on natural
          // close so long-lived tabs keep receiving events. Capped backoff.
          es.addEventListener("close", () => {
            if (cancelled) return
            es?.close()
            es = null
            reconnectTimer = setTimeout(open, 1_500)
          })
          es.onerror = () => {
            if (cancelled) return
            es?.close()
            es = null
            // Modest backoff so a hard fault doesn't melt the browser.
            reconnectTimer = setTimeout(open, 5_000)
          }
        })
        .catch(() => { /* probe failed — give up silently, manual refresh still works */ })
    }

    open()

    return () => {
      cancelled = true
      if (reconnectTimer) clearTimeout(reconnectTimer)
      es?.close()
    }
    // kinds is intentionally NOT in the dep array — kindsKey is.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectId, kindsKey, options.enabled])
}
