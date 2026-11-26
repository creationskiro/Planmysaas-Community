/**
 * POST /api/ideas/[id]/promote
 * ───────────────────────────────────────────────────────────────────────────
 * Promote a validated Idea to a full Project (Sprint 7 of the build plan).
 *
 * Flow:
 *   1. Auth + workspace ownership check
 *   2. Plan-tier project cap (Free=1, Starter=3, Pro=10, Team=∞)
 *   3. Load the Idea + its completed sections
 *   4. Validate the Idea is promotable:
 *        a) belongs to the active workspace
 *        b) not already promoted (idempotent — return existing project if so)
 *        c) at least the Quick Check sections are complete
 *   5. Build the validation-context snapshot via promotion-context.ts
 *   6. Create Project with snapshot + Phase-2 form payload
 *   7. Create ProjectIdea (legacy table that older generators read)
 *   8. Mark Idea as promoted
 *   9. Bust dashboard caches
 *
 * The Phase-2 form lets the founder confirm/tweak the project shell:
 * name, projectType, targetPlatform, techStack, designDirection,
 * founderNotes. Smart defaults derived from validation findings on the
 * UI side; this endpoint just persists what comes in.
 */

import { NextRequest, NextResponse } from "next/server"
import { z } from "zod"
import { revalidatePath } from "next/cache"
import { getSessionPayload } from "@/lib/jwt"
import { db } from "@/lib/db"
import { getActiveWorkspaceId } from "@/lib/actions/workspace"
import { planLimits, nextPlanAbove, PLANS } from "@/lib/credits/plans"
import { notifyProjectCreated } from "@/lib/notifications/notify"
import { rateLimit } from "@/lib/security"
import { buildValidationContext, buildUpgradeContext } from "@/lib/idea-validation/promotion-context"
import { mapIdeaSectionsToProjectData } from "@/lib/idea-validation/adapters/idea-to-project"
import { getTierSectionKeys } from "@/lib/idea-validation/sections/registry"
import { getRole, type TeamRole } from "@/lib/team/roles"
import { ideaWriteFromBriefForm } from "@/lib/project-brief/form"
import type { Prisma } from "@/generated/prisma/client"
import { cleanSurfaces } from "@/lib/platforms/product-surfaces"
import { BUILD_UNLOCK_RATIO } from "@/lib/idea-validation/build-unlock"

export const runtime = "nodejs"

// ── Verdicts that allow promotion ─────────────────────────────────────────
//
// The product policy (set 2026-05-30): only a positive validation outcome
// can be promoted to a Project once ~half the report is done. The verdict is
// surfaced to the founder as guidance but no longer blocks the build — the
// founder decides whether the idea is worth building.
const SHORT  = 200
const MEDIUM = 1000
const LONG   = 4000

const phase2Schema = z.object({
  name:             z.string().trim().min(2).max(80),
  category:         z.string().max(SHORT).optional(),
  projectType:      z.string().max(SHORT).optional(),
  targetAudience:   z.string().max(MEDIUM).optional(),
  businessModel:    z.string().max(MEDIUM).optional(),
  targetPlatform:   z.array(z.string().max(SHORT)).max(20).optional(),
  techStack:        z.union([z.array(z.string().max(SHORT)).max(50), z.string().max(LONG)]).optional(),
  designDirection:  z.string().max(MEDIUM).optional(),
  founderNotes:     z.string().max(LONG * 2).optional(),
  // Project setup — the founder's decisions a validation does not answer
  // (lib/project-brief). All optional: an older client still promotes.
  oneLineSummary:   z.string().max(MEDIUM).optional(),
  keyFeatures:      z.array(z.string().max(SHORT)).max(60).optional(),
  advancedFeatures: z.array(z.string().max(SHORT)).max(60).optional(),
  geoMarket:        z.string().max(SHORT).optional(),
  integrations:     z.array(z.string().max(SHORT)).max(30).optional(),
  existingAssets:   z.string().max(LONG).optional(),
  founderRules:     z.string().max(LONG).optional(),
  antiGoals:        z.string().max(LONG).optional(),
  productGoal:      z.string().max(MEDIUM).optional(),
  successCriteria:  z.string().max(MEDIUM).optional(),
  brief:            z.record(z.string(), z.unknown()).optional(),
})

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id: ideaId } = await params

  // ── Auth ────────────────────────────────────────────────────────────────
  const payload = await getSessionPayload()
  if (!payload?.sub) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  const user = await db.user.findUnique({ where: { id: payload.sub }, select: { id: true } })
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  // ── Rate-limit (per user) ──────────────────────────────────────────────
  const rl = await rateLimit(`ideas:promote:${user.id}`, { limit: 10, windowMs: 60_000 })
  if (!rl.allowed) {
    return NextResponse.json({ error: "Too many promotions — wait a minute and retry." }, { status: 429 })
  }

  // ── Workspace ──────────────────────────────────────────────────────────
  const activeWorkspaceId = await getActiveWorkspaceId()
  if (!activeWorkspaceId) {
    return NextResponse.json({ error: "No active workspace selected" }, { status: 400 })
  }
  const workspace = await db.workspace.findUnique({
    where: { id: activeWorkspaceId },
    select: {
      id: true, ownerId: true, owner: { select: { plan: true } }, // plan is the account's
      members: { select: { userId: true, role: true } },
    },
  })
  if (!workspace) return NextResponse.json({ error: "Workspace not found" }, { status: 404 })
  const isOwner = workspace.ownerId === user.id
  const currentMember = workspace.members.find((m) => m.userId === user.id)
  if (!isOwner && !currentMember) {
    return NextResponse.json({ error: "You do not have permission to promote ideas in this workspace" }, { status: 403 })
  }
  const role: TeamRole = isOwner ? "owner" : ((currentMember?.role as TeamRole) ?? "viewer")
  const roleCfg = getRole(role)
  if (!roleCfg.canCreateProjects) {
    return NextResponse.json({ error: "Your role does not permit creating projects in this workspace" }, { status: 403 })
  }

  // ── Body validation ────────────────────────────────────────────────────
  const raw = await req.json().catch(() => ({}))
  const parsed = phase2Schema.safeParse(raw)
  if (!parsed.success) {
    const first = parsed.error.issues[0]
    return NextResponse.json({
      error: first?.message ?? "Invalid form data",
      field: first?.path.join(".") ?? null,
    }, { status: 400 })
  }
  const phase2 = parsed.data

  // ── Load Idea + sections ──────────────────────────────────────────────
  const idea = await db.idea.findUnique({
    where: { id: ideaId },
    select: {
      id: true,
      kind: true,
      workspaceId: true,
      status: true,
      verdict: true,
      verdictScore: true,
      verdictBlurb: true,
      intakeAnswers: true,
      promotedAt: true,
      projectId: true,
      upgradeScanRunId: true,
      sections: {
        where: { status: "complete" },
        select: { sectionKey: true, status: true, content: true },
      },
    },
  })
  if (!idea) return NextResponse.json({ error: "Idea not found" }, { status: 404 })
  if (idea.workspaceId !== workspace.id) {
    return NextResponse.json({ error: "Idea does not belong to this workspace" }, { status: 403 })
  }

  // ── Idempotent: already promoted ──────────────────────────────────────
  if (idea.promotedAt && idea.projectId) {
    const existing = await db.project.findUnique({
      where: { id: idea.projectId },
      select: { id: true, slug: true, name: true },
    })
    if (existing) {
      return NextResponse.json({
        ok: true,
        alreadyPromoted: true,
        project: existing,
      }, { status: 200 })
    }
    // Project was deleted but Idea still has the link — clear it and re-promote.
    await db.idea.update({ where: { id: ideaId }, data: { promotedAt: null, projectId: null } })
  }

  // ── Strict promote gate (2026-05-30) ──────────────────────────────────
  //
  // Founder must finish the full validation before turning it into a Project.
  // The pipeline takes ~15 min and produces ~30 sections for greenfield,
  // 5 sections for upgrade. We require BOTH:
  //   1. Every expected section for the idea's tier is `status="complete"`.
  //   2. The verdict is one of the positive categories for the idea kind.
  //
  // This matters because every downstream blueprint generator (Architecture,
  // Features, Phases, Tech-Design) reads validationContextJson and assumes
  // it's grounded in real evidence. Promoting with half a report would
  // poison every later step with placeholder defaults.
  // Build unlocks at 50%+ of the report — the founder can start building once
  // there's enough signal, without waiting for every section or a final
  // verdict. buildValidationContext() only reads COMPLETED sections (missing
  // ones are skipped, never faked), so a partial promote feeds real evidence
  // into the plan — nothing is invented. BUILD_UNLOCK_RATIO is shared with the
  // build page and the report hero (lib/idea-validation/build-unlock.ts).
  const isUpgradeKind = idea.kind === "upgrade"
  const expectedTier = isUpgradeKind ? "upgrade-quick" : "full"
  const expectedKeys = getTierSectionKeys(expectedTier)
  const completedKeys = new Set(idea.sections.map((s) => s.sectionKey))
  const completedExpected = expectedKeys.filter((k) => completedKeys.has(k)).length
  const unlockAt = Math.max(1, Math.ceil(expectedKeys.length * BUILD_UNLOCK_RATIO))

  if (completedExpected < unlockAt) {
    return NextResponse.json({
      error:
        `Build unlocks at ${Math.round(BUILD_UNLOCK_RATIO * 100)}% of the report — ` +
        `${completedExpected} of ${expectedKeys.length} sections done, need at least ${unlockAt}. ` +
        `Let the validation run a little longer on /app/ideas/${ideaId}.`,
      code: "validation_incomplete",
      completedCount: completedExpected,
      expectedCount: expectedKeys.length,
      unlockAt,
    }, { status: 400 })
  }
  // Verdict is NOT a hard gate — the founder decides whether to build. At 50%
  // the final verdict often isn't computed yet, and a negative verdict is a
  // caution, not a lock.

  // ── Plan project cap ──────────────────────────────────────────────────
  const limits = planLimits(workspace.owner.plan ?? "free")
  if (limits.projects !== null) {
    const projectCount = await db.project.count({
      where: { workspaceId: workspace.id, status: { not: "archived" } },
    })
    if (projectCount >= limits.projects) {
      const upgrade = nextPlanAbove(workspace.owner.plan ?? "free")
      return NextResponse.json({
        error: `You've reached the ${PLANS[(workspace.owner.plan as keyof typeof PLANS) ?? "free"].label} plan limit of ${limits.projects} project${limits.projects === 1 ? "" : "s"}. Upgrade to ${upgrade ? PLANS[upgrade].label : "Team"} to promote more ideas.`,
        code: "project_limit",
        limit: limits.projects,
        requiredPlan: upgrade,
        requiredPlanLabel: upgrade ? PLANS[upgrade].label : undefined,
      }, { status: 402 })
    }
  }

  // ── Build validation context snapshot ─────────────────────────────────
  // Tier inference: if the Idea ran the Full Report it has > 5 completed
  // sections; otherwise it's Quick. Generators handle either gracefully.
  const tier = idea.sections.length > 5 ? "full" : "quick"
  // JSON-roundtrip strips `undefined` properties — Prisma's Json input type
  // doesn't accept undefined (only explicit null or omission). Without this
  // strip, every optional field that wasn't generated would fail the type
  // check at insert time.
  const validationContext = JSON.parse(
    JSON.stringify(buildValidationContext(idea, tier)),
  )

  // ── Upgrade context (kind="upgrade" only) ─────────────────────────────
  // Build the second context blob from the 5 upgrade sections + the
  // connected-repo metadata so downstream generators plan a v2/v3 of an
  // existing product. Greenfield ideas skip this entirely (null column).
  const isUpgradeIdea = idea.kind === "upgrade"
  let upgradeContext: unknown = null
  if (isUpgradeIdea) {
    // Source metadata: provider + repo from the active connection, scan
    // pointer from the idea's current scan. Best-effort — context still
    // builds from sections alone if these reads come back empty.
    const [connection, currentScan] = await Promise.all([
      db.providerConnection.findFirst({
        where:   { ideaId, status: "active" },
        select:  { provider: true, displayName: true },
        orderBy: { createdAt: "desc" },
      }),
      idea.upgradeScanRunId
        ? db.upgradeScanRun.findUnique({
            where:  { id: idea.upgradeScanRunId },
            select: { id: true, createdAt: true },
          })
        : Promise.resolve(null),
    ])
    upgradeContext = JSON.parse(
      JSON.stringify(
        buildUpgradeContext(idea, {
          provider:      connection?.provider,
          repo:          connection?.displayName,
          scanRunId:     currentScan?.id,
          lastScannedAt: currentScan?.createdAt,
        }),
      ),
    )
  }

  // ── Slug + create Project ─────────────────────────────────────────────
  const baseSlug = phase2.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "")
  const slug = `${baseSlug}-${Date.now().toString(36)}`

  const techStackArray = Array.isArray(phase2.techStack)
    ? phase2.techStack
    : phase2.techStack
      ? [phase2.techStack]
      : []

  // Single transaction so a partial failure doesn't leave a half-promoted
  // Idea (Project created but Idea.promotedAt unset, or vice-versa).
  //
  // 2026-06-17 — explicit timeout (audit fix). The default Prisma
  // interactive-transaction timeout is 5 s. Inside this block we do:
  //   · tx.project.create with two large JSON blobs
  //   · two updateMany's (upgrade FK migration)
  //   · tx.projectIdea.create
  //   · mapIdeaSectionsToProjectData (reads up to ~28 IdeaSection rows)
  //   · tx.researchRun.create with 5 nested-create arrays
  //   · tx.idea.update
  // Under Coolify's typical connection-pool (5-10) for a real V3 run
  // with ~28 sections, this routinely brushes the 5 s ceiling and
  // surfaces as P2028 "Transaction already closed" — the founder sees
  // a 500 and the Idea silently stays unpromoted. Bump to 30 s timeout
  // + 10 s maxWait to give realistic workloads headroom.
  const result = await db.$transaction(async (tx) => {
    const project = await tx.project.create({
      data: {
        workspaceId:           workspace.id,
        name:                  phase2.name.trim(),
        slug,
        category:              phase2.category ?? null,
        projectType:           phase2.projectType ?? null,
        targetAudience:        phase2.targetAudience ?? null,
        businessModel:         phase2.businessModel ?? null,
        targetPlatform:        cleanSurfaces(phase2.targetPlatform ?? []),
        techStack:             techStackArray,
        designDirection:       phase2.designDirection ?? null,
        founderNotes:          phase2.founderNotes ?? null,
        status:                "active",
        // This project carries a completed validation, so the in-project
        // Research, Analysis and Idea tabs stay hidden: their answers are
        // already in the report below, and the adapter further down copies
        // them into ResearchRun rows. Without this the column default
        // ("direct") would offer a blank idea form and two billable
        // generators on top of work the founder already paid for.
        origin:                "validated",
        validationContextJson: validationContext,
        upgradeContextJson:    (upgradeContext ?? undefined) as never,
        baselineUpdatedAt:     new Date(),
      },
      select: { id: true, slug: true, name: true },
    })

    // ── Upgrade-kind ownership migration ────────────────────────────────
    // Move the idea's connected-repo install + scan history onto the new
    // Project so it inherits the GitHub install (no re-OAuth) and can
    // re-scan later. Same transaction as the project create so we never
    // leave a half-migrated state. No-op for greenfield ideas.
    if (isUpgradeIdea) {
      await tx.providerConnection.updateMany({
        where: { ideaId },
        data:  { ideaId: null, projectId: project.id },
      })
      await tx.upgradeScanRun.updateMany({
        where: { ideaId },
        data:  { ideaId: null, projectId: project.id },
      })
    }

    // Legacy ProjectIdea table — older generators (research, etc.) read it.
    // Populate with Phase-2 fields + a derived problemStatement from the
    // validation summary so the legacy path still gets useful context.
    // Project setup's answers (features, market, team, sign-in, brand…) land
    // here too, so a validated project is planned from the founder's own
    // decisions and not only from the market's findings.
    const brief = ideaWriteFromBriefForm({
      targetPlatform:   phase2.targetPlatform,
      oneLineSummary:   phase2.oneLineSummary,
      keyFeatures:      phase2.keyFeatures,
      advancedFeatures: phase2.advancedFeatures,
      targetAudience:   phase2.targetAudience,
      businessModel:    phase2.businessModel,
      geoMarket:        phase2.geoMarket,
      integrations:     phase2.integrations,
      existingAssets:   phase2.existingAssets,
      founderRules:     phase2.founderRules,
      antiGoals:        phase2.antiGoals,
      productGoal:      phase2.productGoal,
      successCriteria:  phase2.successCriteria,
      brief:            phase2.brief,
    })
    await tx.projectIdea.create({
      data: {
        projectId:        project.id,
        problemStatement: validationContext.primaryProblem ?? validationContext.summary ?? null,
        targetAudience:   phase2.targetAudience ?? null,
        businessModel:    phase2.businessModel ?? null,
        targetPlatform:   phase2.targetPlatform ?? [],
        keyFeatures:      [],
        advancedFeatures: [],
        designDirection:  phase2.designDirection ?? null,
        techPrefs:        techStackArray.length ? techStackArray.join(", ") : null,
        completenessScore: 80,
        ...(brief as Partial<Prisma.ProjectIdeaUncheckedCreateInput>),
      },
    })

    // Phase I (2026-05-19): adapter populates ResearchRun + child rows from
    // the idea's completed sections so the project lands with FULL Research /
    // Analysis tabs instead of empty placeholders. Without this, the v1
    // autopilot parity is broken — see audit report in project memory
    // `project_idea_validation_v2_rebuild.md`.
    //
    // Best-effort: any failure here doesn't block promotion. The project is
    // still created; user can re-trigger research from the project page if
    // the adapter hiccups.
    try {
      const adapted = await mapIdeaSectionsToProjectData(ideaId)

      // Skip creation if there's literally nothing to insert — keeps the
      // research page in "no run yet" state which is the correct empty.
      const hasAnyData =
        Object.keys(adapted.deepResearchJson).length > 0 ||
        adapted.competitors.length > 0 ||
        adapted.clusters.length > 0 ||
        adapted.gaps.length > 0 ||
        adapted.insights.length > 0 ||
        adapted.suggestedFeatures.length > 0

      if (hasAnyData) {
        await tx.researchRun.create({
          data: {
            projectId:        project.id,
            status:           "completed",
            depth:            "deep",
            sources:          [],
            startedAt:        new Date(),
            completedAt:      new Date(),
            deepResearchJson: adapted.deepResearchJson as never,
            competitors: {
              create: adapted.competitors.map((c) => ({
                name:               c.name,
                url:                c.url,
                description:        c.description,
                strengths:          c.strengths as never,
                weaknesses:         c.weaknesses as never,
                opportunityScore:   c.opportunityScore,
                strength:           c.strength,
                position:           c.position,
                tier:               c.tier,
                foundedYear:        c.foundedYear,
                fundingStage:       c.fundingStage,
                estimatedEmployees: c.estimatedEmployees,
                estimatedTraffic:   c.estimatedTraffic,
                discoveredVia:      "idea-validation-adapter",
              })),
            },
            clusters: {
              create: adapted.clusters.map((c) => ({
                theme:     c.theme,
                frequency: c.frequency,
                severity:  c.severity,
                examples:  c.examples as never,
              })),
            },
            gaps: {
              create: adapted.gaps.map((g) => ({
                feature:    g.feature,
                rationale:  g.rationale,
                marketSize: g.marketSize,
                difficulty: g.difficulty,
              })),
            },
            insights: {
              create: adapted.insights.map((i) => ({
                category:  i.category,
                insight:   i.insight,
                reasoning: i.reasoning,
              })),
            },
            suggestedFeatures: {
              create: adapted.suggestedFeatures.map((f) => ({
                name:      f.name,
                rationale: f.rationale,
                priority:  f.priority,
              })),
            },
          },
        })
      }
    } catch (adapterErr) {
      // Adapter failure is non-fatal — log + continue. Project still ships
      // with the validationContextJson snapshot; user can re-run research
      // from the project UI if Research / Analysis tabs look empty.
      console.error(
        `[promote] idea-to-project adapter failed for ${ideaId}:`,
        (adapterErr as Error)?.message,
      )
    }

    await tx.idea.update({
      where: { id: ideaId },
      data: {
        promotedAt: new Date(),
        projectId:  project.id,
        status:     "promoted",
      },
    })

    return project
  }, {
    // See block comment above the $transaction opener — 30 s timeout
    // covers a real ~28-section promote, 10 s maxWait to acquire a
    // connection from a busy pool.
    timeout: 30_000,
    maxWait: 10_000,
  })

  revalidatePath("/app/dashboard")
  revalidatePath("/app/projects")
  revalidatePath(`/app/ideas/${ideaId}`)

  notifyProjectCreated(user.id, result.name, result.id)

  return NextResponse.json({
    ok: true,
    project: result,
    validationTierUsed: tier,
  }, { status: 201 })
}
