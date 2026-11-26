/**
 * GET /api/nova/projects/[id]/events
 *
 * Paginated activity log. Returns the most recent N NovaEvent rows for
 * the project, optionally filtered by severity or type prefix.
 *
 * Query params:
 *   limit       — 1..200 (default 50)
 *   severity    — "info" | "warning" | "error" (optional)
 *   type        — startsWith filter, e.g. "nova.task." (optional)
 *   sinceMs     — only events strictly newer than this unix-ms (optional)
 *
 * Companion to the /stream endpoint (SSE long-poll). Use this for the
 * initial page load + manual "load more"; use /stream for live updates.
 */

import { NextRequest, NextResponse } from "next/server"
import { verifyProjectOwnership } from "@/lib/project-guard"
import { withErrorLog } from "@/lib/observability/wrap"
import { listEvents, type NovaEventSeverity } from "@/lib/nova/events"

export const GET = withErrorLog(
  async (req: NextRequest, { params }: { params: Promise<{ id: string }> }) => {
    const guard = await verifyProjectOwnership(params)
    if (guard instanceof NextResponse) return guard
    const { project } = guard

    const url = new URL(req.url)
    const limitRaw = parseInt(url.searchParams.get("limit") ?? "50", 10)
    const limit    = Math.min(Math.max(Number.isFinite(limitRaw) ? limitRaw : 50, 1), 200)

    const severityParam = url.searchParams.get("severity")
    const severity: NovaEventSeverity | undefined =
      severityParam === "info" || severityParam === "warning" || severityParam === "error"
        ? severityParam
        : undefined

    const typePrefix = url.searchParams.get("type") ?? undefined
    const sinceMsRaw = url.searchParams.get("sinceMs")
    const sinceMs    = sinceMsRaw ? parseInt(sinceMsRaw, 10) : undefined

    const events = await listEvents({
      projectId: project.id,
      limit,
      severity,
      typePrefix: typePrefix && typePrefix.startsWith("nova.") ? typePrefix : undefined,
      sinceMs:   sinceMs && Number.isFinite(sinceMs) ? sinceMs : undefined,
    })

    return NextResponse.json(
      { events, count: events.length, projectId: project.id },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    )
  },
)
