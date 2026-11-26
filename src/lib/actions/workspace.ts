"use server"

import { cookies } from "next/headers"
import { getSessionPayload } from "@/lib/jwt"
import { db } from "@/lib/db"
import { getWorkspaceAccess } from "@/lib/workspaces/access"

const COOKIE_NAME = "active_workspace_id"
const COOKIE_MAX_AGE = 60 * 60 * 24 * 30 // 30 days

/**
 * Persist the active workspace for the current session. The target workspace
 * is access-checked against the caller first — a tampered request cannot
 * pivot onto a workspace the user has no role in.
 *
 * SECURITY: cookie is httpOnly so client JS cannot read or rewrite it. The
 * sidebar reads the active id via /api/workspaces/active instead.
 */
export async function setActiveWorkspace(workspaceId: string) {
  const payload = await getSessionPayload()
  if (!payload?.sub) return
  const access = await getWorkspaceAccess(workspaceId, payload.sub)
  if (!access) return
  const cookieStore = await cookies()
  cookieStore.set(COOKIE_NAME, workspaceId, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: COOKIE_MAX_AGE,
    path: "/",
  })
}

/**
 * Resolve the active workspace id FOR THE CURRENT USER, with authz baked in.
 *
 *   1. If cookie is set AND user has access → return that id.
 *   2. Else → fall back to the user's oldest owned/member workspace.
 *   3. Else (no workspace at all) → null.
 *
 * The cookie is *never* trusted blindly: a user who rewrites it (even though
 * it's now httpOnly — belt-and-suspenders) still only sees workspaces they
 * legitimately belong to. This closes the cross-tenant credit/plan leak
 * flagged in the 2026-04-19 userflow audit (P0-2).
 */
export async function getActiveWorkspaceId(): Promise<string | null> {
  const payload = await getSessionPayload()
  if (!payload?.sub) return null

  const cookieStore = await cookies()
  const cookieId = cookieStore.get(COOKIE_NAME)?.value ?? null
  if (cookieId) {
    const access = await getWorkspaceAccess(cookieId, payload.sub)
    if (access) return cookieId
  }

  const first = await db.workspace.findFirst({
    where: {
      OR: [
        { ownerId: payload.sub },
        { members: { some: { userId: payload.sub } } },
      ],
    },
    orderBy: { createdAt: "asc" },
    select: { id: true },
  })
  return first?.id ?? null
}
