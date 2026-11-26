import { NextRequest, NextResponse } from "next/server"
import { getSessionPayload } from "@/lib/jwt"
import { db } from "@/lib/db"
import { revalidatePath } from "next/cache"
import { requireProjectCapability } from "@/lib/project-guard"
import { getRole, type TeamRole } from "@/lib/team/roles"

async function getAuthUser() {
  const payload = await getSessionPayload()
  if (!payload) return null
  return db.user.findUnique({ where: { id: payload.sub }, select: { id: true } })
}

// ─── GET: Get a single project ───────────────────────────────────────────────
export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await getAuthUser()
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

    const { id } = await params
    const project = await getProjectWithAuth(id, user.id)
    if (!project) return NextResponse.json({ error: "Project not found" }, { status: 404 })

    return NextResponse.json(project)
  } catch (err: any) {
    return NextResponse.json({ error: err?.message ?? "Internal server error" }, { status: 500 })
  }
}

async function getProjectWithAuth(projectId: string, userId: string) {
  const project = await db.project.findUnique({
    where: { id: projectId },
    select: {
      id: true, name: true, slug: true, workspaceId: true, category: true,
      projectType: true, description: true, targetAudience: true,
      businessModel: true, targetPlatform: true, techStack: true,
      designDirection: true, status: true,
      // The sidebar reads this to decide whether this project has a grounding
      // stage (Idea / Research / Analysis) at all.
      origin: true,
    },
  })
  if (!project) return null

  const workspace = await db.workspace.findUnique({
    where: { id: project.workspaceId },
    select: { ownerId: true, members: { select: { userId: true, role: true } } },
  })
  if (!workspace) return null

  const isOwner = workspace.ownerId === userId
  const member = workspace.members.find(m => m.userId === userId)
  if (!isOwner && !member) return null

  const wsRole: TeamRole = isOwner ? "owner" : ((member?.role as TeamRole) ?? "viewer")
  let effectiveRole: TeamRole = wsRole
  if (wsRole !== "owner" && wsRole !== "admin") {
    const pm = await db.projectMember.findUnique({
      where: { projectId_userId: { projectId, userId } },
      select: { id: true, role: true },
    })
    if (!pm) return null
    if (wsRole === "viewer" || pm.role === "viewer") {
      effectiveRole = "viewer"
    } else if (pm.role) {
      effectiveRole = pm.role as TeamRole
    }
  }

  const roleCfg = getRole(effectiveRole)

  return {
    ...project,
    currentUserRole: effectiveRole,
    canWrite: roleCfg.canEditProjects,
    canRunAI: roleCfg.canRunAIActions,
    canDelete: roleCfg.canDeleteProjects,
    canExport: roleCfg.canExport,
  }
}

// ─── DELETE: Delete a project and all related data ───────────────────────────
export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    // Enforces workspace access AND the `canDelete` role flag so a viewer
    // or editor cannot wipe the project + every artifact. Only roles whose
    // config returns canDeleteProjects=true reach the cascade below.
    const guard = await requireProjectCapability(params, "canDelete")
    if (guard instanceof NextResponse) return guard
    const { project } = guard
    const { id } = project

    // Delete child records first, then project.
    // Children with onDelete:Cascade (nodes, edges, specs, phases, items)
    // are auto-deleted when their parent version is deleted.
    // One call. `db.project.delete()` is rewritten by the soft-delete
    // extension into `UPDATE ... SET deletedAt = now()`, and every read through
    // `db` filters tombstoned projects from here on, so the project disappears
    // from lists, pickers and counts immediately.
    //
    // The eleven child tables this used to wipe first are deliberately left
    // alone. Hard-deleting the architecture, specs, phases and prompts while
    // tombstoning the project would leave a thirty-day "recovery" window that
    // restores an empty shell — the paid work would already be gone. They go
    // together, for real, when /api/cron/purge-soft-deleted removes the row
    // after 30 days and the cascades take the children with it.
    await db.project.delete({ where: { id } })

    revalidatePath("/app/dashboard")
    revalidatePath("/app/projects")

    return NextResponse.json({ success: true })
  } catch (err: any) {
    console.error("[DELETE /api/projects/[id]]", err)
    return NextResponse.json({ error: err?.message ?? "Failed to delete project" }, { status: 500 })
  }
}

// ─── POST: Duplicate a project ───────────────────────────────────────────────
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await getAuthUser()
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

    const { id } = await params
    const body = await req.json().catch(() => ({}))
    const action = body.action as string

    if (action === "duplicate") {
      const project = await getProjectWithAuth(id, user.id)
      if (!project) return NextResponse.json({ error: "Project not found" }, { status: 404 })
      const roleCfg = getRole(project.currentUserRole)
      if (!roleCfg.canCreateProjects) {
        return NextResponse.json({ error: "Your role does not permit creating projects in this workspace" }, { status: 403 })
      }

      const newSlug = `${project.slug}-copy-${Date.now().toString(36)}`
      const newProject = await db.project.create({
        data: {
          workspaceId: project.workspaceId,
          name: `${project.name} (Copy)`,
          slug: newSlug,
          category: project.category,
          projectType: project.projectType,
          description: project.description,
          targetAudience: project.targetAudience,
          businessModel: project.businessModel,
          targetPlatform: project.targetPlatform as string[],
          techStack: project.techStack as string[],
          designDirection: project.designDirection,
          status: "active",
        },
      })

      // Copy the idea if exists
      const idea = await db.projectIdea.findFirst({ where: { projectId: id } })
      if (idea) {
        await db.projectIdea.create({
          data: {
            projectId: newProject.id,
            problemStatement: idea.problemStatement,
            targetAudience: idea.targetAudience,
            businessModel: idea.businessModel,
            targetPlatform: idea.targetPlatform as string[],
            keyFeatures: idea.keyFeatures as string[],
            advancedFeatures: idea.advancedFeatures as string[],
            designDirection: idea.designDirection,
            techPrefs: idea.techPrefs,
            completenessScore: idea.completenessScore,
          },
        })
      }

      revalidatePath("/app/dashboard")
      revalidatePath("/app/projects")

      return NextResponse.json(newProject, { status: 201 })
    }

    if (action === "move") {
      const targetWorkspaceId = body.targetWorkspaceId as string
      if (!targetWorkspaceId) return NextResponse.json({ error: "targetWorkspaceId required" }, { status: 400 })

      const project = await getProjectWithAuth(id, user.id)
      if (!project) return NextResponse.json({ error: "Project not found" }, { status: 404 })
      if (!project.canDelete || !project.canWrite) {
        return NextResponse.json({ error: "Only project administrators can move projects" }, { status: 403 })
      }

      // Verify user has access to target workspace
      const targetWs = await db.workspace.findUnique({
        where: { id: targetWorkspaceId },
        select: { ownerId: true, members: { select: { userId: true, role: true } } },
      })
      if (!targetWs) return NextResponse.json({ error: "Target workspace not found" }, { status: 404 })
      const targetMember = targetWs.members.find(m => m.userId === user.id)
      const canManageTarget = targetWs.ownerId === user.id || targetMember?.role === "owner" || targetMember?.role === "admin"
      if (!canManageTarget) return NextResponse.json({ error: "No admin access to target workspace" }, { status: 403 })

      await db.project.update({
        where: { id },
        data: { workspaceId: targetWorkspaceId },
      })

      revalidatePath("/app/dashboard")
      revalidatePath("/app/projects")

      return NextResponse.json({ success: true })
    }

    if (action === "copy") {
      const targetWorkspaceId = body.targetWorkspaceId as string
      if (!targetWorkspaceId) return NextResponse.json({ error: "targetWorkspaceId required" }, { status: 400 })

      const project = await getProjectWithAuth(id, user.id)
      if (!project) return NextResponse.json({ error: "Project not found" }, { status: 404 })
      const roleCfg = getRole(project.currentUserRole)
      if (!roleCfg.canCreateProjects) {
        return NextResponse.json({ error: "Your role does not permit copying projects" }, { status: 403 })
      }

      const targetWs = await db.workspace.findUnique({
        where: { id: targetWorkspaceId },
        select: { ownerId: true, members: { select: { userId: true, role: true } } },
      })
      if (!targetWs) return NextResponse.json({ error: "Target workspace not found" }, { status: 404 })
      const targetMember = targetWs.members.find(m => m.userId === user.id)
      const canManageTarget = targetWs.ownerId === user.id || targetMember?.role === "owner" || targetMember?.role === "admin"
      if (!canManageTarget) return NextResponse.json({ error: "No admin access to target workspace" }, { status: 403 })

      const newSlug = `${project.slug}-copy-${Date.now().toString(36)}`
      const newProject = await db.project.create({
        data: {
          workspaceId: targetWorkspaceId,
          name: `${project.name} (Copy)`,
          slug: newSlug,
          category: project.category,
          projectType: project.projectType,
          description: project.description,
          targetAudience: project.targetAudience,
          businessModel: project.businessModel,
          targetPlatform: project.targetPlatform as string[],
          techStack: project.techStack as string[],
          designDirection: project.designDirection,
          status: "active",
        },
      })

      const idea = await db.projectIdea.findFirst({ where: { projectId: id } })
      if (idea) {
        await db.projectIdea.create({
          data: {
            projectId: newProject.id,
            problemStatement: idea.problemStatement,
            targetAudience: idea.targetAudience,
            businessModel: idea.businessModel,
            targetPlatform: idea.targetPlatform as string[],
            keyFeatures: idea.keyFeatures as string[],
            advancedFeatures: idea.advancedFeatures as string[],
            designDirection: idea.designDirection,
            techPrefs: idea.techPrefs,
            completenessScore: idea.completenessScore,
          },
        })
      }

      revalidatePath("/app/dashboard")
      revalidatePath("/app/projects")

      return NextResponse.json(newProject, { status: 201 })
    }

    return NextResponse.json({ error: "Invalid action" }, { status: 400 })
  } catch (err: any) {
    console.error("[POST /api/projects/[id]]", err)
    return NextResponse.json({ error: err?.message ?? "Failed" }, { status: 500 })
  }
}

// ─── PATCH: Rename / archive project ─────────────────────────────────────────
export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await getAuthUser()
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

    const { id } = await params
    const project = await getProjectWithAuth(id, user.id)
    if (!project) return NextResponse.json({ error: "Project not found" }, { status: 404 })

    // security audit 2026-10-14: viewers must not rename/archive; bound inputs.
    if (!project.canWrite) return NextResponse.json({ error: "Forbidden" }, { status: 403 })

    const body = await req.json().catch(() => null)
    if (!body || typeof body !== "object") return NextResponse.json({ error: "Invalid JSON" }, { status: 400 })
    const updates: Record<string, any> = {}

    if (body.name !== undefined) {
      const name = typeof body.name === "string" ? body.name.trim() : ""
      if (!name || name.length > 200) {
        return NextResponse.json({ error: "name must be 1-200 characters" }, { status: 400 })
      }
      updates.name = name
    }
    if (body.status !== undefined) {
      if (typeof body.status !== "string" || !["planning", "active", "paused", "archived"].includes(body.status)) {
        return NextResponse.json({ error: "Invalid status" }, { status: 400 })
      }
      updates.status = body.status
    }

    const updated = await db.project.update({ where: { id }, data: updates })

    revalidatePath("/app/dashboard")
    revalidatePath("/app/projects")

    return NextResponse.json(updated)
  } catch (err: any) {
    return NextResponse.json({ error: err?.message ?? "Failed" }, { status: 500 })
  }
}
