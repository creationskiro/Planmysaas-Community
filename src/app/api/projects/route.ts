import { NextRequest, NextResponse } from "next/server"
import { getSessionPayload } from "@/lib/jwt"
import { db } from "@/lib/db"
import { getActiveWorkspaceId } from "@/lib/actions/workspace"
import { z } from "zod"
import { planLimits, nextPlanAbove, PLANS } from "@/lib/credits/plans"

// 2026-05-30 — strict validation-gated project creation.
//
// Direct project creation (the legacy wizard / chat flow) was retired in
// favour of "validate an idea, then promote it". The product decision:
// every Project on PlanMySaaS must be backed by a real validation report
// so downstream blueprint generation (Architecture, Features, Phases) has
// concrete evidence instead of skinny wizard-form fields.
//
// 2026-09-25 — reopened, deliberately and narrowly.
//
// Validation-first stays the default and the recommended path: the picker
// leads with it, and this endpoint is reached only from a secondary control
// behind a confirmation. But refusing outright sent founders who had already
// done their thinking elsewhere back through a fifteen-minute flow to
// re-derive what they knew, and a 410 with no alternative is not a product
// decision, it is a dead end.
//
// What keeps the original concern honest is that a project created here is
// stamped `origin: "direct"` and therefore KEEPS the grounding stage: the
// in-project Idea page and the Research/Analysis generators on /validation are
// how it earns the evidence a promoted project gets from its report. A
// promoted project is stamped "validated" and those are hidden, because it
// already has them. Neither path ends up with a shell project — they just
// gather evidence at different times.
//
// The promote endpoint is still `/api/ideas/[id]/promote`.
// Spec: docs/idea-validation/10-UNIFIED-ENTRY-FLOW.md §6.

const SHORT = 120

// Field allowlist + caps. Anything not named here is ignored rather than
// written, so a client cannot set `origin`, `status` or a workspace id.
import { getRole } from "@/lib/team/roles"

const createProjectSchema = z.object({
  name:        z.string().trim().min(2, "Give the project a name of at least 2 characters").max(80),
  category:    z.string().trim().max(SHORT).optional(),
  projectType: z.string().trim().max(SHORT).optional(),
  description: z.string().trim().max(2000).optional(),
})

async function getDbUser() {
  const payload = await getSessionPayload()
  if (!payload) return null
  return db.user.findUnique({ where: { id: payload.sub } })
}

// GET /api/projects — list projects for current workspace
export async function GET() {
  try {
    const user = await getDbUser()
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

    const activeWorkspaceId = await getActiveWorkspaceId()
    if (!activeWorkspaceId) return NextResponse.json({ error: "No active workspace selected" }, { status: 400 })

    const workspace = await db.workspace.findUnique({
      where: { id: activeWorkspaceId },
      select: { id: true, ownerId: true, members: { select: { userId: true, role: true } } },
    })
    if (!workspace) return NextResponse.json({ error: "Workspace not found" }, { status: 404 })

    const isOwner = workspace.ownerId === user.id
    const currentMember = workspace.members.find(m => m.userId === user.id)
    if (!isOwner && !currentMember) return NextResponse.json({ error: "Forbidden" }, { status: 403 })

    const role = isOwner ? "owner" : (currentMember?.role ?? "viewer")
    const canSeeAll = role === "owner" || role === "admin"

    const projects = await db.project.findMany({
      where: { 
        workspaceId: activeWorkspaceId,
        ...(canSeeAll ? {} : { members: { some: { userId: user.id } } }),
        status: { not: "archived" },
      },
      orderBy: { createdAt: "desc" },
      select: {
        id: true, name: true, description: true, category: true,
        projectType: true, status: true, createdAt: true, updatedAt: true,
      },
    })
    return NextResponse.json(projects)
  } catch (err: any) {
    return NextResponse.json({ error: err?.message ?? "Internal server error" }, { status: 500 })
  }
}

// POST /api/projects — create a project WITHOUT a validation report.
export async function POST(req: NextRequest) {
  try {
    const user = await getDbUser()
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

    const activeWorkspaceId = await getActiveWorkspaceId()
    if (!activeWorkspaceId) {
      return NextResponse.json({ error: "No active workspace selected" }, { status: 400 })
    }

    const workspace = await db.workspace.findUnique({
      where: { id: activeWorkspaceId },
      select: { id: true, ownerId: true, owner: { select: { plan: true } }, members: { select: { userId: true, role: true } } }, // plan is the account's
    })
    if (!workspace) return NextResponse.json({ error: "Workspace not found" }, { status: 404 })

    const isOwner = workspace.ownerId === user.id
    const currentMember = workspace.members.find(m => m.userId === user.id)
    if (!isOwner && !currentMember) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 })
    }

    const role = isOwner ? "owner" : (currentMember?.role ?? "viewer")
    const roleCfg = getRole(role)
    if (!roleCfg.canCreateProjects) {
      return NextResponse.json(
        { error: "Your role does not have permission to create projects in this workspace" },
        { status: 403 },
      )
    }

    // Same cap, same wording shape as promotion — skipping validation must not
    // also skip the plan's project limit.
    const limits = planLimits(workspace.owner.plan ?? "free")
    if (limits.projects !== null) {
      const projectCount = await db.project.count({
        where: { workspaceId: workspace.id, status: { not: "archived" } },
      })
      if (projectCount >= limits.projects) {
        const upgrade = nextPlanAbove(workspace.owner.plan ?? "free")
        return NextResponse.json({
          error: `You've reached the ${PLANS[(workspace.owner.plan as keyof typeof PLANS) ?? "free"].label} plan limit of ${limits.projects} project${limits.projects === 1 ? "" : "s"}. Upgrade to ${upgrade ? PLANS[upgrade].label : "Team"} to create more.`,
          code: "project_limit",
          limit: limits.projects,
          requiredPlan: upgrade,
          requiredPlanLabel: upgrade ? PLANS[upgrade].label : undefined,
        }, { status: 402 })
      }
    }

    let body: unknown
    try {
      body = await req.json()
    } catch {
      return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 })
    }

    const parsed = createProjectSchema.safeParse(body)
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid request", code: "invalid_body" },
        { status: 400 },
      )
    }
    const input = parsed.data

    const baseSlug = input.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "")
    const slug = `${baseSlug || "project"}-${Date.now().toString(36)}`

    const project = await db.project.create({
      data: {
        workspaceId: workspace.id,
        name:        input.name.trim(),
        slug,
        category:    input.category ?? null,
        projectType: input.projectType ?? null,
        description: input.description ?? null,
        status:      "active",
        // The whole point of this route. Read by the sidebar, the idea page and
        // both generation endpoints.
        origin:      "direct",
      },
      select: { id: true, slug: true, name: true, origin: true },
    })

    // The legacy ProjectIdea row older generators read. Created empty here —
    // the founder fills it on /app/projects/[id]/idea, which is the next stop.
    await db.projectIdea.create({
      data: {
        projectId:         project.id,
        targetPlatform:    [],
        keyFeatures:       [],
        advancedFeatures:  [],
        completenessScore: 0,
      },
    })

    return NextResponse.json(
      { ...project, nextUrl: `/app/projects/${project.id}/idea` },
      { status: 201 },
    )
  } catch (err: any) {
    return NextResponse.json({ error: err?.message ?? "Failed to create project" }, { status: 500 })
  }
}
