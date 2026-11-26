import { NextRequest, NextResponse } from "next/server"
import { db } from "@/lib/db"
import { verifyProjectOwnership, requireProjectCapability } from "@/lib/project-guard"
import { revalidatePath } from "next/cache"
import crypto from "crypto"

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const guard = await verifyProjectOwnership(params)
  if (guard instanceof NextResponse) return guard
  const { project } = guard

  const full = await db.project.findUnique({
    where: { id: project.id },
    select: { id: true, name: true, category: true, status: true, description: true, projectType: true, targetPlatform: true, techStack: true, slug: true, shareEnabled: true, shareToken: true, founderNotes: true, whiteLabel: true, brandColor: true, brandCompanyName: true, createdAt: true },
  })
  return NextResponse.json(full)
}

export async function PUT(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const guard = await requireProjectCapability(params, "canWrite")
  if (guard instanceof NextResponse) return guard
  const { project } = guard

  const body = await req.json().catch(() => null)
  if (!body) return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 })
  const { name, category, status, description, projectType, founderNotes, shareEnabled,
          whiteLabel, brandColor, brandCompanyName } = body

  // Input size caps — prevent resource exhaustion via oversized fields
  const updateData: any = {}
  if (name !== undefined)         updateData.name = String(name).slice(0, 200)
  if (category !== undefined)     updateData.category = String(category).slice(0, 100)
  if (status !== undefined)       updateData.status = String(status).slice(0, 50)
  if (description !== undefined)  updateData.description = String(description).slice(0, 5_000)
  if (projectType !== undefined)  updateData.projectType = String(projectType).slice(0, 100)
  // Founder notes cap matches the 4,000-char UI cap — mirrors the read-side
  // cap in founderContextBlock so DB + prompt stay in sync.
  if (founderNotes !== undefined) updateData.founderNotes = String(founderNotes).slice(0, 4_000) || null

  // White-label export controls. `whiteLabel` is the master toggle; color
  // + company name are applied only when the toggle is ON, but we still
  // persist the values independently so the founder can toggle on/off
  // without losing their brand config.
  if (whiteLabel !== undefined)       updateData.whiteLabel = !!whiteLabel
  if (brandColor !== undefined) {
    // Accept only CSS hex (#rgb / #rrggbb) — refuse anything else so a
    // malformed value can't break the PDF / CSS downstream.
    const raw = typeof brandColor === "string" ? brandColor.trim() : ""
    const hex = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(raw) ? raw : null
    updateData.brandColor = hex
  }
  if (brandCompanyName !== undefined) {
    updateData.brandCompanyName = String(brandCompanyName).slice(0, 120) || null
  }

  // Handle share toggle
  if (shareEnabled !== undefined) {
    updateData.shareEnabled = shareEnabled
    if (shareEnabled) {
      // Generate token if not exists
      const existing = await db.project.findUnique({ where: { id: project.id }, select: { shareToken: true } })
      if (!existing?.shareToken) {
        updateData.shareToken = crypto.randomBytes(24).toString("hex")
      }
    }
  }

  const updated = await db.project.update({
    where: { id: project.id },
    data: updateData,
    select: { id: true, name: true, category: true, status: true, description: true, projectType: true, shareEnabled: true, shareToken: true, slug: true, founderNotes: true, whiteLabel: true, brandColor: true, brandCompanyName: true, createdAt: true },
  })
  return NextResponse.json(updated)
}

// Audit fix #4.1: previously this handler used `verifyProjectOwnership`
// (access-only, workspace viewer could wipe projects) and called bare
// `db.project.delete` with no explicit child-row cleanup — relying on
// Prisma cascades but without the revalidatePath + audit pattern the
// main DELETE endpoint at `/api/projects/[id]/route.ts` uses. Aligned
// with that main endpoint: capability-gated (`canDelete`), transaction
// wrapping explicit child deletes, + cache invalidation.
export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const guard = await requireProjectCapability(params, "canDelete")
    if (guard instanceof NextResponse) return guard
    const { project } = guard
    const { id } = project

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

    return NextResponse.json({ ok: true })
  } catch (err: any) {
    console.error("[DELETE /api/projects/[id]/settings]", err)
    return NextResponse.json({ error: "Failed to delete project" }, { status: 500 })
  }
}
