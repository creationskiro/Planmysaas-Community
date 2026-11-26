/**
 * GET  /api/nova/projects/[id]/branches?sessionId=…   → list branches under a session
 * POST /api/nova/projects/[id]/branches               → create + spawn a new branch
 *
 * Spec §24, P2.7 — Branch Exploration. Premium-tier feature; gating
 * lives upstream (subscription check should be added here once the
 * feature flag is wired — for now we enforce the per-session 3-branch
 * cap inside fork.ts).
 */

import { NextRequest, NextResponse } from "next/server"
import { z } from "zod"
import { withErrorLog } from "@/lib/observability/wrap"
import { verifyProjectOwnership } from "@/lib/project-guard"
import { db } from "@/lib/db"

import { createBranchAndSpawn } from "@/lib/nova/branches/fork"
import { listBranchesForProject, listBranchesForSession } from "@/lib/nova/branches/repo"
import { FORKABLE_KINDS, type ForkableKind } from "@/lib/nova/branches/types"

const ContextOverrideSchema = z.object({
  extraPrompt:     z.string().max(1000).optional(),
  targetAudience:  z.string().max(200).optional(),
  excludedModules: z.array(z.string().max(80)).max(20).optional(),
  techConstraints: z.string().max(400).optional(),
}).strict()

const PostSchema = z.object({
  parentSessionId: z.string().min(1),
  name:            z.string().min(1).max(80),
  contextOverride: ContextOverrideSchema,
  kinds:           z.array(z.enum(FORKABLE_KINDS as readonly [ForkableKind, ...ForkableKind[]])).min(1).max(FORKABLE_KINDS.length),
}).strict()

export const GET = withErrorLog(
  async (req: NextRequest, { params }: { params: Promise<{ id: string }> }) => {
    const guard = await verifyProjectOwnership(params)
    if (guard instanceof NextResponse) return guard
    const { project } = guard

    const url = new URL(req.url)
    const sessionId = url.searchParams.get("sessionId")

    if (sessionId) {
      // Session-scoped — bind to project to prevent cross-project peeks.
      const session = await db.novaSession.findUnique({
        where:  { id: sessionId },
        select: { projectId: true },
      })
      if (!session || session.projectId !== project.id) {
        return NextResponse.json({ error: "Session not found in this project" }, { status: 404 })
      }
      const branches = await listBranchesForSession(sessionId)
      return NextResponse.json(
        { branches, projectId: project.id, sessionId },
        { status: 200, headers: { "Cache-Control": "no-store" } },
      )
    }

    // Project-wide — every branch under any session of this project.
    const branches = await listBranchesForProject(project.id)
    return NextResponse.json(
      { branches, projectId: project.id, sessionId: null },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    )
  },
)

export const POST = withErrorLog(
  async (req: NextRequest, { params }: { params: Promise<{ id: string }> }) => {
    const guard = await verifyProjectOwnership(params)
    if (guard instanceof NextResponse) return guard
    const { project, userId, canRunAI } = guard

    if (!canRunAI) {
      return NextResponse.json(
        { error: "Your role doesn't permit running AI generations on this project." },
        { status: 403 },
      )
    }

    let raw: unknown
    try { raw = await req.json() } catch {
      return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 })
    }
    const parsed = PostSchema.safeParse(raw)
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid input", details: parsed.error.format() }, { status: 400 })
    }

    const result = await createBranchAndSpawn(parsed.data, {
      userId,
      workspaceId: project.workspaceId,
      projectId:   project.id,
    })

    if (!result.ok) {
      const status = result.reason === "cap-reached"           ? 409
                   : result.reason === "session-not-found"      ? 404
                   : result.reason === "no-kinds"               ? 400
                   : result.reason === "paid-tier-required"     ? 402
                   : result.reason === "insufficient-credits"   ? 402
                                                                : 400
      return NextResponse.json({ error: result.reason, details: result.details }, { status })
    }

    return NextResponse.json(
      { branchId: result.branchId, spawned: result.spawned, skipped: result.skipped },
      { status: 201, headers: { "Cache-Control": "no-store" } },
    )
  },
)
