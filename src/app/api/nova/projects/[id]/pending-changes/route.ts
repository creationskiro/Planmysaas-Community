/**
 * GET  /api/nova/projects/[id]/pending-changes  — list pending changes
 * POST /api/nova/projects/[id]/pending-changes  — apply or reject a batch
 *
 * Gating:
 *   - Auth via verifyProjectOwnership (cookie session).
 *   - GET: requires canRead (any role with project access).
 *   - POST apply:  requires canWrite (editor+).
 *   - POST reject: requires canWrite (editor+) — rejecting is also a
 *     write-intent action.
 *
 * POST body:
 *   { action: "apply" | "reject", changeIds: string[], reason?: string }
 */

import { NextRequest, NextResponse } from "next/server"
import { db } from "@/lib/db"
import { verifyProjectOwnership, requireProjectCapability } from "@/lib/project-guard"
import { withErrorLog } from "@/lib/observability/wrap"
import { applyMany, rejectMany } from "@/lib/nova/pending-changes"
import { writeLesson } from "@/lib/nova/lessons"

// ─── GET — list ───────────────────────────────────────────────────────

export const GET = withErrorLog(
  async (_req: NextRequest, { params }: { params: Promise<{ id: string }> }) => {
    const guard = await verifyProjectOwnership(params)
    if (guard instanceof NextResponse) return guard
    const { project } = guard

    const changes = await db.novaPendingChange.findMany({
      where: { projectId: project.id },
      orderBy: { createdAt: "desc" },
      take: 200,  // cap in case of runaway session; UI paginates above this
      select: {
        id:           true,
        sessionId:    true,
        taskId:       true,
        branchId:     true,
        targetTable:  true,
        targetId:     true,
        op:           true,
        oldValue:     true,
        newValue:     true,
        appliedAt:    true,
        rejectedAt:   true,
        rejectReason: true,
        createdAt:    true,
      },
    })

    // Convenience buckets for the UI: pending vs. applied vs. rejected.
    const pending  = changes.filter(c => !c.appliedAt && !c.rejectedAt)
    const applied  = changes.filter(c => !!c.appliedAt)
    const rejected = changes.filter(c => !!c.rejectedAt)

    return NextResponse.json({
      changes,
      pending,
      applied,
      rejected,
      counts: {
        total:    changes.length,
        pending:  pending.length,
        applied:  applied.length,
        rejected: rejected.length,
      },
    }, {
      headers: { "Cache-Control": "no-store" },
    })
  },
)

// ─── POST — apply / reject batch ──────────────────────────────────────

interface PostBody {
  action:    "apply" | "reject"
  changeIds: string[]
  reason?:   string
}

function parseBody(raw: unknown): { ok: true; body: PostBody } | { ok: false; error: string } {
  if (!raw || typeof raw !== "object") return { ok: false, error: "Body must be JSON object" }
  const r = raw as Record<string, unknown>
  if (r.action !== "apply" && r.action !== "reject") {
    return { ok: false, error: "action must be 'apply' or 'reject'" }
  }
  if (!Array.isArray(r.changeIds)) {
    return { ok: false, error: "changeIds must be array of strings" }
  }
  if (r.changeIds.length === 0) {
    return { ok: false, error: "changeIds must be non-empty" }
  }
  if (r.changeIds.length > 100) {
    return { ok: false, error: "Batch too large (max 100 per call)" }
  }
  for (const id of r.changeIds) {
    if (typeof id !== "string" || id.length < 5) {
      return { ok: false, error: "changeIds must be non-empty strings" }
    }
  }
  return {
    ok: true,
    body: {
      action:    r.action,
      changeIds: r.changeIds as string[],
      reason:    typeof r.reason === "string" ? r.reason.slice(0, 500) : undefined,
    },
  }
}

export const POST = withErrorLog(
  async (req: NextRequest, { params }: { params: Promise<{ id: string }> }) => {
    // Auth: requireProjectCapability is a superset of verifyProjectOwnership.
    const guard = await requireProjectCapability(params, "canWrite")
    if (guard instanceof NextResponse) return guard
    const { project, userId } = guard

    const raw = await req.json().catch(() => null)
    const parsed = parseBody(raw)
    if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 })
    const body = parsed.body

    // Defense-in-depth: verify every changeId actually belongs to THIS
    // project. Prevents ID-guessing attacks across workspaces.
    const rows = await db.novaPendingChange.findMany({
      where: { id: { in: body.changeIds }, projectId: project.id },
      select: { id: true },
    })
    const foundIds = new Set(rows.map(r => r.id))
    const rejectedInput = body.changeIds.filter(id => !foundIds.has(id))
    const validIds      = body.changeIds.filter(id => foundIds.has(id))

    if (validIds.length === 0) {
      return NextResponse.json(
        { error: "No valid changeIds for this project", unknown: rejectedInput },
        { status: 404 },
      )
    }

    const results = body.action === "apply"
      ? await applyMany(validIds, userId)
      : await rejectMany(validIds, body.reason)

    const okCount     = results.filter(r => r.ok).length
    const failCount   = results.filter(r => !r.ok).length

    // ── Self-learning hook (spec §20) ────────────────────────────────
    // When the user rejects with a reason, capture it as a NovaLesson so
    // future sessions know to avoid the same proposal pattern. Best-effort
    // — never blocks the API response. Skipped on apply (positive-outcome
    // capture lands when we wire critic auto-spawn in #8.x).
    if (body.action === "reject" && body.reason && body.reason.trim().length >= 8) {
      // Pull table+op for the rejected rows so the lesson is contextual.
      const rejectedRows = await db.novaPendingChange.findMany({
        where: { id: { in: validIds.filter((_, i) => results[i]?.ok) } },
        select: { targetTable: true, op: true, sessionId: true },
      }).catch(() => [])
      const tablesOps = Array.from(new Set(rejectedRows.map(r => `${r.op}:${r.targetTable}`))).join(", ")
      const sourceSession = rejectedRows[0]?.sessionId
      void writeLesson({
        workspaceId:    project.workspaceId,
        projectId:      project.id,
        userId,
        agentId:        "nova",
        kind:           "negative_outcome",
        observation:    `User rejected proposal(s): ${tablesOps || "(unknown shape)"}.`,
        recommendation: `Avoid that pattern in future. User reason: ${body.reason}`,
        confidence:     0.6,                      // user-explicit signal warrants higher start
        sourceSessionId: sourceSession ?? undefined,
      })
    }

    return NextResponse.json({
      action: body.action,
      results,
      counts: {
        requested: body.changeIds.length,
        accepted:  validIds.length,
        unknown:   rejectedInput.length,
        ok:        okCount,
        failed:    failCount,
      },
    }, {
      status: failCount > 0 ? 207 : 200,  // 207 Multi-Status for partial fail
    })
  },
)
