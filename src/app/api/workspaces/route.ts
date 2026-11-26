import { NextRequest, NextResponse } from "next/server"
import { getSessionPayload } from "@/lib/jwt"
import { db } from "@/lib/db"

import { slugify } from "@/lib/utils"
import { asWorkspaceMode } from "@/lib/workspaces/types"

async function getDbUser() {
  const payload = await getSessionPayload()
  if (!payload) return null
  return db.user.findUnique({ where: { id: payload.sub } })
}

// GET /api/workspaces — list workspaces for current user with role and ownership details
export async function GET() {
  try {
    const user = await getDbUser()
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

    const workspaces = await db.workspace.findMany({
      where: {
        OR: [
          { ownerId: user.id },
          { members: { some: { userId: user.id } } },
        ],
        deletedAt: null,
      },
      include: {
        owner: {
          select: { id: true, name: true, email: true, avatarUrl: true },
        },
        members: {
          where: { userId: user.id },
          select: { id: true, role: true, joinedAt: true },
        },
        _count: { select: { projects: { where: { deletedAt: null } }, members: true } },
      },
      orderBy: { createdAt: "asc" },
    })

    const formatted = workspaces.map(ws => {
      const isOwner = ws.ownerId === user.id
      const memberRecord = ws.members[0]
      const role = isOwner ? "owner" : (memberRecord?.role || "member")

      return {
        ...ws,
        isOwner,
        role,
        memberId: memberRecord?.id ?? null,
        joinedAt: memberRecord?.joinedAt ?? ws.createdAt,
        owner: {
          id: ws.owner.id,
          name: ws.owner.name,
          email: ws.owner.email,
          avatarUrl: ws.owner.avatarUrl,
        },
        projectCount: ws._count.projects,
        memberCount: Math.max(1, ws._count.members),
      }
    })

    return NextResponse.json(formatted)
  } catch (err: any) {
    console.error("[GET /api/workspaces]", err)
    return NextResponse.json({ error: "Internal server error" }, { status: 500 })
  }
}

// POST /api/workspaces — create a new workspace
export async function POST(req: NextRequest) {
  try {
    const user = await getDbUser()
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

    const { name, workspaceType, mode: rawMode } = await req.json()
    const trimmedName = typeof name === "string" ? name.trim() : ""
    if (!trimmedName) return NextResponse.json({ error: "Workspace name is required" }, { status: 400 })
    if (trimmedName.length > 80) return NextResponse.json({ error: "Workspace name must be 80 characters or less" }, { status: 400 })

    // Accept either `workspaceType` (onboarding-style label like "Startup Team")
    // OR `mode` (canonical DB value like "startup"). Both get normalized via
    // the shared workspace-type registry (userflow audit F04/F05).
    const mode = asWorkspaceMode(rawMode ?? workspaceType ?? "solo")

    const baseSlug = slugify(trimmedName)
    let slug = baseSlug, counter = 1
    while (await db.workspace.findUnique({ where: { slug } })) {
      slug = `${baseSlug}-${counter++}`
    }

    // Atomic create (userflow audit F06): workspace + member row together.
    // Prior code created only the workspace and relied on self-heal in
    // lib/workspaces/access.ts — worked but broke the invariant "every
    // workspace has at least one member row at birth."
    //
    // Additional workspaces (not the primary signup workspace) do not receive
    // the 100-credit signup bonus. Set credits to 0 explicitly so the ledger
    // invariant (sum(CreditLedger.delta) == Workspace.credits) holds.
    const workspace = await db.$transaction(async tx => {
      const ws = await tx.workspace.create({
        data: {
          name: trimmedName,
          slug,
          ownerId: user.id,
          mode,
          // Credits and plan are the account's (lib/billing/account.ts) — a
          // new workspace draws on the same balance and brings none of its own.
        },
        include: { _count: { select: { projects: { where: { deletedAt: null } } } } },
      })
      await tx.workspaceMember.create({
        data: { workspaceId: ws.id, userId: user.id, role: "owner" },
      })
      return ws
    })

    return NextResponse.json(workspace, { status: 201 })
  } catch (err: any) {
    console.error("[POST /api/workspaces]", err)
    return NextResponse.json({ error: "Internal server error" }, { status: 500 })
  }
}
