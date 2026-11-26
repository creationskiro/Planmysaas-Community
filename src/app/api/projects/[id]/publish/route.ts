/**
 * POST /api/projects/[id]/publish
 *
 * Toggle the public marketing-share surface for a project. When isPublic=true
 * we generate a 12-char nanoid publicSlug (if missing), recompute Plan
 * Completeness (internally "BCS"), and audit the action. When isPublic=false we leave the
 * slug intact (so re-publishing keeps the same URL) but make the page 404.
 *
 * GET returns the current public-share state for the settings UI, including
 * Idea Strength and the public tier (src/lib/bcs/tier.ts) so the UI shows the
 * same gate this route enforces.
 */

import { NextRequest, NextResponse } from "next/server"
import { db } from "@/lib/db"
import { verifyProjectOwnership, requireProjectCapability } from "@/lib/project-guard"
import { recomputeBCS } from "@/lib/bcs/recompute"
import { loadIdeaStrength } from "@/lib/bcs/load-idea-strength"
import { publicTier } from "@/lib/bcs/tier"
import { nanoid } from "nanoid"
import crypto from "crypto"

function hashIp(ip: string | null): string | null {
  if (!ip || ip === "unknown") return null
  return crypto.createHash("sha256").update(ip).digest("hex").slice(0, 32)
}

function getClientIP(req: NextRequest): string | null {
  return req.headers.get("x-real-ip")
    ?? req.headers.get("x-forwarded-for")?.split(",").pop()?.trim()
    ?? null
}

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const guard = await verifyProjectOwnership(params)
  if (guard instanceof NextResponse) return guard
  const { project } = guard

  const full = await db.project.findUnique({
    where: { id: project.id },
    select: {
      id: true,
      name: true,
      isPublic: true,
      publicSlug: true,
      publishedAt: true,
      shareMode: true,
      optInToFeatured: true,
      featuredAt: true,
      firstPremiumAt: true,
      bcsScore: true,
      bcsBreakdown: true,
      bcsStrengths: true,
      bcsGaps: true,
      bcsComputedAt: true,
      publicCodename: true,
      hideFounderName: true,
      hiddenStages: true,
      allowGoogleIndex: true,
      investorModeOn: true,
      investorAskAmount: true,
      investorUseOfFunds: true,
      investorTraction: true,
      founderBio: true,
      showAsk: true,
      showTeam: true,
      showTraction: true,
    },
  })

  if (!full) return NextResponse.json(full)
  const ideaStrength = await loadIdeaStrength(project.id)
  return NextResponse.json({
    ...full,
    ideaStrengthScore: ideaStrength?.score ?? null,
    tier: publicTier(full.bcsScore, ideaStrength?.score),
  })
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const guard = await requireProjectCapability(params, "canWrite")
  if (guard instanceof NextResponse) return guard
  const { project } = guard

  const body = (await req.json().catch(() => ({}))) as {
    isPublic?: boolean
    shareMode?: "full" | "score-only"
    optInToFeatured?: boolean
    publicCodename?: string
    hideFounderName?: boolean
    hiddenStages?: string[]
    allowGoogleIndex?: boolean
    investorModeOn?: boolean
    investorAskAmount?: string
    investorUseOfFunds?: string
    investorTraction?: string
    founderBio?: string
    showAsk?: boolean
    showTeam?: boolean
    showTraction?: boolean
  }

  const ipHash    = hashIp(getClientIP(req))
  const userAgent = req.headers.get("user-agent")?.slice(0, 200) ?? null

  // ── Field updates (sanitized) ────────────────────────────────────────────
  const updateData: Record<string, unknown> = {}

  // Share mode: enum whitelist (full = current, score-only = Wordle mode)
  if (body.shareMode === "full" || body.shareMode === "score-only")
    updateData.shareMode = body.shareMode

  // Featured Ideas opt-in (founder explicit consent)
  if (typeof body.optInToFeatured === "boolean")
    updateData.optInToFeatured = body.optInToFeatured

  if (typeof body.publicCodename === "string")
    updateData.publicCodename = body.publicCodename.trim().slice(0, 80) || null
  if (typeof body.hideFounderName === "boolean")
    updateData.hideFounderName = body.hideFounderName
  if (Array.isArray(body.hiddenStages))
    updateData.hiddenStages = body.hiddenStages.filter((s) => typeof s === "string").slice(0, 10)
  if (typeof body.allowGoogleIndex === "boolean")
    updateData.allowGoogleIndex = body.allowGoogleIndex

  // Investor mode fields
  if (typeof body.investorModeOn === "boolean")
    updateData.investorModeOn = body.investorModeOn
  if (typeof body.investorAskAmount === "string")
    updateData.investorAskAmount = body.investorAskAmount.trim().slice(0, 100) || null
  if (typeof body.investorUseOfFunds === "string")
    updateData.investorUseOfFunds = body.investorUseOfFunds.trim().slice(0, 5_000) || null
  if (typeof body.investorTraction === "string")
    updateData.investorTraction = body.investorTraction.trim().slice(0, 5_000) || null
  if (typeof body.founderBio === "string")
    updateData.founderBio = body.founderBio.trim().slice(0, 1_000) || null
  if (typeof body.showAsk === "boolean")     updateData.showAsk = body.showAsk
  if (typeof body.showTeam === "boolean")    updateData.showTeam = body.showTeam
  if (typeof body.showTraction === "boolean") updateData.showTraction = body.showTraction

  // ── Publish toggle (the heavy lift) ──────────────────────────────────────
  let bcsResult: Awaited<ReturnType<typeof recomputeBCS>> | null = null
  let crossedPremium = false  // user just earned Premium for the first time
  // Both gates need Idea Strength as well as Plan Completeness.
  const ideaStrength = await loadIdeaStrength(project.id)

  if (typeof body.isPublic === "boolean") {
    if (body.isPublic) {
      // Recompute score before publishing — cheap to do, prevents stale numbers
      try {
        bcsResult = await recomputeBCS(project.id)
      } catch (err) {
        return NextResponse.json(
          { error: "Failed to compute Plan Completeness", detail: err instanceof Error ? err.message : "unknown" },
          { status: 500 },
        )
      }

      const existing = await db.project.findUnique({
        where: { id: project.id },
        select: { publicSlug: true, publishedAt: true, firstPremiumAt: true },
      })

      // First-time premium detection — set firstPremiumAt only when the project
      // first reaches the premium tier (Plan 90+ AND Idea Strength 80+). Drives
      // the reward UI / future email notification.
      if (publicTier(bcsResult.score, ideaStrength?.score) === "premium" && !existing?.firstPremiumAt) {
        updateData.firstPremiumAt = new Date()
        crossedPremium = true
      }

      updateData.isPublic = true
      if (!existing?.publicSlug) updateData.publicSlug = nanoid(12)
      if (!existing?.publishedAt) updateData.publishedAt = new Date()

      await db.projectShareEvent.create({
        data: { projectId: project.id, action: "publish", ipHash, userAgent },
      })
    } else {
      updateData.isPublic = false
      // Keep publicSlug intact so re-publishing preserves the URL
      await db.projectShareEvent.create({
        data: { projectId: project.id, action: "unpublish", ipHash, userAgent },
      })
    }
  }

  // Auto-stamp featuredAt when founder opts in AND the project reaches the
  // featured tier (Plan 80+ AND Idea Strength 65+). /featured re-checks the tier
  // on every render, so a later drop in either score hides the listing without
  // touching this timestamp. Admin curation can override featuredOrder later.
  if (updateData.optInToFeatured === true) {
    const currentScore = bcsResult?.score
      ?? (await db.project.findUnique({
        where: { id: project.id }, select: { bcsScore: true },
      }))?.bcsScore
      ?? 0
    if (publicTier(currentScore, ideaStrength?.score) !== null) {
      updateData.featuredAt = new Date()
    }
  } else if (updateData.optInToFeatured === false) {
    // Opting out clears the timestamp — they vanish from /featured
    updateData.featuredAt = null
  }

  const updated = await db.project.update({
    where: { id: project.id },
    data: updateData,
    select: {
      id: true,
      isPublic: true,
      publicSlug: true,
      publishedAt: true,
      shareMode: true,
      optInToFeatured: true,
      featuredAt: true,
      firstPremiumAt: true,
      bcsScore: true,
      bcsBreakdown: true,
      bcsStrengths: true,
      bcsGaps: true,
      bcsComputedAt: true,
      publicCodename: true,
      hideFounderName: true,
      hiddenStages: true,
      allowGoogleIndex: true,
      investorModeOn: true,
      investorAskAmount: true,
      investorUseOfFunds: true,
      investorTraction: true,
      founderBio: true,
      showAsk: true,
      showTeam: true,
      showTraction: true,
    },
  })

  return NextResponse.json({
    ...updated,
    publicUrl: updated.publicSlug ? `/plan/${updated.publicSlug}` : null,
    bcsBand: bcsResult?.band ?? bandFromScore(updated.bcsScore),
    ideaStrengthScore: ideaStrength?.score ?? null,
    tier: publicTier(updated.bcsScore, ideaStrength?.score),
    crossedPremium,  // client uses this to trigger the reward modal
  })
}

function bandFromScore(score: number | null): "red" | "yellow" | "green" | "gold" | null {
  if (score === null) return null
  if (score >= 90) return "gold"
  if (score >= 70) return "green"
  if (score >= 40) return "yellow"
  return "red"
}
