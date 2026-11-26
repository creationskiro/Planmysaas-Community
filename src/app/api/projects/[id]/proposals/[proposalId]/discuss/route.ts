/**
 * POST /api/projects/[id]/proposals/[proposalId]/discuss
 *
 * The founder replies; the plan is rewritten around what they said. Free, and
 * unlimited on purpose: iterating is the part that makes a plan worth reading,
 * and a per-round charge would stop people doing it.
 */

import { NextRequest, NextResponse } from "next/server"
import { verifyProjectOwnership, requireProjectCapability } from "@/lib/project-guard"
import { getProposal, reviseProposal, historyForPrompt } from "@/lib/backlog/proposal"
import { planChange } from "@/lib/backlog/planner"
import { startRun } from "@/lib/ai/usage-context"

export const maxDuration = 120

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string; proposalId: string }> }) {
  const { proposalId } = await params
  const guard = await requireProjectCapability(params as Promise<{ id: string }>, "canWrite")
  if (guard instanceof NextResponse) return guard
  const { project, userId } = guard

  const body = await req.json().catch(() => ({}))
  const reply = String(body?.message ?? "").trim()
  if (reply.length < 2) return NextResponse.json({ error: "Say what should change about the plan." }, { status: 400 })

  const proposal = await getProposal(project.id, proposalId)
  if (!proposal) return NextResponse.json({ error: "Proposal not found" }, { status: 404 })
  if (proposal.status === "applied") {
    return NextResponse.json({ error: "This proposal has already been applied." }, { status: 409 })
  }

  // Its own run — free (above), but its cost is still attributed.
  startRun({ action: "backlog.discuss", workspaceId: project.workspaceId, userId, projectId: project.id })

  try {
    const plan = await planChange({
      projectId: project.id,
      source:    proposal.source,
      history:   historyForPrompt(proposal),
      reply:     reply.slice(0, 2_000),
    })
    return NextResponse.json(await reviseProposal({
      projectId: project.id, id: proposalId, userMessage: reply, plan,
    }))
  } catch (e: any) {
    return NextResponse.json({ error: e?.message ?? "Could not revise the plan." }, { status: 500 })
  }
}
