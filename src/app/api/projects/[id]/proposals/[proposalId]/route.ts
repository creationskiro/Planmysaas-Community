/** GET one proposal, with its plan, its discussion and how many edits it staged. */

import { NextRequest, NextResponse } from "next/server"
import { verifyProjectOwnership } from "@/lib/project-guard"
import { getProposal } from "@/lib/backlog/proposal"

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string; proposalId: string }> }) {
  const { proposalId } = await params
  const guard = await verifyProjectOwnership(params as Promise<{ id: string }>)
  if (guard instanceof NextResponse) return guard

  const proposal = await getProposal(guard.project.id, proposalId)
  if (!proposal) return NextResponse.json({ error: "Proposal not found" }, { status: 404 })
  return NextResponse.json(proposal)
}
