/**
 * POST /api/projects/[id]/proposals/[proposalId]/approve
 *
 * The founder has read the plan and agreed. This is where credits are spent:
 * a second pass works out the actual field values and stages each edit for
 * review, tagged with the proposal so they can be accepted together or one at
 * a time.
 *
 * Still nothing is written to the project. Staging is not applying.
 */

import { NextRequest, NextResponse } from "next/server"
import { db } from "@/lib/db"
import { verifyProjectOwnership, requireProjectCapability } from "@/lib/project-guard"
import { preflightOr402, chargeAndReturn } from "@/lib/credits/http"
import { getProposal, setProposalStatus } from "@/lib/backlog/proposal"
import { stageProposal } from "@/lib/backlog/stage"
import { startRun } from "@/lib/ai/usage-context"

export const maxDuration = 180

export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string; proposalId: string }> }) {
  const { proposalId } = await params
  const guard = await requireProjectCapability(params as Promise<{ id: string }>, "canWrite")
  if (guard instanceof NextResponse) return guard
  const { project, userId } = guard as any

  const proposal = await getProposal(project.id, proposalId)
  if (!proposal) return NextResponse.json({ error: "Proposal not found" }, { status: 404 })
  if (proposal.status === "staged" || proposal.status === "applied") {
    return NextResponse.json({ error: "This proposal has already been approved." }, { status: 409 })
  }
  if (!proposal.plan || proposal.plan.plannedEdits.length === 0) {
    return NextResponse.json({ error: "This plan does not change anything yet." }, { status: 409 })
  }

  const block = await preflightOr402({ workspaceId: project.workspaceId, action: "decisions", projectId: project.id })
  if (block) return block

  // One metered run: this request's model calls and its charge share an id.
  startRun({ action: "project.proposal", workspaceId: project.workspaceId, userId, projectId: project.id })

  const existing = await db.novaSession.findFirst({
    where: { projectId: project.id }, orderBy: { createdAt: "desc" }, select: { id: true },
  })
  const sessionId = existing?.id ?? (await db.novaSession.create({
    data: {
      project: { connect: { id: project.id } },
      user: { connect: { id: userId } },
      kind: "user_chat",
      permissionMode: "read-only",
      systemPrompt: "Backlog proposals applied to this project's plan.",
    },
    select: { id: true },
  })).id

  try {
    const result = await stageProposal({ proposal, sessionId })
    if (result.staged > 0) {
      await chargeAndReturn({ workspaceId: project.workspaceId, action: "decisions", projectId: project.id, userId })
      await setProposalStatus(project.id, proposalId, "staged")
    }
    return NextResponse.json({
      ok: true,
      staged: result.staged,
      skipped: result.skipped,
      reviewHref: `/app/projects/${project.id}/pending`,
    })
  } catch (e: any) {
    return NextResponse.json({ error: e?.message ?? "Could not stage this proposal." }, { status: 500 })
  }
}
