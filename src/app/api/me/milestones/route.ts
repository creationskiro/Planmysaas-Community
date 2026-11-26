import { NextResponse } from "next/server"
import { db } from "@/lib/db"
import { getSessionPayload } from "@/lib/jwt"
import { priceText } from "@/lib/credits/copy"

/**
 * Single-flight milestone feed for the in-app <MilestoneToast>.
 *
 * GET  → returns the next unacknowledged milestone (or null). Priority:
 *        first-research > first-project > first-export.
 * POST → ack a milestone by key, stamps the user-side dedup column.
 *
 * The milestone itself is *detected* server-side (checking Workspace.*
 * flags that already gate the celebration emails), then *acked* client-
 * side so the toast only appears until the user either dismisses or
 * clicks the CTA. Independent from the email dedup columns — a user
 * who skips the email can still see the toast (and vice-versa).
 */

interface MilestoneRow {
  key:       "first-research" | "first-project"
  title:     string
  body:      string
  ctaLabel:  string
  ctaHref:   string
}

export async function GET() {
  const payload = await getSessionPayload()
  if (!payload?.sub) return NextResponse.json({ pending: null })

  const user = await db.user.findUnique({
    where:  { id: payload.sub },
    select: {
      milestoneFirstResearchAckedAt: true,
      milestoneFirstProjectAckedAt:  true,
      ownedWorkspaces: {
        select: {
          firstResearchEmailSentAt: true,
          firstProjectEmailSentAt:  true,
          projects: {
            select: { id: true, name: true, researchRuns: { select: { id: true }, take: 1 } },
            orderBy: { createdAt: "desc" },
            take: 3,
          },
        },
        orderBy: { createdAt: "asc" },
        take: 1,
      },
    },
  }).catch(() => null)

  if (!user) return NextResponse.json({ pending: null })

  const ws = user.ownedWorkspaces[0]
  if (!ws) return NextResponse.json({ pending: null })

  // Highest-leverage first — if they just finished research, show that one.
  if (ws.firstResearchEmailSentAt && !user.milestoneFirstResearchAckedAt) {
    const projectWithResearch = ws.projects.find(p => p.researchRuns.length > 0)
    const pending: MilestoneRow = {
      key:      "first-research",
      title:    "Your first research is done",
      body:     `Next up: generate the feature spec — 30 seconds, ${priceText("features")} credits.`,
      ctaLabel: "Generate features",
      ctaHref:  projectWithResearch
        ? `/app/projects/${projectWithResearch.id}/features`
        : "/app/dashboard",
    }
    return NextResponse.json({ pending })
  }

  if (ws.firstProjectEmailSentAt && !user.milestoneFirstProjectAckedAt) {
    const pending: MilestoneRow = {
      key:      "first-project",
      title:    "Your first blueprint is ready",
      body:     "Export the prompt pack and hand it to Cursor, Claude Code, or a dev.",
      ctaLabel: "Open dashboard",
      ctaHref:  "/app/dashboard",
    }
    return NextResponse.json({ pending })
  }

  return NextResponse.json({ pending: null })
}

export async function POST(req: Request) {
  const payload = await getSessionPayload()
  if (!payload?.sub) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  const { key } = await req.json().catch(() => ({}))

  const field =
    key === "first-research" ? "milestoneFirstResearchAckedAt" :
    key === "first-project"  ? "milestoneFirstProjectAckedAt"  :
    null

  if (!field) return NextResponse.json({ error: "Unknown milestone key" }, { status: 400 })

  await db.user.update({
    where: { id: payload.sub },
    data:  { [field]: new Date() },
  }).catch(() => null)

  return NextResponse.json({ ok: true })
}
