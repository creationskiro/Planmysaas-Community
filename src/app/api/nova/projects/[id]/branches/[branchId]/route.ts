/**
 * GET    /api/nova/projects/[id]/branches/[branchId]   → branch detail + compare items
 * DELETE /api/nova/projects/[id]/branches/[branchId]   → archive (user-discarded)
 *
 * Compare items = the spawned NovaTask outputs grouped by kind, so the
 * UI can render side-by-side without follow-up queries.
 */

import { NextRequest, NextResponse } from "next/server"
import { withErrorLog } from "@/lib/observability/wrap"
import { verifyProjectOwnership } from "@/lib/project-guard"

import { archiveBranch, getBranch, getBranchCompareItems } from "@/lib/nova/branches/repo"

export const GET = withErrorLog(
  async (_req: NextRequest, { params }: { params: Promise<{ id: string; branchId: string }> }) => {
    const guard = await verifyProjectOwnership(params)
    if (guard instanceof NextResponse) return guard
    const { project } = guard

    const { branchId } = await params
    const branch = await getBranch(branchId)
    if (!branch || branch.projectId !== project.id) {
      return NextResponse.json({ error: "Branch not found" }, { status: 404 })
    }

    const compare = await getBranchCompareItems(branchId)
    return NextResponse.json(
      { branch, compare },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    )
  },
)

export const DELETE = withErrorLog(
  async (_req: NextRequest, { params }: { params: Promise<{ id: string; branchId: string }> }) => {
    const guard = await verifyProjectOwnership(params)
    if (guard instanceof NextResponse) return guard
    const { project, canWrite } = guard

    if (!canWrite) {
      return NextResponse.json({ error: "Your role doesn't permit archiving branches." }, { status: 403 })
    }

    const { branchId } = await params
    const branch = await getBranch(branchId)
    if (!branch || branch.projectId !== project.id) {
      return NextResponse.json({ error: "Branch not found" }, { status: 404 })
    }

    const ok = await archiveBranch(branchId, "user-discarded")
    if (!ok) {
      return NextResponse.json({ error: "Branch already archived" }, { status: 409 })
    }
    return NextResponse.json({ ok: true }, { status: 200 })
  },
)
