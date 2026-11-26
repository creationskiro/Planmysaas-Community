import { NextRequest, NextResponse } from "next/server"
import { getSessionPayload } from "@/lib/jwt"
import { db } from "@/lib/db"

/**
 * POST /api/workspaces/[id]/leave
 *
 * Allows an invited or assigned team member to leave a shared workspace.
 * Owners cannot leave their own workspace (must transfer ownership or delete).
 */
export async function POST(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const payload = await getSessionPayload()
    if (!payload?.sub) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }

    const { id } = await params

    const workspace = await db.workspace.findUnique({
      where: { id },
      select: { id: true, name: true, ownerId: true },
    })

    if (!workspace) {
      return NextResponse.json({ error: "Workspace not found" }, { status: 404 })
    }

    if (workspace.ownerId === payload.sub) {
      return NextResponse.json(
        { error: "Workspace owners cannot leave. You can delete the workspace or transfer ownership." },
        { status: 400 },
      )
    }

    const member = await db.workspaceMember.findUnique({
      where: {
        workspaceId_userId: {
          workspaceId: id,
          userId: payload.sub,
        },
      },
    })

    if (!member) {
      return NextResponse.json(
        { error: "You are not a member of this workspace" },
        { status: 404 },
      )
    }

    // Remove member from workspace and clean up any project-level memberships
    await db.$transaction([
      db.workspaceMember.delete({
        where: { id: member.id },
      }),
      db.projectMember.deleteMany({
        where: {
          userId: payload.sub,
          project: { workspaceId: id },
        },
      }),
      db.auditLog.create({
        data: {
          action: "WORKSPACE_MEMBER_LEFT",
          entityType: "Workspace",
          entityId: id,
          userId: payload.sub,
          meta: { workspaceName: workspace.name, role: member.role } as any,
        },
      }),
    ])

    return NextResponse.json({ ok: true, message: `Successfully left ${workspace.name}` })
  } catch (err: any) {
    console.error("[POST /api/workspaces/[id]/leave]", err)
    return NextResponse.json({ error: "Internal server error" }, { status: 500 })
  }
}
