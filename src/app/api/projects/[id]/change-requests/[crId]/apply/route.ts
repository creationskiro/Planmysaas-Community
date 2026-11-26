/**
 * POST /api/projects/[id]/change-requests/[crId]/apply
 *
 * Turns an approved change request into proposed edits on the actual records
 * it affects — features, architecture nodes, decisions, initiatives — and
 * stages each one for review at /pending.
 *
 * Nothing is written to the project here. The founder accepts or rejects each
 * proposed edit, and every one carries its own before/after snapshot, so a
 * change that lands badly is undone one record at a time rather than by
 * regenerating a whole stage.
 */

import { NextRequest, NextResponse } from "next/server"
import { db } from "@/lib/db"
import { verifyProjectOwnership } from "@/lib/project-guard"
import { preflightOr402, chargeAndReturn } from "@/lib/credits/http"
import { applyChangeRequest } from "@/lib/change-requests/apply"
import { startRun } from "@/lib/ai/usage-context"

export const maxDuration = 120

export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string; crId: string }> }) {
  const { crId } = await params
  const guard = await verifyProjectOwnership(params as Promise<{ id: string }>)
  if (guard instanceof NextResponse) return guard
  if (!guard.canRunAI || !guard.canWrite) {
    return NextResponse.json({ error: "Your role does not permit applying change requests." }, { status: 403 })
  }
  const { project, userId } = guard as any

  const cr = await db.changeRequest.findFirst({
    where: { id: crId, projectId: project.id },
    select: { id: true, title: true, status: true },
  })
  if (!cr) return NextResponse.json({ error: "Change request not found" }, { status: 404 })
  if (cr.status === "rejected") {
    return NextResponse.json({ error: "This change request was rejected — reopen it before applying." }, { status: 409 })
  }

  // One AI pass over the project's records; priced like the other small
  // surgical actions rather than a stage regeneration.
  const block = await preflightOr402({ workspaceId: project.workspaceId, action: "decisions", projectId: project.id })
  if (block) return block

  // One metered run: this request's model calls and its charge share an id.
  startRun({ action: "project.change-request", workspaceId: project.workspaceId, userId, projectId: project.id })

  // A Nova session is what pending changes hang off. Reuse the project's most
  // recent one so a founder's proposals stay in one place; create one if this
  // project has never had a session.
  const existing = await db.novaSession.findFirst({
    where: { projectId: project.id },
    orderBy: { createdAt: "desc" },
    select: { id: true },
  })
  const sessionId = existing?.id ?? (await db.novaSession.create({
    data: {
      project: { connect: { id: project.id } },
      user: { connect: { id: userId } },
      kind: "user_chat",
      // Proposals only — this session never writes to the project itself.
      permissionMode: "read-only",
      systemPrompt: "Change requests applied to this project's plan.",
    },
    select: { id: true },
  })).id

  try {
    const result = await applyChangeRequest({ projectId: project.id, changeRequestId: crId, sessionId })

    if (result.staged > 0) {
      await chargeAndReturn({ workspaceId: project.workspaceId, action: "decisions", projectId: project.id, userId })
      // The request has now reached the plan; mark it so the backlog shows it.
      await db.changeRequest.update({ where: { id: crId }, data: { status: "applied" } }).catch(() => null)
    }

    return NextResponse.json({
      ok: true,
      staged: result.staged,
      skipped: result.skipped,
      summary: result.summary,
      reviewHref: `/app/projects/${project.id}/pending`,
    })
  } catch (e: any) {
    return NextResponse.json({ error: e?.message ?? "Could not apply this change request." }, { status: 500 })
  }
}
