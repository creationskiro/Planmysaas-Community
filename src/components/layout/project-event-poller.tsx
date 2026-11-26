"use client"

/**
 * ProjectEventPoller
 *
 * Mounted inside the project layout. Polls for BuildEvents on the current
 * project and fires toast notifications. Also triggers a Next.js router
 * refresh so pages auto-reflect completed generation without a manual reload.
 */
import { useParams, useRouter } from "next/navigation"
import { useCallback } from "react"
import { useBuildEvents } from "@/hooks/use-build-events"

// Map event type → which page data to refresh
const PAGE_REFRESH_EVENTS = new Set([
  "product_definition_generated",
  "architecture_generated",
  "features_generated",
  "phases_generated",
  "prompts_generated",
  "technical_design_generated",
  "frontend_blueprint_generated",
  "documentation_generated",
  "research_completed",
  "analysis_completed",
  "generation_complete",
  "initiatives_generated",
  "decisions_generated",
  "event_flows_generated",
])

export function ProjectEventPoller() {
  const params = useParams()
  const router = useRouter()
  const projectId = params?.id as string | undefined

  const onComplete = useCallback((eventType: string) => {
    if (PAGE_REFRESH_EVENTS.has(eventType)) {
      // Soft refresh: re-runs server components for the current URL
      router.refresh()
    }
  }, [router])

  useBuildEvents(projectId, { onComplete, enabled: !!projectId })

  return null
}
