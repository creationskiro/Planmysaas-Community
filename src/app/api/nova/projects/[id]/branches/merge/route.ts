/**
 * POST /api/nova/projects/[id]/branches/merge
 *
 * Cherry-pick merge for branch exploration (spec §24.1, P2.7 follow-up).
 *
 * Request body:
 *   { picks: Array<{ branchId: string; kind: string }> }
 *
 * Each pick says "from branch X, take the regenerate output of kind Y as
 * the winner." We:
 *   1. Validate every (branchId, kind) belongs to a complete task in this project
 *   2. Mark the source branch as "winning" (status flip)
 *   3. Archive all sibling branches under the same parent session as
 *      "user-discarded" (per branch they weren't picked from)
 *   4. Emit nova.branch.merged events
 *
 * Note on artifact promotion: regenerate tools already write versions
 * to the project (architecture/features/phases/tech_design/prompts) as
 * `status="draft"` rows. Cherry-pick here is a BOOKKEEPING merge — the
 * winning branch's outputs stay as drafts (the existing per-stage page
 * has its own "Promote to active" affordance). Future enhancement:
 * auto-promote on merge.
 */

import { NextRequest, NextResponse } from "next/server"
import { z } from "zod"
import { withErrorLog } from "@/lib/observability/wrap"
import { verifyProjectOwnership } from "@/lib/project-guard"
import { db } from "@/lib/db"

import { archiveBranch } from "@/lib/nova/branches/repo"
import { FORKABLE_KINDS, type ForkableKind } from "@/lib/nova/branches/types"
import { emitEvent } from "@/lib/nova/events"

const PostSchema = z.object({
  picks: z.array(z.object({
    branchId: z.string().min(1),
    kind:     z.enum(FORKABLE_KINDS as readonly [ForkableKind, ...ForkableKind[]]),
  })).min(1).max(20),
}).strict()

interface MergeResult {
  winners:    Array<{ branchId: string; kind: string; taskId: string }>
  archived:   string[]                              // sibling branches archived
  notFound:   Array<{ branchId: string; kind: string; reason: string }>
  parentSessionIds: string[]
}

export const POST = withErrorLog(
  async (req: NextRequest, { params }: { params: Promise<{ id: string }> }) => {
    const guard = await verifyProjectOwnership(params)
    if (guard instanceof NextResponse) return guard
    const { project, canWrite } = guard

    if (!canWrite) {
      return NextResponse.json({ error: "Your role doesn't permit merging branches." }, { status: 403 })
    }

    let raw: unknown
    try { raw = await req.json() } catch {
      return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 })
    }
    const parsed = PostSchema.safeParse(raw)
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid input", details: parsed.error.format() }, { status: 400 })
    }

    // Reject duplicate kind picks — one winner per kind.
    const seenKinds = new Set<string>()
    for (const p of parsed.data.picks) {
      if (seenKinds.has(p.kind)) {
        return NextResponse.json({ error: `Duplicate pick for kind "${p.kind}" — pick exactly one branch per kind.` }, { status: 400 })
      }
      seenKinds.add(p.kind)
    }

    // Resolve each (branchId, kind) → most recent complete task. Validates
    // ownership in the same query (branch.projectId = this project).
    const result: MergeResult = { winners: [], archived: [], notFound: [], parentSessionIds: [] }
    const winningBranchIds = new Set<string>()
    const parentSessionIds = new Set<string>()

    for (const pick of parsed.data.picks) {
      const branch = await db.novaSessionBranch.findFirst({
        where:  { id: pick.branchId, projectId: project.id },
        select: { id: true, parentSessionId: true, status: true },
      })
      if (!branch) {
        result.notFound.push({ ...pick, reason: "branch not found in this project" })
        continue
      }
      const task = await db.novaTask.findFirst({
        where:   { branchId: branch.id, kind: pick.kind, status: "complete" },
        orderBy: { finishedAt: "desc" },
        select:  { id: true },
      })
      if (!task) {
        result.notFound.push({ ...pick, reason: `no complete ${pick.kind} task on this branch` })
        continue
      }
      result.winners.push({ branchId: branch.id, kind: pick.kind, taskId: task.id })
      winningBranchIds.add(branch.id)
      parentSessionIds.add(branch.parentSessionId)
    }

    if (result.winners.length === 0) {
      return NextResponse.json(
        { error: "No valid picks — see notFound[]", notFound: result.notFound },
        { status: 400 },
      )
    }

    // Mark winning branches as "winning". Use updateMany so a single SQL
    // round-trip handles all of them.
    await db.novaSessionBranch.updateMany({
      where: { id: { in: Array.from(winningBranchIds) } },
      data:  { status: "winning", lastActivityAt: new Date() },
    })

    // Archive sibling branches under each parent session that weren't picked.
    // (Keeps the 3-active cap healthy + signals "decision made" in the UI.)
    for (const sessionId of parentSessionIds) {
      const siblings = await db.novaSessionBranch.findMany({
        where:  {
          parentSessionId: sessionId,
          status:          "exploring",
          id:              { notIn: Array.from(winningBranchIds) },
        },
        select: { id: true },
      })
      for (const s of siblings) {
        const ok = await archiveBranch(s.id, "merged")
        if (ok) result.archived.push(s.id)
      }
      result.parentSessionIds.push(sessionId)
    }

    // Single merged-event per merge call, summarising the action.
    void emitEvent({
      projectId: project.id,
      type:      "nova.branch.merged",
      severity:  "info",
      payload: {
        pickedCount:    result.winners.length,
        archivedCount:  result.archived.length,
        kinds:          result.winners.map(w => w.kind),
        winningBranches: Array.from(winningBranchIds),
      },
    })

    return NextResponse.json(result, { status: 200 })
  },
)
