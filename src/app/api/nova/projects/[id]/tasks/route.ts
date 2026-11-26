/**
 * GET /api/nova/projects/[id]/tasks
 *
 * Paginated list of NovaTask rows for a project. Used by the dedicated
 * Task Registry UI at /app/projects/[id]/tasks (P1.1).
 *
 * Query params:
 *   status        — comma-separated subset of {queued|running|complete|failed|stuck}
 *                   default: all
 *   kind          — exact match (e.g. "architecture.regenerate"), default any
 *   limit         — 1..100 (default 50)
 *   beforeMs      — cursor: only tasks with createdAt strictly less than this
 *                   (older). Used for "load more" pagination.
 *
 * Response:
 *   { tasks: [...], counts: { byStatus, total }, hasMore: boolean, projectId }
 *
 * Auth: cookie session via verifyProjectOwnership.
 *
 * Companion to:
 *   - GET /api/nova/tasks/[id]                  poll a single task
 *   - GET /api/nova/projects/[id]/events/stream live event SSE
 */

import { NextRequest, NextResponse } from "next/server"
import { verifyProjectOwnership } from "@/lib/project-guard"
import { withErrorLog } from "@/lib/observability/wrap"
import { db } from "@/lib/db"

const VALID_STATUSES = ["queued", "running", "complete", "failed", "stuck"] as const
type TaskStatus = (typeof VALID_STATUSES)[number]

export const GET = withErrorLog(
  async (req: NextRequest, { params }: { params: Promise<{ id: string }> }) => {
    const guard = await verifyProjectOwnership(params)
    if (guard instanceof NextResponse) return guard
    const { project } = guard

    const url = new URL(req.url)

    // Parse + validate query params.
    const limitRaw = parseInt(url.searchParams.get("limit") ?? "50", 10)
    const limit    = Math.min(Math.max(Number.isFinite(limitRaw) ? limitRaw : 50, 1), 100)

    const statusParam = url.searchParams.get("status")
    let statusFilter: TaskStatus[] | undefined
    if (statusParam) {
      const parts = statusParam.split(",").map(s => s.trim()).filter(Boolean)
      const valid = parts.filter((s): s is TaskStatus => (VALID_STATUSES as readonly string[]).includes(s))
      if (valid.length > 0) statusFilter = valid
    }

    const kind = url.searchParams.get("kind") ?? undefined

    const beforeMsRaw = url.searchParams.get("beforeMs")
    const beforeMs    = beforeMsRaw ? parseInt(beforeMsRaw, 10) : undefined
    const beforeDate  = beforeMs && Number.isFinite(beforeMs) ? new Date(beforeMs) : undefined

    // Fetch one extra row so we can detect hasMore without a second query.
    const rows = await db.novaTask.findMany({
      where: {
        projectId: project.id,
        ...(statusFilter ? { status: { in: statusFilter } } : {}),
        ...(kind          ? { kind }                         : {}),
        ...(beforeDate    ? { createdAt: { lt: beforeDate } } : {}),
      },
      orderBy: { createdAt: "desc" },
      take: limit + 1,
      select: {
        id: true, kind: true, status: true,
        startedAt: true, finishedAt: true, createdAt: true,
        costUsd: true, tokensUsed: true, refineCount: true,
        error: true,
        // input + output excluded from list view — fetched on detail open.
      },
    })

    const hasMore = rows.length > limit
    const tasks   = hasMore ? rows.slice(0, limit) : rows

    // Per-status counts across the FULL project (not just this page).
    // Cheap aggregate query.
    const counts = await db.novaTask.groupBy({
      by: ["status"],
      where:   { projectId: project.id },
      _count:  { _all: true },
    }).catch(() => [])

    const byStatus: Record<string, number> = {}
    for (const c of counts) byStatus[c.status] = c._count._all
    const total = Object.values(byStatus).reduce((a, b) => a + b, 0)

    return NextResponse.json(
      {
        tasks,
        counts: { byStatus, total },
        hasMore,
        nextCursor: hasMore && tasks.length > 0 ? tasks[tasks.length - 1].createdAt.getTime() : null,
        projectId: project.id,
      },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    )
  },
)
