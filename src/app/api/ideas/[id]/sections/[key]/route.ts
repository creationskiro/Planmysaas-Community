/**
 * GET /api/ideas/[id]/sections/[key]
 * ───────────────────────────────────────────────────────────────────────────
 * Lazy-load a single section's full content (the JSON blob can be 10-50KB
 * per section — too heavy to ship in every SSE event). The UI calls this
 * when the user expands a section card.
 *
 * Also returns the section's citations so the source-tooltip popovers work
 * without an extra round-trip.
 */

import { NextRequest, NextResponse } from "next/server"
import { db } from "@/lib/db"
import { getSessionPayload } from "@/lib/jwt"

export const runtime = "nodejs"

export async function GET(
  _req: NextRequest,
  ctx: { params: Promise<{ id: string; key: string }> },
) {
  const payload = await getSessionPayload()
  if (!payload?.sub) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }
  if (payload.emailVerified === false) {
    return NextResponse.json({ error: "Email not verified" }, { status: 403 })
  }
  const userId = payload.sub
  const { id: ideaId, key: sectionKey } = await ctx.params

  // Workspace gate folded into the relation filter (404 over 403 to avoid
  // probing of section keys / idea ids).
  const section = await db.ideaSection.findFirst({
    where: {
      ideaId,
      sectionKey,
      idea: {
        deletedAt: null,
        workspace: {
          deletedAt: null,
          OR: [
            { ownerId: userId },
            { members: { some: { userId } } },
          ],
        },
      },
    },
    select: {
      id: true,
      sectionKey: true,
      phase: true,
      tier: true,
      status: true,
      content: true,
      rawText: true,
      qualityScore: true,
      criticNotes: true,
      startedAt: true,
      completedAt: true,
      errorMsg: true,
      citations: {
        orderBy: { createdAt: "asc" },
        take: 100,
        select: {
          id: true,
          url: true,
          title: true,
          domain: true,
          sourceType: true,
          quote: true,
          isAlive: true,
          httpStatus: true,
        },
      },
    },
  })

  if (!section) {
    return NextResponse.json({ error: "Section not found" }, { status: 404 })
  }

  return NextResponse.json({
    id:           section.id,
    sectionKey:   section.sectionKey,
    phase:        section.phase,
    tier:         section.tier,
    status:       section.status,
    content:      section.content ?? null,
    rawText:      section.rawText,
    qualityScore: section.qualityScore,
    criticNotes:  section.criticNotes,
    startedAt:    section.startedAt?.toISOString() ?? null,
    completedAt:  section.completedAt?.toISOString() ?? null,
    errorMsg:     section.errorMsg,
    citations:    section.citations,
  })
}
