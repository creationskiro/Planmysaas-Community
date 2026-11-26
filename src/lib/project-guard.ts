import { NextResponse } from "next/server"
import { getSessionPayload } from "@/lib/jwt"
import { db } from "@/lib/db"
import { getRole, type TeamRole } from "@/lib/team/roles"

/**
 * Verifies the requesting user can ACCESS this project.
 *
 * Access rules:
 *   - Workspace owner            → always allowed
 *   - Workspace member "admin"   → allowed on any project in the workspace
 *   - Workspace member "editor"  → only if ProjectMember row exists for them
 *   - Workspace member "viewer"  → only if ProjectMember row exists (read-only)
 *   - Any other state            → 403 Forbidden
 *
 * Returns: { userId, dbUser, project, role, canWrite, canRunAI }
 * Role is the user's WORKSPACE role ("owner" | "admin" | "editor" | "viewer");
 * callers that need to enforce "read-only viewer" can check `canWrite`.
 * Returns a 401/403/404 NextResponse when access is denied.
 */
export async function verifyProjectOwnership(
  params: Promise<{ id: string }>,
  _options: { includeWorkspace?: boolean } = {}
) {
  const payload = await getSessionPayload()
  if (!payload) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const { id: projectId } = await params

  const project = await db.project.findUnique({
    where: { id: projectId },
    include: {
      workspace: {
        include: {
          owner: true,
          members: { select: { userId: true, role: true } },
        },
      },
    },
  })
  if (!project) return NextResponse.json({ error: "Project not found" }, { status: 404 })

  const dbUser = await db.user.findUnique({ where: { id: payload.sub } })
  if (!dbUser) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const isOwner = project.workspace.ownerId === dbUser.id
  const member  = project.workspace.members.find(m => m.userId === dbUser.id)

  // Resolve the effective workspace role — owner always wins.
  const wsRole: TeamRole = isOwner ? "owner" : ((member?.role as TeamRole) ?? "viewer")
  if (!isOwner && !member) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 })
  }

  // Admin + Owner can hit any project in the workspace.
  // Editor + Viewer need a ProjectMember row that scopes them to THIS project.
  const needsProjectScope = wsRole === "editor" || wsRole === "viewer"
  let pmRole: TeamRole | null = null
  if (needsProjectScope) {
    const pm = await db.projectMember.findUnique({
      where: { projectId_userId: { projectId, userId: dbUser.id } },
      select: { id: true, role: true },
    })
    if (!pm) {
      return NextResponse.json({ error: "You don't have access to this project" }, { status: 403 })
    }
    pmRole = (pm.role as TeamRole) ?? null
  }

  // Effective role: If either wsRole or pmRole is "viewer", the effective role is strictly "viewer".
  let effectiveRole: TeamRole = wsRole
  if (pmRole) {
    if (wsRole === "viewer" || pmRole === "viewer") {
      effectiveRole = "viewer"
    } else {
      effectiveRole = pmRole
    }
  }

  const roleCfg = getRole(effectiveRole)
  return {
    userId: dbUser.id,
    dbUser,
    project,
    role: effectiveRole,
    canWrite:   roleCfg.canEditProjects,
    canRunAI:   roleCfg.canRunAIActions,
    canDelete:  roleCfg.canDeleteProjects,
    canExport:  roleCfg.canExport,
  }
}

/**
 * Higher-level guard used by mutating routes (POST/PUT/PATCH/DELETE that
 * change project data, or POST endpoints that trigger AI generation).
 *
 * Layered on top of `verifyProjectOwnership`: runs the same access check,
 * then enforces one of the role capability flags before returning. Keeps
 * each write route down to two lines of auth boilerplate:
 *
 *   const guard = await requireProjectCapability(params, "canWrite")
 *   if (guard instanceof NextResponse) return guard
 *
 * The capability names mirror the flags already surfaced by
 * `verifyProjectOwnership` so mismatches fail at the type level.
 */
type ProjectCapability = "canWrite" | "canRunAI" | "canDelete" | "canExport"

export async function requireProjectCapability(
  params: Promise<{ id: string }>,
  capability: ProjectCapability,
) {
  const guard = await verifyProjectOwnership(params)
  if (guard instanceof NextResponse) return guard
  if (!guard[capability]) {
    return NextResponse.json(
      { error: `Your role does not permit this action (${capability}).` },
      { status: 403 },
    )
  }
  return guard
}
