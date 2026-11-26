// Idea-scoped access guard.
//
// Mirrors `project-guard.ts` but for the Idea entity, which is flat-scoped
// to a workspace (no per-idea member rows like Project has). Access rules:
//   - Workspace owner   → always allowed
//   - Workspace member  → always allowed (Idea is shared-workspace by default)
//   - Anyone else       → 404 (we deliberately don't 403 so attackers can't
//                              probe whether an idea id exists)
//
// 2026-05-16 — Added to support the idea-scoped upgrade-scanner endpoints
// (G.4.b–f). Routes use the same two-line pattern as project-guard:
//
//   const guard = await verifyIdeaAccess(params)
//   if (guard instanceof NextResponse) return guard
//   const { userId, idea } = guard

import { NextResponse } from "next/server"
import { getSessionPayload } from "@/lib/jwt"
import { db } from "@/lib/db"

export interface IdeaGuardSuccess {
  userId: string
  idea: {
    id: string
    workspaceId: string
    userId: string
    kind: string
    status: string
    deletedAt: Date | null
  }
}

export async function verifyIdeaAccess(
  params: Promise<{ id: string }>,
): Promise<IdeaGuardSuccess | NextResponse> {
  const payload = await getSessionPayload()
  if (!payload?.sub) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }
  if (payload.emailVerified === false) {
    return NextResponse.json({ error: "Verify your email first." }, { status: 403 })
  }

  const { id } = await params

  // Workspace-access folded into the where clause — same predicate used
  // by /api/ideas/[id]/route.ts and the rest of the Idea API. 404 (not
  // 403) on missing/inaccessible so an attacker can't probe ids.
  const idea = await db.idea.findFirst({
    where: {
      id,
      deletedAt: null,
      workspace: {
        deletedAt: null,
        OR: [
          { ownerId: payload.sub },
          { members: { some: { userId: payload.sub } } },
        ],
      },
    },
    select: {
      id: true,
      workspaceId: true,
      userId: true,
      kind: true,
      status: true,
      deletedAt: true,
    },
  })

  if (!idea) {
    return NextResponse.json({ error: "Idea not found" }, { status: 404 })
  }

  return { userId: payload.sub, idea }
}

/**
 * Variant that ALSO checks the idea's kind. Use for upgrade-only routes
 * — returns 400 if the idea is `kind="new"` so the caller doesn't have
 * to branch on shape inside every handler.
 */
export async function verifyIdeaAccessByKind(
  params: Promise<{ id: string }>,
  requiredKind: "new" | "upgrade",
): Promise<IdeaGuardSuccess | NextResponse> {
  const guard = await verifyIdeaAccess(params)
  if (guard instanceof NextResponse) return guard
  if (guard.idea.kind !== requiredKind) {
    return NextResponse.json(
      { error: `This endpoint requires an idea of kind "${requiredKind}" (got "${guard.idea.kind}").` },
      { status: 400 },
    )
  }
  return guard
}
