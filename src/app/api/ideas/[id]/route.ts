/**
 * GET    /api/ideas/[id]  — fetch a single idea (with optional expansions)
 * PATCH  /api/ideas/[id]  — partial update of intake context (4 fields only)
 * DELETE /api/ideas/[id]  — soft-delete (sets deletedAt + status="abandoned")
 *
 * Auth: cookie-session. Workspace access via OR(ownerId, members).
 *
 * Expansions: pass ?expand=sections,sources to fold those relations into
 * the response. Defaults to lite (just the Idea row) so the list view stays
 * fast and the detail view can opt in to the heavy bits.
 */

import { NextRequest, NextResponse } from "next/server"
import { getSessionPayload } from "@/lib/jwt"
import { db } from "@/lib/db"
import { getTierSectionKeys } from "@/lib/idea-validation/sections/registry"
import {
  type IdeaDetailDTO,
  type IdeaSectionDTO,
  type IdeaSourceDTO,
  type IntakeAnswers,
  type IdeaStatus,
  type Verdict,
  type SourceType,
  type ReportTier,
} from "@/lib/idea-validation/types"

export const runtime = "nodejs"

async function authedUserId(): Promise<{ id: string } | { error: string; status: number }> {
  const payload = await getSessionPayload()
  if (!payload?.sub) return { error: "Unauthorized", status: 401 }
  if (payload.emailVerified === false) {
    return { error: "Verify your email first.", status: 403 }
  }
  return { id: payload.sub }
}

// ── GET ───────────────────────────────────────────────────────────────────

export async function GET(
  req: NextRequest,
  ctx: { params: Promise<{ id: string }> },
) {
  const auth = await authedUserId()
  if ("error" in auth) {
    return NextResponse.json({ error: auth.error }, { status: auth.status })
  }

  const { id } = await ctx.params
  const url = new URL(req.url)
  const expand = (url.searchParams.get("expand") ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)
  const wantSections = expand.includes("sections")
  const wantSources = expand.includes("sources")

  // Single round-trip — workspace-access check is folded into the where
  // clause via the relation. 404 (not 403) on missing/inaccessible so an
  // attacker can't probe idea ids.
  const idea = await db.idea.findFirst({
    where: {
      id,
      deletedAt: null,
      workspace: {
        deletedAt: null,
        OR: [
          { ownerId: auth.id },
          { members: { some: { userId: auth.id } } },
        ],
      },
    },
    select: {
      id: true, workspaceId: true, userId: true,
      kind: true, title: true,
      rawInput: true,
      intakeAnswers: true, status: true, verdict: true, verdictScore: true,
      verdictBlurb: true, roastText: true, quickReport: true, fullReport: true,
      promotedAt: true, projectId: true, createdAt: true, updatedAt: true,
      ...(wantSections
        ? {
            sections: {
              orderBy: [{ phase: "asc" as const }, { sectionKey: "asc" as const }],
              select: {
                id: true, sectionKey: true, phase: true, tier: true,
                status: true, content: true, qualityScore: true,
                startedAt: true, completedAt: true,
              },
            },
          }
        : {}),
      ...(wantSources
        ? {
            sources: {
              orderBy: { createdAt: "desc" as const },
              take: 200,
              select: {
                id: true, sectionId: true, url: true, title: true,
                domain: true, sourceType: true, quote: true, isAlive: true,
              },
            },
          }
        : {}),
    },
  })

  if (!idea) {
    return NextResponse.json({ error: "Idea not found" }, { status: 404 })
  }

  const dto: IdeaDetailDTO = {
    id: idea.id,
    workspaceId: idea.workspaceId,
    userId: idea.userId,
    kind: (idea.kind === "upgrade" ? "upgrade" : "new"),
    title: idea.title ?? null,
    rawInput: idea.rawInput,
    intakeAnswers: (idea.intakeAnswers as IntakeAnswers) ?? {},
    status: idea.status as IdeaStatus,
    verdict: (idea.verdict as Verdict | null) ?? null,
    verdictScore: idea.verdictScore,
    verdictBlurb: idea.verdictBlurb,
    roastText: idea.roastText,
    quickReport: idea.quickReport ?? null,
    fullReport: idea.fullReport ?? null,
    promotedAt: idea.promotedAt?.toISOString() ?? null,
    projectId: idea.projectId,
    createdAt: idea.createdAt.toISOString(),
    updatedAt: idea.updatedAt.toISOString(),
  }

  if (wantSections && "sections" in idea) {
    dto.sections = (idea.sections as Array<{
      id: string
      sectionKey: string
      phase: number
      tier: string
      status: string
      content: unknown
      qualityScore: number | null
      startedAt: Date | null
      completedAt: Date | null
    }>).map((s): IdeaSectionDTO => ({
      id: s.id,
      sectionKey: s.sectionKey,
      phase: s.phase,
      tier: s.tier as ReportTier,
      status: s.status as IdeaSectionDTO["status"],
      content: s.content ?? null,
      qualityScore: s.qualityScore,
      startedAt: s.startedAt?.toISOString() ?? null,
      completedAt: s.completedAt?.toISOString() ?? null,
    }))
  }

  if (wantSources && "sources" in idea) {
    dto.sources = (idea.sources as Array<{
      id: string
      sectionId: string | null
      url: string | null
      title: string | null
      domain: string | null
      sourceType: string
      quote: string | null
      isAlive: boolean
    }>).map((s): IdeaSourceDTO => ({
      id: s.id,
      sectionId: s.sectionId,
      url: s.url,
      title: s.title,
      domain: s.domain,
      sourceType: s.sourceType as SourceType,
      quote: s.quote,
      isAlive: s.isAlive,
    }))
  }

  return NextResponse.json(dto)
}

// ── DELETE — soft delete (mark abandoned + set deletedAt) ─────────────────

export async function DELETE(
  req: NextRequest,
  ctx: { params: Promise<{ id: string }> },
) {
  // ?confirm=1 — the founder has read what deleting a promoted idea costs the
  // project and asked for it anyway.
  const acknowledged = new URL(req.url).searchParams.get("confirm") === "1"

  const auth = await authedUserId()
  if ("error" in auth) {
    return NextResponse.json({ error: auth.error }, { status: auth.status })
  }

  const { id } = await ctx.params

  // Permission: idea creator OR workspace owner can delete. Mirrors the
  // GitHub-style "you can delete your own attachments" rule from the Nova
  // file system.
  const idea = await db.idea.findFirst({
    where: {
      id,
      deletedAt: null,
      workspace: {
        deletedAt: null,
        OR: [
          { ownerId: auth.id },
          { members: { some: { userId: auth.id } } },
        ],
      },
    },
    select: {
      id: true, userId: true, projectId: true,
      workspace: { select: { ownerId: true } },
    },
  })
  if (!idea) {
    return NextResponse.json({ error: "Idea not found" }, { status: 404 })
  }

  const isCreator = idea.userId === auth.id
  const isWsOwner = idea.workspace.ownerId === auth.id
  if (!isCreator && !isWsOwner) {
    return NextResponse.json(
      { error: "Only the creator or workspace owner can delete this idea." },
      { status: 403 },
    )
  }

  // A promoted idea can be deleted, but it costs the project something and the
  // founder should be told what before it happens rather than after.
  //
  // The project keeps working: it holds its own frozen validationContextJson
  // from promotion time, and every generator falls back to that. What it loses
  // is the live sections — /validation drops from the full thirty-section
  // report to the shallow snapshot, permanently, because the sections go with
  // the idea. That is a real loss and not an obvious one, so it is refused
  // once with an explanation and allowed on a second, explicit request.
  //
  // This used to be a flat refusal pointing at an unlink capability that does
  // not exist, which is why Archive appeared broken on exactly the ideas a
  // founder most wants off their list — the ones already built.
  if (idea.projectId && !acknowledged) {
    return NextResponse.json(
      {
        error:
          "This idea is built into a project. Deleting it leaves the project working but drops its validation tab from the full report to the summary saved at promotion — permanently. Archive it instead to keep both, or confirm to delete anyway.",
        code: "promoted_idea",
        projectId: idea.projectId,
      },
      { status: 409 },
    )
  }

  await db.idea.update({
    where: { id: idea.id },
    data: {
      deletedAt: new Date(),
      status: "abandoned",
    },
  })

  return NextResponse.json({ ok: true })
}

// ── PATCH — partial intake context update ────────────────────────────────
//
// Minimal "edit context" endpoint (2026-05-28). Allows the founder to update
// 4 intake fields AFTER the first validation has run, without recreating
// the idea from scratch. Designed for the common case: user validated
// without a GitHub repo, results were weak, and they want to add the repo
// + re-run.
//
// Accepted fields (everything else in body is ignored):
//   - upgradeGoal    (string, 40-2000 chars)   — upgrade ideas only
//   - scanContext    (object, { repo? })       — upgrade ideas only
//   - geography      (string)                  — both kinds; drives legal section
//   - founderAdvantage (string, 0-2000 chars)  — both kinds
//
// Gated by status: only allowed when status is in { intake_complete,
// quick_done, full_done, upgrade_done }. Refused (409) when the idea is
// currently running or hasn't started intake yet. The next /run-v2 call
// will pick up the new intake automatically.

const ALLOWED_PATCH_STATUSES = new Set<IdeaStatus>([
  "intake_complete",
  "quick_done",
  "full_done",
  "upgrade_done",
  // A promoted idea still has a full report the founder may want to correct
  // and re-run in place (the project keeps its own snapshot, unaffected).
  "promoted",
])

interface PatchBody {
  upgradeGoal?: string
  scanContext?: { repo?: string }
  geography?: string
  geographyCustom?: string
  founderAdvantage?: string
  /**
   * Rename support — sets Idea.title directly (separate column, not in
   * intakeAnswers). 2026-05-28 minimal addition for the card menu.
   */
  title?: string
  // ── Greenfield ("new") intake fields — 2026-08-29 "edit everything" ────
  // The idea text itself (top-level Idea.rawInput column). Editing it marks
  // the whole report stale (see sectionsAffectedBy → rawInput).
  rawInput?: string
  targetUser?: { type?: string; role?: string; industry?: string }
  budget?: string
  timeline?: string
  competitorWatch?: string
}

export async function PATCH(
  req: NextRequest,
  ctx: { params: Promise<{ id: string }> },
) {
  const auth = await authedUserId()
  if ("error" in auth) {
    return NextResponse.json({ error: auth.error }, { status: auth.status })
  }

  const { id } = await ctx.params
  let body: PatchBody = {}
  try {
    body = (await req.json()) as PatchBody
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 })
  }

  // Workspace gate + load existing intake.
  const idea = await db.idea.findFirst({
    where: {
      id,
      deletedAt: null,
      workspace: {
        deletedAt: null,
        OR: [
          { ownerId: auth.id },
          { members: { some: { userId: auth.id } } },
        ],
      },
    },
    select: {
      id: true,
      userId: true,
      status: true,
      kind: true,
      rawInput: true,
      intakeAnswers: true,
      workspace: { select: { ownerId: true } },
    },
  })
  if (!idea) {
    return NextResponse.json({ error: "Idea not found" }, { status: 404 })
  }

  // Permission: idea creator OR workspace owner.
  const isCreator = idea.userId === auth.id
  const isWsOwner = idea.workspace.ownerId === auth.id
  if (!isCreator && !isWsOwner) {
    return NextResponse.json(
      { error: "Only the creator or workspace owner can edit this idea." },
      { status: 403 },
    )
  }

  // Status gate — refuse mid-run edits so the orchestrator doesn't read a
  // half-changed intake.
  const status = idea.status as IdeaStatus
  if (!ALLOWED_PATCH_STATUSES.has(status)) {
    return NextResponse.json(
      {
        error: status.endsWith("_running")
          ? "Cannot edit context while validation is running. Wait for it to finish."
          : `Cannot edit context from status "${status}".`,
      },
      { status: 409 },
    )
  }

  // Validate + apply patches. Field-by-field — unknown keys are dropped
  // silently so a bad client can't sneak in extras.
  const currentIntake = (idea.intakeAnswers as IntakeAnswers & {
    upgradeGoal?: string
    scanContext?: { repo?: string }
  }) ?? {}
  const nextIntake: IntakeAnswers & {
    upgradeGoal?: string
    scanContext?: { repo?: string }
  } = { ...currentIntake }
  const changed: string[] = []

  if (typeof body.upgradeGoal === "string") {
    const trimmed = body.upgradeGoal.trim()
    if (trimmed.length > 0 && trimmed.length < 40) {
      return NextResponse.json(
        { error: "Upgrade goal must be at least 40 characters." },
        { status: 400 },
      )
    }
    if (trimmed.length > 2000) {
      return NextResponse.json(
        { error: "Upgrade goal must be at most 2000 characters." },
        { status: 400 },
      )
    }
    if (currentIntake.upgradeGoal !== trimmed) {
      nextIntake.upgradeGoal = trimmed
      changed.push("upgradeGoal")
    }
  }

  if (body.scanContext && typeof body.scanContext === "object") {
    const repo = typeof body.scanContext.repo === "string"
      ? body.scanContext.repo.trim()
      : undefined
    if (repo !== undefined && currentIntake.scanContext?.repo !== repo) {
      nextIntake.scanContext = { ...(currentIntake.scanContext ?? {}), repo }
      changed.push("scanContext.repo")
    }
  }

  if (typeof body.geography === "string") {
    const trimmed = body.geography.trim().slice(0, 80)
    if (currentIntake.geography !== trimmed) {
      // IntakeAnswers.geography is an enum; cast widens for free-form updates.
      // Downstream readers handle unknown values by falling back to defaults.
      nextIntake.geography = trimmed as IntakeAnswers["geography"]
      changed.push("geography")
    }
  }

  if (typeof body.founderAdvantage === "string") {
    const trimmed = body.founderAdvantage.trim().slice(0, 2000)
    if (currentIntake.founderAdvantage !== trimmed) {
      nextIntake.founderAdvantage = trimmed
      changed.push("founderAdvantage")
    }
  }

  // Free-form custom geography label (used when geography === "custom").
  if (typeof body.geographyCustom === "string") {
    const trimmed = body.geographyCustom.trim().slice(0, 80)
    if (currentIntake.geographyCustom !== trimmed) {
      nextIntake.geographyCustom = trimmed
      // Rides the same dependency map as `geography`.
      if (!changed.includes("geography")) changed.push("geography")
    }
  }

  // Target user — who the product is for. Merged object; any sub-field change
  // counts as a targetUser change (drives most demand-side sections).
  if (body.targetUser && typeof body.targetUser === "object") {
    const cur = currentIntake.targetUser ?? undefined
    const nextType = typeof body.targetUser.type === "string" ? body.targetUser.type.trim().slice(0, 40) : cur?.type
    const nextRole = typeof body.targetUser.role === "string" ? body.targetUser.role.trim().slice(0, 120) : cur?.role
    const nextIndustry = typeof body.targetUser.industry === "string" ? body.targetUser.industry.trim().slice(0, 120) : cur?.industry
    if (nextType !== cur?.type || nextRole !== cur?.role || nextIndustry !== cur?.industry) {
      nextIntake.targetUser = {
        ...(cur ?? {}),
        ...(nextType !== undefined ? { type: nextType } : {}),
        role: nextRole,
        industry: nextIndustry,
      } as IntakeAnswers["targetUser"]
      changed.push("targetUser")
    }
  }

  if (typeof body.budget === "string") {
    const trimmed = body.budget.trim().slice(0, 40)
    if ((currentIntake.budget ?? "") !== trimmed) {
      nextIntake.budget = trimmed as IntakeAnswers["budget"]
      changed.push("budget")
    }
  }

  if (typeof body.timeline === "string") {
    const trimmed = body.timeline.trim().slice(0, 40)
    if ((currentIntake.timeline ?? "") !== trimmed) {
      nextIntake.timeline = trimmed as IntakeAnswers["timeline"]
      changed.push("timeline")
    }
  }

  if (typeof body.competitorWatch === "string") {
    const trimmed = body.competitorWatch.trim().slice(0, 200)
    if ((currentIntake.competitorWatch ?? "") !== trimmed) {
      nextIntake.competitorWatch = trimmed
      changed.push("competitorWatch")
    }
  }

  // The idea text itself — top-level column (like title), not intake. Editing
  // it marks the whole report stale.
  let nextRawInput: string | undefined = undefined
  if (typeof body.rawInput === "string") {
    const trimmed = body.rawInput.trim()
    if (trimmed.length < 20) {
      return NextResponse.json({ error: "Idea description must be at least 20 characters." }, { status: 400 })
    }
    if (trimmed.length > 5000) {
      return NextResponse.json({ error: "Idea description must be at most 5000 characters." }, { status: 400 })
    }
    if (idea.rawInput !== trimmed) {
      nextRawInput = trimmed
      changed.push("rawInput")
    }
  }

  // Rename — top-level column, not intake.
  let nextTitle: string | undefined = undefined
  if (typeof body.title === "string") {
    const trimmed = body.title.trim().slice(0, 200)
    if (trimmed.length === 0) {
      return NextResponse.json(
        { error: "Title cannot be empty." },
        { status: 400 },
      )
    }
    nextTitle = trimmed
    changed.push("title")
  }

  if (changed.length === 0) {
    return NextResponse.json({ ok: true, changed: [], message: "No changes detected." })
  }

  await db.idea.update({
    where: { id: idea.id },
    data: {
      intakeAnswers: nextIntake as never,
      ...(nextTitle !== undefined ? { title: nextTitle } : {}),
      ...(nextRawInput !== undefined ? { rawInput: nextRawInput } : {}),
    },
  })

  // Map changed fields → which sections are affected. The UI uses this to
  // prompt the founder to re-run those sections.
  const affectedSections = sectionsAffectedBy(changed, idea.kind)

  // Persist an "inputs changed — re-run" flag on the affected sections that
  // ALREADY completed, so the report can offer a targeted re-run and the flag
  // survives a page refresh. We only flag `complete` sections: pending/failed
  // ones will pick up the new intake on their next run anyway, and flagging
  // them would be noise. The section keeps its old content (still shown) until
  // the founder re-runs it. See POST /run-v2 { reRunSections }.
  let staleSections: string[] = []
  if (affectedSections.length > 0) {
    await db.ideaSection.updateMany({
      where: { ideaId: idea.id, sectionKey: { in: affectedSections }, status: "complete" },
      data: { stale: true },
    })
    const marked = await db.ideaSection.findMany({
      where: { ideaId: idea.id, sectionKey: { in: affectedSections }, stale: true, status: "complete" },
      select: { sectionKey: true },
    })
    staleSections = marked.map((m) => m.sectionKey)
  }

  return NextResponse.json({
    ok: true,
    changed,
    affectedSections,
    // Subset of affectedSections that were actually flagged (i.e. already
    // complete). This is what the report's "Re-run updated sections" button
    // acts on. Empty when the affected sections hadn't run yet.
    staleSections,
  })
}

/**
 * Static map: which sections depend on which intake fields. Used by the
 * client to surface "these N sections will benefit from a re-run."
 *
 * Conservative — only lists DIRECT dependencies. The dependency cascade is
 * handled by the orchestrator on the next run.
 */
function sectionsAffectedBy(changedFields: string[], kind: string | null): string[] {
  const out = new Set<string>()
  const isUpgrade = kind === "upgrade"

  for (const field of changedFields) {
    switch (field) {
      // The idea itself changed — everything downstream is affected. Return
      // the full section set for this kind; the founder can still choose to
      // re-run all or re-validate as a fresh version.
      case "rawInput":
        for (const k of getTierSectionKeys(isUpgrade ? "upgrade-quick" : "full")) out.add(k)
        break
      case "upgradeGoal":
        if (isUpgrade) {
          out.add("upgrade-snapshot")
          out.add("upgrade-positioning")
          out.add("upgrade-opportunity")
          out.add("upgrade-verdict")
        }
        break
      case "scanContext.repo":
        if (isUpgrade) {
          out.add("upgrade-snapshot")
          out.add("upgrade-tech-debt")
          out.add("upgrade-opportunity")
        }
        out.add("tech-stack-lockin") // greenfield can also benefit
        break
      case "geography":
        out.add("legal-regulatory")
        out.add("founder-side-legal")
        out.add("tam-sam-som")
        if (!isUpgrade) { out.add("distribution-channels"); out.add("content-seo-landscape") }
        break
      case "founderAdvantage":
        out.add("founder-market-fit")
        if (isUpgrade) out.add("upgrade-verdict")
        else { out.add("quick-verdict"); out.add("executive-summary") }
        break
      // ── Greenfield intake fields (kind === "new") ──────────────────────
      // Who the product is for drives most demand-side analysis.
      case "targetUser":
        if (!isUpgrade) {
          for (const k of [
            "problem-validation", "customer-personas", "jtbd-analysis", "tam-sam-som",
            "demand-signals", "customer-interview-plan", "distribution-channels",
            "content-seo-landscape", "willingness-to-pay", "switching-costs",
            "competitive-landscape", "pmf-score", "quick-verdict", "executive-summary",
          ]) out.add(k)
        }
        break
      // Budget → unit-economics + GTM feasibility.
      case "budget":
        if (!isUpgrade) {
          for (const k of ["unit-economics", "willingness-to-pay", "business-model-canvas", "validation-experiments", "distribution-channels", "talent-hiring"]) out.add(k)
        }
        break
      // Timeline → experiment plan, timing, hiring, risk.
      case "timeline":
        if (!isUpgrade) {
          for (const k of ["validation-experiments", "why-now", "risk-register", "talent-hiring"]) out.add(k)
        }
        break
      // The competitor the founder fears → competitive analysis + moat.
      case "competitorWatch":
        if (!isUpgrade) {
          for (const k of ["competitive-landscape", "porters-five-forces", "swot", "switching-costs", "brand-naming-check", "quick-verdict"]) out.add(k)
        }
        break
    }
  }
  return [...out]
}
