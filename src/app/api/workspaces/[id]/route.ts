import { rasterImageDataUrlError } from "@/lib/image-data-url"
import { NextRequest, NextResponse } from "next/server"
import { getSessionPayload } from "@/lib/jwt"
import { db } from "@/lib/db"
import { getWorkspaceAccess } from "@/lib/workspaces/access"
import { asWorkspaceMode } from "@/lib/workspaces/types"

/**
 * PATCH /api/workspaces/[id]
 *
 * Update workspace fields. Currently accepts `name`, `mode`, `companyName`,
 * `logoUrl`. Authz-checked against the caller's role — only owners or
 * admins can rename / rebrand a workspace (viewers and editors get 403).
 *
 * Added in userflow audit 2026-04-19 F03. The settings page used to call
 * `PATCH /api/workspaces` (no id) against a handler that didn't exist —
 * every save button click 404'd silently.
 */
export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const payload = await getSessionPayload()
    if (!payload) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

    const { id } = await params
    const access = await getWorkspaceAccess(id, payload.sub)
    if (!access) return NextResponse.json({ error: "Workspace not found" }, { status: 404 })
    if (access.role !== "owner" && access.role !== "admin") {
      return NextResponse.json({ error: "Only owners or admins can update workspace settings" }, { status: 403 })
    }

    const body = await req.json().catch(() => ({}))
    const data: Record<string, string | null> = {}

    if (typeof body.name === "string") {
      const trimmed = body.name.trim()
      if (trimmed.length < 2) return NextResponse.json({ error: "Workspace name must be at least 2 characters" }, { status: 400 })
      if (trimmed.length > 80) return NextResponse.json({ error: "Workspace name must be 80 characters or less" }, { status: 400 })
      data.name = trimmed
    }
    if (typeof body.mode === "string") {
      data.mode = asWorkspaceMode(body.mode)
    }
    if (typeof body.companyName === "string") {
      const trimmed = body.companyName.trim()
      if (trimmed.length > 120) return NextResponse.json({ error: "Company name must be 120 characters or less" }, { status: 400 })
      data.companyName = trimmed || null
    }
    if (typeof body.logoUrl === "string") {
      if (body.logoUrl === "") {
        data.logoUrl = null
      } else if (body.logoUrl.startsWith("data:image/")) {
        if (body.logoUrl.length > 2 * 1024 * 1024) {
          return NextResponse.json({ error: "Logo too large (max 2 MB)" }, { status: 400 })
        }
        const bad = rasterImageDataUrlError(body.logoUrl)
        if (bad) return NextResponse.json({ error: bad }, { status: 400 })
        data.logoUrl = body.logoUrl
      } else if (body.logoUrl.startsWith("https://")) {
        // Allow hosted URLs too (for future S3/Cloudflare migration)
        data.logoUrl = body.logoUrl
      } else {
        return NextResponse.json({ error: "Logo must be a data URL or https URL" }, { status: 400 })
      }
    }

    // Billing profile fields moved to User on 2026-04-30 — see PATCH /api/auth/me.
    // Tax invoices are issued to a person/business entity, not "the workspace".
    // Any billingXxx / customerType keys in the body are silently ignored here.

    if (Object.keys(data).length === 0) {
      return NextResponse.json({ error: "No valid fields to update" }, { status: 400 })
    }

    const before = await db.workspace.findUnique({
      where: { id },
      select: { name: true, mode: true, companyName: true, logoUrl: true },
    })

    const updated = await db.workspace.update({
      where: { id },
      data,
      select: { id: true, name: true, slug: true, mode: true, companyName: true, logoUrl: true, owner: { select: { plan: true } } },
    })

    await db.auditLog.create({
      data: {
        action: "WORKSPACE_UPDATED",
        entityType: "Workspace",
        entityId: id,
        userId: payload.sub,
        before: before as any,
        after: data as any,
      },
    }).catch(() => {})

    // Response shape unchanged: `plan` is the owning account's.
    const { owner, ...rest } = updated
    return NextResponse.json({ ...rest, plan: owner.plan })
  } catch (err: any) {
    console.error("[PATCH /api/workspaces/[id]]", err?.message)
    return NextResponse.json({ error: "Internal server error" }, { status: 500 })
  }
}

/**
 * DELETE /api/workspaces/[id]
 *
 * Permanently deletes a workspace and all associated data.
 * Only the workspace owner can perform this action.
 * Cascading deletes are handled by Prisma's onDelete: Cascade relations.
 */
export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const payload = await getSessionPayload()
    if (!payload) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

    const { id } = await params

    // Verify ownership — only workspace owner can delete
    const workspace = await db.workspace.findUnique({
      where: { id },
      select: { ownerId: true, name: true },
    })

    if (!workspace) {
      return NextResponse.json({ error: "Workspace not found" }, { status: 404 })
    }

    if (workspace.ownerId !== payload.sub) {
      return NextResponse.json({ error: "Only the workspace owner can delete it" }, { status: 403 })
    }

    // Check if this is the user's last workspace
    const workspaceCount = await db.workspace.count({
      where: {
        OR: [
          { ownerId: payload.sub },
          { members: { some: { userId: payload.sub } } },
        ],
      },
    })

    if (workspaceCount <= 1) {
      return NextResponse.json(
        { error: "Cannot delete your only workspace. Create a new one first." },
        { status: 400 },
      )
    }

    // The subscription is the ACCOUNT's, not this workspace's
    // (lib/billing/account.ts): the owner keeps paying for and using it in
    // their other workspaces, so deleting one leaves it alone. This used to
    // mark the subscription "cancelled" in our database only — the gateway
    // kept charging while the customer lost the plan.

    // Delete workspace (cascading deletes handle projects, members, etc.)
    await db.workspace.delete({ where: { id } })

    // Log the action
    await db.auditLog.create({
      data: {
        action: "WORKSPACE_DELETED",
        entityType: "Workspace",
        entityId: id,
        userId: payload.sub,
        meta: { name: workspace.name } as any,
      },
    }).catch(() => {})

    return NextResponse.json({ ok: true })
  } catch (err: any) {
    console.error("[DELETE /api/workspaces/[id]]", err)
    return NextResponse.json({ error: "Internal server error" }, { status: 500 })
  }
}
