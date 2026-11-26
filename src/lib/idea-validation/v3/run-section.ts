/**
 * Per-section V3 runner — orchestrates the 6-stage pipeline for ONE section.
 * ───────────────────────────────────────────────────────────────────────────
 * Called by `orchestrator-v3.ts` once per section in strict topological order.
 *
 *   STAGE 1: PLAN       (Haiku, ~$0.005)
 *   STAGE 2: RESEARCH   (Sonnet + web_search, ~$0.02) — skipped for synthesis sections
 *   STAGE 3: DRAFT      (Opus/Sonnet, varies)
 *   STAGE 4: CRITIQUE   (Sonnet, ~$0.04)
 *   STAGE 5: REFINE     (only when critique decision="refine", ~$0.10)
 *   STAGE 6: PERSIST    (DB write + sources extract)
 *
 * Failure mode: each stage is wrapped in its own try/catch. Plan or research
 * failure is non-fatal — draft runs with whatever evidence we have. Draft
 * failure IS fatal — no draft means no section. Critique failure ships the
 * draft as-is with a null score. Refine failure ships the draft pre-refine.
 *
 * DB persistence: written in the same shape as V2's IdeaSection rows so the
 * existing UI + SSE handler keep working. Extra V3 metadata goes into
 * `criticNotes` (gaps + axes) and the row's `retries` is bumped if refine ran.
 */

import { db } from "@/lib/db"
import { extractSources, persistSources, checkSourceLivenessAsync } from "../citations"
import { recordSectionVersion, type RunReason } from "../versioning"
import { emptyFieldRatio, MAX_EMPTY_RATIO } from "./ship-gate"
import type {
  DraftInput,
  EvidencePack,
  PlanInput,
  SectionPlan,
  SectionRunResultV3,
  StageMetrics,
} from "./types"
import type { SectionDef } from "../sections/types"
import type { IntakeAnswers, UpgradeIntakeAnswers, ReportTier } from "../types"
import { runPlanStage } from "./stages/plan"
import { runResearchStage } from "./stages/research"
import { runDraftStage } from "./stages/draft"
import { runCritiqueStage, REFINE_THRESHOLD } from "./stages/critique"
import { runRefineStage } from "./stages/refine"
import { runPolishStage } from "./stages/polish"
import type { V3SectionMeta } from "./types"

export interface RunSectionV3Args {
  section: SectionDef
  ideaId: string
  rawIdea: string
  intake: IntakeAnswers
  upgradeIntake?: UpgradeIntakeAnswers
  tier: ReportTier
  /** Map of sectionKey → full content for sections that have completed. */
  upstreamFull: Record<string, unknown>
  /** Optional compressed digest used in place of full upstream on late sections. */
  upstreamDigest?: string
  /** Free-text founder refinement instruction for this section (draft stage). */
  userFeedback?: string
  /**
   * Files the founder attached to this idea. Resolved once per run by the
   * orchestrator and carried down, so thirty sections read the same documents
   * without thirty lookups and thirty fetches.
   */
  attachments?: Array<{ mimeType: string; filename: string; base64: string }>
  /**
   * Who this run is for, so its spend has an owner in the ledger.
   *
   * Without it every section lands as "unattributed": 206 of the first 207
   * recorded calls had no workspace, user or project on them, which made the
   * per-workspace cost view — the one that answers whether the business works
   * — a single row saying "(no workspace)".
   */
  meta?: { workspaceId?: string | null; userId?: string | null; ideaId?: string | null }
  /**
   * Why this pass is running — tags the IdeaSectionVersion snapshot written on
   * completion. "initial" (first validation), "rerun" (targeted affected
   * block), or "revalidate" (full re-validate). Defaults to "initial".
   */
  runReason?: RunReason
}

async function persistSectionRunning(ideaId: string, sectionKey: string): Promise<void> {
  await db.ideaSection.update({
    where: { ideaId_sectionKey: { ideaId, sectionKey } },
    data: { status: "running", startedAt: new Date(), errorMsg: null },
  }).catch(() => null)
}

async function persistSectionFailed(args: {
  ideaId: string
  sectionKey: string
  errorMsg: string
  inputTokens: number
  outputTokens: number
}): Promise<void> {
  await db.ideaSection.update({
    where: { ideaId_sectionKey: { ideaId: args.ideaId, sectionKey: args.sectionKey } },
    data: {
      status: "failed",
      errorMsg: args.errorMsg.slice(0, 1000),
      inputTokens: args.inputTokens || null,
      outputTokens: args.outputTokens || null,
      completedAt: new Date(),
      retries: { increment: 1 },
    },
  }).catch(() => null)
}

async function persistSectionComplete(args: {
  ideaId: string
  sectionKey: string
  content: unknown
  rawText: string | null
  inputTokens: number
  outputTokens: number
  modelUsed: string
  qualityScore: number | null
  criticNotes: string | null
  refined: boolean
}): Promise<{ id: string } | null> {
  return db.ideaSection.update({
    where: { ideaId_sectionKey: { ideaId: args.ideaId, sectionKey: args.sectionKey } },
    data: {
      status: "complete",
      content: args.content as never,
      rawText: args.rawText,
      inputTokens: args.inputTokens,
      outputTokens: args.outputTokens,
      modelUsed: args.modelUsed,
      qualityScore: args.qualityScore,
      criticNotes: args.criticNotes,
      completedAt: new Date(),
      errorMsg: null,
      ...(args.refined ? { retries: { increment: 1 } } : {}),
    },
    select: { id: true },
  }).catch((e) => {
    console.error(`[v3-run-section] persist complete failed for ${args.sectionKey}:`, (e as Error)?.message)
    return null
  })
}

/**
 * Sums input + output tokens across stage metrics. Used to write a single
 * inputTokens + outputTokens to IdeaSection (matches V2 schema).
 */
function totalTokens(metrics: StageMetrics[]): { input: number; output: number } {
  let input = 0
  let output = 0
  for (const m of metrics) {
    input += m.inputTokens ?? 0
    output += m.outputTokens ?? 0
  }
  return { input, output }
}

export async function runSectionV3(args: RunSectionV3Args): Promise<SectionRunResultV3> {
  const t0 = Date.now()
  const stageMetrics: StageMetrics[] = []
  const warnings: string[] = []

  await persistSectionRunning(args.ideaId, args.section.key)

  /**
 * The floor a section must clear to be shipped and charged for.
 *
 * 0.5 is where the critic's own language turns from "weak" to "unusable" —
 * at 0.47 it wrote "the founder cannot make a single decision from this
 * draft", at 0.04 "this section is effectively empty". Measured against
 * production, this rejects 5 of 220 shipped sections (2.3%) and leaves the
 * 46 merely-weak ones alone; a floor at the refine threshold of 0.75 would
 * reject 23% and break the product.
 */
const SHIP_FLOOR = Number(process.env.IDEA_SECTION_SHIP_FLOOR ?? 0.5)

// ── STAGE 1: PLAN ────────────────────────────────────────────────────
  const planInput: PlanInput = {
    ideaId: args.ideaId,
    section: args.section,
    rawIdea: args.rawIdea,
    intake: args.intake,
    upgradeIntake: args.upgradeIntake,
    tier: args.tier,
    upstreamDigest: args.upstreamDigest ?? "",
  }
  const planResult = await runPlanStage(planInput)
  stageMetrics.push(planResult.metrics)

  // If plan fails, fall back to a generic minimal plan so research + draft
  // can still run. Plan failure is non-fatal.
  const plan: SectionPlan = planResult.plan ?? {
    researchQuestions: [`What is the most important thing the founder needs to know about ${args.section.label}?`],
    frameworksToApply: [],
    evidenceNeeded: [],
    successCriteria: "Section is specific, evidence-backed, honest about gaps, and ends with 3 concrete actions for this week.",
  }
  if (planResult.plan === null) {
    warnings.push("Plan stage failed — used minimal fallback plan.")
  }

  // ── STAGE 2: RESEARCH ────────────────────────────────────────────────
  // Pass intake + upgradeIntake so the precompute layer can read
  // intake.geography (for jurisdiction detection) and similar.
  const researchResult = await runResearchStage({
    section: args.section,
    plan,
    rawIdea: args.rawIdea,
    tier: args.tier,
    intake: args.intake,
    upgradeIntake: args.upgradeIntake,
  })
  stageMetrics.push(researchResult.metrics)
  const evidence: EvidencePack = researchResult.evidence
  if (evidence.toolErrors.length > 0) warnings.push(...evidence.toolErrors)

  // ── STAGE 3: DRAFT ──────────────────────────────────────────────────
  const draftInput: DraftInput = {
    section: args.section,
    ideaId: args.ideaId,
    rawIdea: args.rawIdea,
    intake: args.intake,
    upgradeIntake: args.upgradeIntake,
    tier: args.tier,
    plan,
    evidence,
    upstreamFull: args.upstreamFull,
    upstreamDigest: args.upstreamDigest,
    userFeedback: args.userFeedback,
    attachments: args.attachments,
    meta: args.meta,
  }
  const draftResult = await runDraftStage(draftInput)
  stageMetrics.push(draftResult.metrics)

  if (!draftResult.draft) {
    // Hard fail — no draft means no section.
    const tokens = totalTokens(stageMetrics)
    await persistSectionFailed({
      ideaId: args.ideaId,
      sectionKey: args.section.key,
      errorMsg: draftResult.metrics.errorMsg ?? "Draft stage failed",
      inputTokens: tokens.input,
      outputTokens: tokens.output,
    })
    return {
      sectionKey: args.section.key,
      outcome: "failed",
      finalQualityScore: null,
      refined: false,
      stageMetrics,
      warnings,
      errorMsg: draftResult.metrics.errorMsg,
    }
  }
  warnings.push(...draftResult.draft.warnings)

  // ── ENRICH ───────────────────────────────────────────────────────────
  //
  // Post-parse enrichment: the hooks that take the model's output and check
  // it against a real source — RDAP for domain availability, USPTO for live
  // trademarks, URL validation for competitor links.
  //
  // V2 called this from generator.ts and V3 never did. The V3 brand
  // precompute even says so out loud — "the existing enrich() step handles
  // brand-naming post-parse" — and then nothing called enrich. The result is
  // visible in production: usptoMarks and usptoHasLiveMark are at their
  // schema defaults on 100% of rows, so a section titled "Brand & naming
  // check" has never once checked a trademark on the live pipeline.
  //
  // Non-fatal by design, exactly as V2 treated it. A failed lookup ships the
  // section with the model's own content rather than losing the draft.
  if (args.section.enrich) {
    try {
      const enriched = await args.section.enrich(draftResult.draft.content)
      if (enriched?.content !== undefined) {
        draftResult.draft.content = enriched.content
      }
      if (enriched?.warnings?.length) warnings.push(...enriched.warnings)
    } catch (e) {
      warnings.push(`Enrich step failed: ${(e as Error)?.message ?? "unknown"}. Shipping the draft unenriched.`)
    }
  }

  // ── STAGE 4: CRITIQUE ────────────────────────────────────────────────
  const critiqueResult = await runCritiqueStage({
    section: args.section,
    draft: draftResult.draft,
    rawIdea: args.rawIdea,
    intake: args.intake,
  })
  stageMetrics.push(critiqueResult.metrics)

  let finalDraft = draftResult.draft
  let didRefine = false
  let finalScore = critiqueResult.critique?.qualityScore ?? null
  let criticNotes = critiqueResult.critique
    ? JSON.stringify({
      notes: critiqueResult.critique.notes,
      axes: critiqueResult.critique.axes,
      gaps: critiqueResult.critique.gaps,
    })
    : null

  // ── STAGE 5: REFINE (only when critique says so) ─────────────────────
  if (critiqueResult.critique && critiqueResult.critique.decision === "refine") {
    const refineResult = await runRefineStage({
      section: args.section,
      draft: draftResult.draft,
      critique: critiqueResult.critique,
      evidence,
      upstreamFull: args.upstreamFull,
      upstreamDigest: args.upstreamDigest,
      rawIdea: args.rawIdea,
      intake: args.intake,
      tier: args.tier,
    })
    stageMetrics.push(refineResult.metrics)
    if (refineResult.refined) {
      finalDraft = refineResult.refined
      didRefine = true
      // Run a second critique on the refined draft to update the score.
      // Force single-layer Sonnet here — we just spent on refine, we want a
      // careful score on the new version, not a fast Haiku check.
      const reCritique = await runCritiqueStage({
        section: args.section,
        draft: refineResult.refined,
        rawIdea: args.rawIdea,
        intake: args.intake,
        useTwoLayer: false,
      })
      stageMetrics.push(reCritique.metrics)
      if (reCritique.critique) {
        finalScore = reCritique.critique.qualityScore
        criticNotes = JSON.stringify({
          notes: reCritique.critique.notes,
          axes: reCritique.critique.axes,
          gaps: reCritique.critique.gaps,
          refined: true,
          preRefineScore: critiqueResult.critique.qualityScore,
        })
      }
    } else {
      warnings.push(`Refine stage failed: ${refineResult.metrics.errorMsg ?? "unknown"}. Shipping pre-refine draft.`)
    }
  }

    // ── SHIP GATE ────────────────────────────────────────────────────────
  //
  // The pipeline measured this section's quality accurately and then, until
  // now, ignored the measurement. A section the critic scored 0.0 with the
  // note "completely empty — every field is a blank string or empty array,
  // this must be written from scratch" was persisted as `complete` and the
  // founder was charged 35 credits for it. Another, at 0.47: "the founder
  // cannot make a single decision from this draft. Fix the empty fields
  // before this ships." It shipped.
  //
  // Two signals, because they catch different failures. The score catches a
  // draft that is present but worthless; the empty-field count catches one
  // that tolerantParse quietly completed — it fills missing fields with ""
  // and [] so the schema passes, which is right for one dropped field and
  // wrong for nine.
  //
  // Failing here rather than shipping means the orchestrator's existing
  // refund path fires, so nobody pays for an empty section. It also skips
  // the polish call on a section we are about to reject.
  const emptiness = emptyFieldRatio(finalDraft.content)
  const tooEmpty = emptiness.total >= 3 && emptiness.empty / emptiness.total >= MAX_EMPTY_RATIO
  const tooWeak = finalScore !== null && finalScore < SHIP_FLOOR

  if (tooWeak || tooEmpty) {
    const why = tooWeak
      ? `quality ${finalScore!.toFixed(2)} is below the ${SHIP_FLOOR} floor`
      : `${emptiness.empty} of ${emptiness.total} fields came back empty`
    const tokens = totalTokens(stageMetrics)
    await persistSectionFailed({
      ideaId: args.ideaId,
      sectionKey: args.section.key,
      errorMsg: `Not shipped — ${why}. Re-run this section.`,
      inputTokens: tokens.input,
      outputTokens: tokens.output,
    })
    warnings.push(`Ship gate rejected this section: ${why}.`)
    return {
      sectionKey: args.section.key,
      outcome: "failed",
      finalQualityScore: finalScore,
      refined: didRefine,
      stageMetrics,
      warnings,
      errorMsg: `Not shipped — ${why}.`,
    }
  }

// ── STAGE 5.5: POLISH ────────────────────────────────────────────────
  // Single Haiku call extracts TL;DR + 3 "this week" actions and scans for
  // consultant-jargon. If jargon found, replaces content with a rewritten
  // version. Always-on — every section gets a TL;DR + actions for the UI.
  const polishResult = await runPolishStage({
    section: args.section,
    content: finalDraft.content,
    rawIdea: args.rawIdea,
  })
  stageMetrics.push(polishResult.metrics)

  // If polish gave us a jargon rewrite, use it instead of the original draft.
  let contentToPersist = finalDraft.content
  if (polishResult.polish?.hadJargon && polishResult.polish.rewrittenContent !== undefined) {
    contentToPersist = polishResult.polish.rewrittenContent
  } else if (polishResult.polish?.hadJargon) {
    warnings.push(
      `Jargon detected (${polishResult.polish.jargonHits.join(", ")}) but no rewrite provided — shipping original.`,
    )
  }

  // Build V3 meta block — attached to content as a `_v3_meta` field so the
  // existing IdeaSection.content shape stays intact. UI reads this when
  // pipelineVersion === "v3".
  if (polishResult.polish) {
    const meta: V3SectionMeta = {
      pipelineVersion: "v3",
      tldr: polishResult.polish.tldr,
      thisWeek: polishResult.polish.thisWeek,
      jargonRewritten: polishResult.polish.hadJargon && polishResult.polish.rewrittenContent !== undefined,
    }
    // Attach meta to content. If content is an object, spread the meta in.
    // If it's a primitive or array, wrap it under a `value` key alongside meta.
    if (contentToPersist && typeof contentToPersist === "object" && !Array.isArray(contentToPersist)) {
      contentToPersist = { ...contentToPersist as Record<string, unknown>, _v3_meta: meta }
    } else {
      contentToPersist = { value: contentToPersist, _v3_meta: meta }
    }
  } else {
    warnings.push("Polish stage failed — section ships without TL;DR or actions.")
  }

  // ── STAGE 6: PERSIST ─────────────────────────────────────────────────
  const tokens = totalTokens(stageMetrics)
  const row = await persistSectionComplete({
    ideaId: args.ideaId,
    sectionKey: args.section.key,
    content: contentToPersist,
    rawText: finalDraft.rawText ?? null,
    inputTokens: tokens.input,
    outputTokens: tokens.output,
    modelUsed: finalDraft.modelUsed,
    qualityScore: finalScore,
    criticNotes,
    refined: didRefine,
  })

  // Version snapshot — immutable record of this run, best-effort. Points
  // IdeaSection.currentVersionId at the new row. Never fails the section.
  if (row) {
    await recordSectionVersion({
      ideaSectionId: row.id,
      ideaId: args.ideaId,
      sectionKey: args.section.key,
      content: contentToPersist,
      rawText: finalDraft.rawText ?? null,
      qualityScore: finalScore,
      criticNotes,
      inputTokens: tokens.input,
      outputTokens: tokens.output,
      modelUsed: finalDraft.modelUsed,
      runReason: args.runReason ?? "initial",
    })
  }

  // Citation extraction — best-effort, non-fatal.
  if (row) {
    const sources = extractSources(finalDraft.content)
    if (sources.length > 0) {
      await persistSources(args.ideaId, row.id, sources).catch((e) =>
        console.warn(`[v3-run-section] ${args.section.key} citation persist failed:`, (e as Error)?.message),
      )
      checkSourceLivenessAsync(args.ideaId, row.id).catch(() => null)
    }
  }

  const polishedNote = polishResult.polish?.hadJargon ? "jargon-rewritten" : "no-jargon"
  const tldrNote = polishResult.polish ? "tldr-set" : "no-tldr"
  console.log(
    `[v3-run-section] ${args.section.key} complete — score=${finalScore?.toFixed(2) ?? "n/a"} refined=${didRefine} polished=${tldrNote}/${polishedNote} durationMs=${Date.now() - t0} tokens=${tokens.input}+${tokens.output}`,
  )

  return {
    sectionKey: args.section.key,
    outcome: "complete",
    finalContent: contentToPersist,
    finalQualityScore: finalScore,
    refined: didRefine,
    stageMetrics,
    warnings,
  }
}
