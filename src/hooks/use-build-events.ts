/**
 * hooks/use-build-events.ts
 *
 * Polls /api/projects/[id]/build-events?since=<ISO> every 3 seconds.
 * For every new BuildEvent received, fires a toast notification and calls
 * the optional onComplete handler so pages can auto-refresh their data.
 *
 * Usage:
 *   useBuildEvents(projectId, {
 *     onComplete: (type) => { if (type === "prompts_generated") fetchPacks() }
 *   })
 */
"use client"

import { useEffect, useRef, useCallback } from "react"
import { toast, updateToast } from "@/lib/toast"

const EVENT_LABELS: Record<string, { title: string; message: string }> = {
  product_definition_generated: { title: "Analysis complete",       message: "Product definition generated" },
  architecture_generated:       { title: "Architecture ready",      message: "System architecture generated" },
  features_generated:           { title: "Feature specs ready",     message: "All feature specifications generated" },
  phases_generated:             { title: "Phase plan ready",        message: "Development phase plan generated" },
  prompts_generated:            { title: "Prompt pack ready",       message: "All AI build prompts generated" },
  technical_design_generated:   { title: "Technical design ready",  message: "Data models, APIs, and services generated" },
  frontend_blueprint_generated: { title: "Frontend blueprint ready",message: "Pages, routes, and components planned" },
  documentation_generated:      { title: "Documentation ready",     message: "PRD and technical docs generated" },
  research_completed:           { title: "Research complete",       message: "Market research and competitor analysis done" },
  analysis_completed:           { title: "Analysis complete",       message: "Product analysis finished" },
  generation_complete:          { title: "Generation complete",     message: "Full blueprint generation finished" },
  initiatives_generated:        { title: "Initiatives ready",       message: "Strategic initiatives generated" },
  decisions_generated:          { title: "Decisions ready",         message: "Architecture decisions generated" },
  event_flows_generated:        { title: "Event flows ready",       message: "System event flows generated" },
}

const AUTOPILOT_STEPS: Record<string, string> = {
  product_definition:    "Generating product definition…",
  architecture:          "Building system architecture…",
  features:              "Writing feature specifications…",
  phases:                "Planning development phases…",
  prompts:               "Generating AI prompt pack…",
  technical_design:      "Designing data models and APIs…",
  frontend_blueprint:    "Mapping pages and components…",
  documentation:         "Writing product documentation…",
}

interface Options {
  /** Called on every completed BuildEvent — use to trigger data refetch */
  onComplete?: (eventType: string, meta?: any) => void
  /** Whether to actively poll (default true) */
  enabled?: boolean
}

export function useBuildEvents(projectId: string | null | undefined, opts: Options = {}) {
  const { onComplete, enabled = true } = opts
  const sinceRef = useRef(new Date().toISOString())
  const activeToasts = useRef<Map<string, string>>(new Map())
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null)

  const poll = useCallback(async () => {
    if (!projectId) return
    try {
      const res = await fetch(
        `/api/projects/${projectId}/autopilot?since=${encodeURIComponent(sinceRef.current)}`
      )
      if (!res.ok) return
      const events: Array<{ id: string; type: string; status: string; meta?: any; createdAt: string }> = await res.json()
      if (!events.length) return

      // Advance cursor to newest event timestamp
      sinceRef.current = events[events.length - 1].createdAt

      events.forEach(ev => {
        // Skip running/pending events — only handle completed or failed
        if (ev.status === "running" || ev.status === "pending") return

        const label = EVENT_LABELS[ev.type]
        const isError = ev.status === "error"

        if (isError) {
          toast({
            kind: "error",
            title: `${label?.title ?? ev.type} failed`,
            message: ev.meta?.error ?? "Something went wrong",
            duration: 6000,
          })
          // Still notify page so it can update error states
          onComplete?.(ev.type, ev.meta)
          return
        }

        // For ANY success event — trigger page refresh even without a label
        if (ev.status === "success") {
          onComplete?.(ev.type, ev.meta)
        }

        if (label) {
          // Check if there's a running autopilot toast to update
          const autopilotId = activeToasts.current.get("autopilot")
          if (autopilotId) {
            // Find the next step label in AUTOPILOT_STEPS
            const stepKeys = Object.keys(AUTOPILOT_STEPS)
            const doneIndex = stepKeys.findIndex(k => ev.type.startsWith(k))
            const progress = doneIndex >= 0 ? Math.round(((doneIndex + 1) / stepKeys.length) * 100) : undefined

            updateToast(autopilotId, {
              title: "Generating full pipeline…",
              message: label.title,
              progress,
            })
          } else {
            // Individual step toast
            toast({ kind: "success", title: label.title, message: label.message, duration: 4000 })
          }

          // Notify page to refresh its data
          onComplete?.(ev.type, ev.meta)
        }

        // Step started events
        if (ev.type === "step_started" && ev.meta?.step) {
          const msg = AUTOPILOT_STEPS[ev.meta.step] ?? `Starting ${ev.meta.step}…`
          const autopilotId = activeToasts.current.get("autopilot")
          if (autopilotId) {
            const stepKeys = Object.keys(AUTOPILOT_STEPS)
            const idx = stepKeys.indexOf(ev.meta.step)
            const progress = idx >= 0 ? Math.round((idx / stepKeys.length) * 100) : undefined
            updateToast(autopilotId, { message: msg, progress })
          }
        }
      })
    } catch (_) {}
  }, [projectId, onComplete])

  // Start autopilot progress toast for external callers
  const startProgressToast = useCallback((label = "Generating…") => {
    const id = toast({ kind: "progress", title: "Generate All", message: label, duration: 0 })
    activeToasts.current.set("autopilot", id)
    return id
  }, [])

  const finishProgressToast = useCallback((id: string, success: boolean) => {
    updateToast(id, {
      kind: success ? "success" : "error",
      title: success ? "Pipeline complete ✦" : "Pipeline failed",
      message: success ? "All artifacts generated. Prompt pack is ready." : "Some steps failed. Check individual sections.",
      progress: success ? 100 : undefined,
    })
    activeToasts.current.delete("autopilot")
  }, [])

  useEffect(() => {
    if (!enabled || !projectId) return
    intervalRef.current = setInterval(poll, 3000)
    return () => { if (intervalRef.current) clearInterval(intervalRef.current) }
  }, [enabled, projectId, poll])

  return { startProgressToast, finishProgressToast }
}
