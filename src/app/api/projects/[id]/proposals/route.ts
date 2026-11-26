/**
 * GET  /api/projects/[id]/proposals   list them
 * POST /api/projects/[id]/proposals   write a plan for a request
 *
 * Proposing is free, by design. Reading what the system intends to do is the
 * step that makes the rest safe, and charging for it would teach founders to
 * skip it — the credits are taken when the plan reaches the project, not when
 * it is written.
 */

import { NextRequest, NextResponse } from "next/server"
import { verifyProjectOwnership, requireProjectCapability } from "@/lib/project-guard"
import { createProposal, listProposals, type ProposalSource } from "@/lib/backlog/proposal"
import { planChange } from "@/lib/backlog/planner"
import { startRun } from "@/lib/ai/usage-context"

export const maxDuration = 120

const SOURCES = new Set(["feedback", "bug", "improvement", "change_request", "chat"])

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await verifyProjectOwnership(params)
  if (guard instanceof NextResponse) return guard
  return NextResponse.json(await listProposals(guard.project.id))
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await requireProjectCapability(params, "canWrite")
  if (guard instanceof NextResponse) return guard
  const { project, userId } = guard as any

  const body = await req.json().catch(() => ({}))
  const request = String(body?.request ?? "").trim()
  if (request.length < 5) {
    return NextResponse.json({ error: "Say what you want changed." }, { status: 400 })
  }

  const source: ProposalSource = {
    type: SOURCES.has(body?.sourceType) ? body.sourceType : "chat",
    id: typeof body?.sourceId === "string" ? body.sourceId : undefined,
    request: request.slice(0, 2_000),
  }

  // Its own run, free like the discussion that follows; applying the plan
  // is what is charged (approve).
  startRun({ action: "backlog.plan", workspaceId: project.workspaceId, userId, projectId: project.id })

  try {
    const plan = await planChange({ projectId: project.id, source })
    const proposal = await createProposal({
      projectId:   project.id,
      workspaceId: project.workspaceId,
      userId,
      source,
      plan,
    })
    return NextResponse.json(proposal)
  } catch (e: any) {
    return NextResponse.json({ error: e?.message ?? "Could not plan this change." }, { status: 500 })
  }
}
