/**
 * GET /api/nova/tasks/[id]
 *
 * Poll a NovaTask by id. Used by:
 *   - Nova chat UI: waits for a `*.regenerate` to finish before updating
 *     the pipeline-stage view
 *   - External MCP clients: can poll to know when a long-running generation
 *     is done
 *   - /doctor command: can report stuck tasks
 *
 * Returns the task row with sanitized fields. The full `input` payload is
 * echoed back (useful for retry / debug) but redacted-internal fields are
 * already not stored in the first place (credit keys, session cookies).
 *
 * Auth: cookie session + project-scope check so a user can only poll tasks
 * belonging to projects in their workspaces.
 */

import { NextRequest, NextResponse } from "next/server"
import { verifyProjectOwnership } from "@/lib/project-guard"
import { withErrorLog } from "@/lib/observability/wrap"
import { db } from "@/lib/db"
import { getTask } from "@/lib/nova/tasks/runner"

export const GET = withErrorLog(
  async (_req: NextRequest, { params }: { params: Promise<{ id: string }> }) => {
    const { id } = await params

    // Pull the task + its projectId so we can scope the ownership check.
    const task = await db.novaTask.findUnique({
      where:  { id },
      select: { projectId: true },
    }).catch(() => null)

    if (!task) {
      return NextResponse.json({ error: "Task not found" }, { status: 404 })
    }

    // Re-verify ownership via the task's projectId. verifyProjectOwnership
    // expects a Promise<{id}> so we wrap.
    const guard = await verifyProjectOwnership(
      Promise.resolve({ id: task.projectId }),
    )
    if (guard instanceof NextResponse) return guard

    const row = await getTask(id)
    if (!row) return NextResponse.json({ error: "Task disappeared" }, { status: 404 })

    // Derive a few convenience fields so the client doesn't have to.
    const durationMs =
      row.startedAt && row.finishedAt
        ? row.finishedAt.getTime() - row.startedAt.getTime()
        : row.startedAt
          ? Date.now() - row.startedAt.getTime()
          : null

    return NextResponse.json(
      { ...row, durationMs },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    )
  },
)
