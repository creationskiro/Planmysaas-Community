/**
 * Orchestrator V2 — sequential per-section validation pipeline.
 * ───────────────────────────────────────────────────────────────────────────
 * Phase C of the v2 rebuild (2026-05-18). Replaces orchestrator.ts's
 * "Quick / Full / Upgrade tier + parallel-by-phase + flat upfront charge"
 * model with a single sequential pipeline keyed off `Idea.kind`:
 *
 *   • Strictly sequential — one section at a time, in topological order of
 *     the declared dependencies. Even sections with no shared deps run
 *     one-after-the-other so each starts with the freshest possible context.
 *     Slower than v1's parallel-by-phase, but matches the user's vision
 *     ("real professionals don't parallelize their thinking").
 *
 *   • Per-section credit charge — chargeSection() before each section starts.
 *     If a section fails, refundSection() makes the user whole for that
 *     specific section. No upfront flat charge.
 *
 *   • No silent kill-switches — wall-clock + cost-ceiling retired. If the
 *     user's workspace runs out of credits mid-run, the orchestrator stops
 *     gracefully and leaves remaining sections at `pending`. User tops up
 *     and re-invokes; orchestrator picks up where it left off.
 *
 *   • Failed sections don't auto-retry. They're left at `failed` and the
 *     user uses the Nova chat `idea_section.regenerate` tool (Phase H) for
 *     a deliberate, single-section retry. No critic loop.
 *
 *   • Blocked sections — when section N's deps are all `failed`/`blocked`,
 *     section N is marked `blocked` (new status, valid because schema is
 *     `String` not enum). User regenerates the failing dep first; on the
 *     next orchestrator invocation, formerly-blocked sections become
 *     `pending` again and run.
 *
 *   • Kind-aware filtering — kind="new" runs all greenfield sections;
 *     kind="upgrade" runs only the 5 U-tier sections.
 *
 * Spec: docs/idea-validation/12-NOVA-INTELLIGENT-EDITS.md plus the v2
 * rebuild memory at project_idea_validation_v2_rebuild.md.
 */

import { db } from "@/lib/db"
import { runSection } from "./generator"
import { ALL_SECTIONS } from "./sections/registry"
import {
  type SectionDef,
  type SectionGenerationContext,
} from "./sections/types"
import {
  chargeSection,
  refundSection,
  CreditError,
} from "./section-pricing-server"
import {
  type AnyVerdict,
  type IdeaStatus,
  type IntakeAnswers,
  type ReportTier,
  type UpgradeIntakeAnswers,
} from "./types"
import { estimateUsdByModel } from "./cost"
import { maybeAlertOpsCritical } from "@/lib/observability/ops-alert"

// ── Public entry ────────────────────────────────────────────────────────

export type IdeaKind = "new" | "upgrade"

export interface RunOrchestratorV2Args {
  ideaId:        string
  workspaceId:   string
  userId:        string
  rawInput:      string
  intake:        IntakeAnswers
  upgradeIntake?: UpgradeIntakeAnswers
  /** "new" (greenfield, 25 sections) or "upgrade" (5 U.1–U.5 sections). */
  kind:          IdeaKind
  /**
   * When true, sections currently at `failed` or `blocked` get reset to
   * `pending` before the run starts. Used by the explicit "retry all
   * failed" UI action. Default false — usual resume flow leaves failed
   * rows alone so the user makes a deliberate Nova-regenerate per section.
   */
  retryFailedAndBlocked?: boolean
}

export interface RunOrchestratorV2Result {
  /** Final IdeaStatus written to the Idea row. */
  finalStatus: IdeaStatus
  /** Map of sectionKey → terminal status. Useful for callers writing audit. */
  sectionOutcomes: Map<string, "complete" | "failed" | "blocked" | "pending">
  /** Sum of credits debited THIS RUN (refunds netted out). */
  netCreditsCharged: number
  /** If we stopped because credits ran out mid-run. */
  ranOutOfCredits:   boolean
}

// ── Helpers ─────────────────────────────────────────────────────────────

/** Filter the registry to the section set for this kind. */
function sectionsForKind(kind: IdeaKind): SectionDef[] {
  const wanted = kind === "upgrade" ? "upgrade-quick" : "full"
  return ALL_SECTIONS.filter((s) => s.tiers.includes(wanted))
}

/**
 * Kahn's algorithm topological sort, stable wrt registry order. Throws
 * loudly on a cycle — cycles in section deps are a code bug, never a
 * runtime condition we should silently work around.
 */
function topologicalSort(sections: SectionDef[]): SectionDef[] {
  const byKey = new Map(sections.map((s) => [s.key, s]))
  const registryIndex = new Map(sections.map((s, i) => [s.key, i]))
  const inDegree = new Map<string, number>()
  const adjacents = new Map<string, string[]>()

  for (const s of sections) {
    inDegree.set(s.key, 0)
    adjacents.set(s.key, [])
  }
  for (const s of sections) {
    for (const dep of s.dependencies) {
      // Ignore deps that aren't in this kind's section set (e.g. a section
      // tagged ["full"] dep'ing on something tagged ["upgrade-quick"]).
      if (!byKey.has(dep)) continue
      inDegree.set(s.key, (inDegree.get(s.key) ?? 0) + 1)
      adjacents.get(dep)!.push(s.key)
    }
  }

  // Seed queue with all zero-indegree nodes in original registry order.
  const ready: string[] = []
  for (const s of sections) if ((inDegree.get(s.key) ?? 0) === 0) ready.push(s.key)

  const out: SectionDef[] = []
  while (ready.length > 0) {
    // Always pull the one with the lowest registry index — gives a stable,
    // deterministic order that visually matches how sections are listed.
    ready.sort((a, b) => (registryIndex.get(a) ?? 0) - (registryIndex.get(b) ?? 0))
    const key = ready.shift()!
    out.push(byKey.get(key)!)
    for (const next of adjacents.get(key) ?? []) {
      const remaining = (inDegree.get(next) ?? 0) - 1
      inDegree.set(next, remaining)
      if (remaining === 0) ready.push(next)
    }
  }

  if (out.length !== sections.length) {
    const stuck = sections.filter((s) => !out.find((o) => o.key === s.key)).map((s) => s.key)
    throw new Error(`Dependency cycle in section graph — stuck on: ${stuck.join(", ")}`)
  }
  return out
}

/**
 * Kahn's algorithm grouped into "ready-together" layers. Each inner array
 * contains sections whose dependencies are all satisfied by earlier layers
 * — they can run IN PARALLEL with each other within the layer.
 *
 * Phase G.1 (2026-05-18) optimization: the orchestrator used to run all
 * sections strictly in series, which dragged validation to ~25-40 min on a
 * 25-section greenfield run. With parallel-within-layer, the wall-clock
 * drops to ~8-12 min while preserving dependency ordering — i.e., quality
 * isn't sacrificed because no section runs before its real deps complete.
 *
 * Layer N starts only after layer N-1 fully settles (Promise.allSettled).
 * This means a slow section in layer N-1 still gates everything downstream
 * — but a slow section among PEERS doesn't gate its siblings.
 */
function topologicalLayers(sections: SectionDef[]): SectionDef[][] {
  const byKey = new Map(sections.map((s) => [s.key, s]))
  const registryIndex = new Map(sections.map((s, i) => [s.key, i]))
  const inDegree = new Map<string, number>()

  for (const s of sections) inDegree.set(s.key, 0)
  for (const s of sections) {
    for (const dep of s.dependencies) {
      if (!byKey.has(dep)) continue
      inDegree.set(s.key, (inDegree.get(s.key) ?? 0) + 1)
    }
  }

  const layers: SectionDef[][] = []
  const completed = new Set<string>()

  while (completed.size < sections.length) {
    // Find all sections whose deps are fully satisfied AND haven't been
    // emitted yet. These form the next layer.
    const layer = sections
      .filter((s) => !completed.has(s.key))
      .filter((s) => s.dependencies.every(
        (dep) => !byKey.has(dep) || completed.has(dep),
      ))

    if (layer.length === 0) {
      // No ready section but graph not empty → cycle.
      const stuck = sections.filter((s) => !completed.has(s.key)).map((s) => s.key)
      throw new Error(`Dependency cycle in section graph — stuck on: ${stuck.join(", ")}`)
    }

    // Stable order within a layer — matches registry order so SSE skeletons
    // animate predictably even though sections actually run in parallel.
    layer.sort((a, b) => (registryIndex.get(a.key) ?? 0) - (registryIndex.get(b.key) ?? 0))
    layers.push(layer)
    for (const s of layer) completed.add(s.key)
  }
  return layers
}

/**
 * Map kind → the `tier` value to pass through to buildPrompt(). Existing
 * section files ternary on this to pick deep variants — we always pick the
 * deepest one for v2 since there's no "lite" tier anymore.
 */
function tierForKind(kind: IdeaKind): ReportTier {
  return kind === "upgrade" ? "upgrade-quick" : "full"
}

/** Idempotent section-row ensure: creates rows at pending if missing. */
async function ensureSectionRows(args: {
  ideaId: string
  sections: SectionDef[]
  tier: ReportTier
}): Promise<void> {
  await Promise.all(
    args.sections.map((def) =>
      db.ideaSection.upsert({
        where: { ideaId_sectionKey: { ideaId: args.ideaId, sectionKey: def.key } },
        create: {
          ideaId:     args.ideaId,
          sectionKey: def.key,
          phase:      def.phase,
          tier:       args.tier,
          status:     "pending",
        },
        update: {}, // existing rows preserved — orchestrator decides per-section what to do
      }).catch((e) => {
        // If the upsert hiccups, surface but don't kill the whole run —
        // generator's update path will create the row implicitly.
        console.error(`[orchestrator-v2] ensure row failed for ${def.key}:`, (e as Error).message)
      }),
    ),
  )
}

/** Reset failed/blocked rows to pending — used when retryFailedAndBlocked. */
async function resetForRetry(args: {
  ideaId: string
  sectionKeys: string[]
}): Promise<void> {
  await db.ideaSection.updateMany({
    where: {
      ideaId:     args.ideaId,
      sectionKey: { in: args.sectionKeys },
      status:     { in: ["failed", "blocked"] },
    },
    data: {
      status:      "pending",
      errorMsg:    null,
      completedAt: null,
    },
  })
}

/**
 * Lazy-load a section's parsed content for use as upstream context. Returns
 * null if the section doesn't exist or isn't complete.
 */
async function readSectionContent(
  ideaId: string,
  sectionKey: string,
): Promise<unknown | null> {
  const row = await db.ideaSection.findUnique({
    where: { ideaId_sectionKey: { ideaId, sectionKey } },
    select: { status: true, content: true },
  })
  if (!row || row.status !== "complete") return null
  return row.content
}

// ── Main entry ──────────────────────────────────────────────────────────

export async function runIdeaPipelineV2(
  args: RunOrchestratorV2Args,
): Promise<RunOrchestratorV2Result> {
  const { ideaId, workspaceId, userId, kind } = args
  const t0 = Date.now()

  // 1. Resolve the section set + group into ready-together layers.
  // Phase G.1 (2026-05-18): parallel-by-layer. Each layer's sections are
  // independent of each other (no inter-section deps) so they run via
  // Promise.allSettled. Layer N+1 starts only after layer N fully settles,
  // preserving the dependency-respecting upstream context.
  const sectionsInKind = sectionsForKind(kind)
  const layers = topologicalLayers(sectionsInKind)
  const allSections = layers.flat()
  const tier = tierForKind(kind)

  console.log(
    `[orchestrator-v2] ${ideaId} starting kind=${kind} ` +
    `${allSections.length} sections in ${layers.length} layers ` +
    `(${layers.map((l) => l.length).join("+")})`,
  )

  await ensureSectionRows({ ideaId, sections: allSections, tier })

  if (args.retryFailedAndBlocked) {
    await resetForRetry({ ideaId, sectionKeys: allSections.map((s) => s.key) })
  }

  // 2. Move Idea.status to a "running" state matching the kind.
  const runningStatus: IdeaStatus = kind === "upgrade" ? "upgrade_running" : "full_running"
  await db.idea.update({
    where: { id: ideaId },
    data:  { status: runningStatus },
  }).catch(() => null)

  // 3. Layer-by-layer execution. Within a layer: parallel. Between layers:
  // strictly serial (next layer waits for current to settle).
  const outcomes = new Map<string, "complete" | "failed" | "blocked" | "pending">()
  const upstream: Record<string, unknown> = {}
  let netCharged = 0
  let ranOutOfCredits = false

  /**
   * Run one section end-to-end: read current row → dep gate → charge →
   * runSection → finalize outcome (refund on fail, cache content on success).
   * Designed to be safe under Promise.allSettled — own try/catch, no throws.
   * Mutates `outcomes`, `upstream`, `netCharged`, `ranOutOfCredits` via
   * a returned patch that the layer-driver merges sequentially (no shared
   * mutable state races).
   */
  async function runOneSection(def: SectionDef): Promise<{
    key:        string
    outcome:    "complete" | "failed" | "blocked" | "pending"
    charged?:   number   // signed: + = charged, - = refund
    upstreamContent?: unknown
  }> {
    // 3a. Read current row status — may have been left from a prior partial
    // run. complete → skip silently, failed → skip, blocked → re-evaluate
    // via dep check below, pending → run.
    const row = await db.ideaSection.findUnique({
      where: { ideaId_sectionKey: { ideaId, sectionKey: def.key } },
      select: { status: true, content: true },
    }).catch(() => null)
    const currentStatus = row?.status ?? "pending"

    if (currentStatus === "complete") {
      return {
        key:     def.key,
        outcome: "complete",
        upstreamContent: row?.content ?? undefined,
      }
    }
    if (currentStatus === "failed") {
      return { key: def.key, outcome: "failed" }
    }

    // 3b. Dependency gate — block if any dep is not complete in `outcomes`.
    // Layers guarantee deps are processed in EARLIER layers, so this is safe
    // to check against the outcomes-so-far snapshot.
    const failedOrBlockedDep = def.dependencies.find((dep) => {
      const depOutcome = outcomes.get(dep)
      return depOutcome === "failed" || depOutcome === "blocked"
    })
    if (failedOrBlockedDep) {
      await db.ideaSection.update({
        where: { ideaId_sectionKey: { ideaId, sectionKey: def.key } },
        data: {
          status:   "blocked",
          errorMsg: `Blocked by failed/blocked dependency: ${failedOrBlockedDep}. Regenerate that section first.`,
        },
      }).catch(() => null)
      return { key: def.key, outcome: "blocked" }
    }

    // 3c. Charge per-section. If insufficient credits → stop this section
    // (return outcome=pending; layer driver detects and aborts remaining layers).
    let charged = 0
    try {
      const r = await chargeSection({ workspaceId, userId, sectionKey: def.key, ideaId })
      charged = r.charged
    } catch (e) {
      if (e instanceof CreditError && e.code === "insufficient_credits") {
        console.warn(
          `[orchestrator-v2] ${ideaId} section ${def.key} — insufficient credits ` +
          `(needed ${e.required}, balance ${e.balance})`,
        )
        return { key: def.key, outcome: "pending" }
      }
      throw e
    }

    // 3d. Run the section. `runSection` flips DB status pending → running →
    // complete/failed and persists tokens/content/errorMsg.
    const ctx: SectionGenerationContext = {
      ideaId,
      rawInput:     args.rawInput,
      intake:       args.intake,
      upgradeIntake: args.upgradeIntake,
      // Each parallel section in the layer sees the SAME upstream snapshot
      // (built before the layer started). Sections within a layer can't see
      // each other's outputs by design — that's enforced by the topological
      // layering: if A's output is needed by B, B is in a later layer.
      upstream:     { ...upstream },
      // Filled by generator BEFORE buildPrompt if def.prefetch is defined.
      // Default {} so sections that read ctx.prefetched don't need a guard.
      prefetched:   {},
      tier,
    }
    let result = await runSection(def, ctx).catch((err) => ({
      ok:         false,
      sectionKey: def.key,
      errorMsg:   (err as Error)?.message ?? "Unknown error in runSection",
    } as const))

    // Auto-retry once on failure before giving up. Most failures are transient
    // (parse error, brief API hiccup). The retry resets DB status to pending so
    // runSection starts clean. No retry on credit errors (handled above).
    if (!result.ok) {
      console.warn(`[orchestrator-v2] ${ideaId}/${def.key} failed on attempt 1 — auto-retrying in 6s (${result.errorMsg?.slice(0, 120)})`)
      await db.ideaSection.updateMany({
        where: { ideaId, sectionKey: def.key },
        data:  { status: "pending", errorMsg: null, startedAt: null },
      }).catch(() => null)
      await new Promise((r) => setTimeout(r, 6_000))
      result = await runSection(def, ctx).catch((err) => ({
        ok:         false,
        sectionKey: def.key,
        errorMsg:   (err as Error)?.message ?? "Unknown error in runSection (retry)",
      } as const))
    }

    if (result.ok) {
      let content: unknown = undefined
      if ("contentSnapshot" in result && result.contentSnapshot !== undefined) {
        content = result.contentSnapshot
      } else {
        content = await readSectionContent(ideaId, def.key)
      }
      return {
        key:             def.key,
        outcome:         "complete",
        charged,
        upstreamContent: content ?? undefined,
      }
    }

    // 3e. Section failed — alert admin if this is a platform-wide infra
    // incident (deduped), then refund and return.
    void maybeAlertOpsCritical("idea-validation (v2)", "errorMsg" in result ? result.errorMsg : null)
    let refunded = 0
    try {
      refunded = await refundSection({
        workspaceId, userId, sectionKey: def.key, ideaId, reason: "failed",
      })
    } catch (refundErr) {
      console.error(
        `[orchestrator-v2] ${ideaId} refund failed for ${def.key}:`,
        (refundErr as Error)?.message,
      )
    }
    return { key: def.key, outcome: "failed", charged: charged - refunded }
  }

  // Drive the layers.
  for (let layerIdx = 0; layerIdx < layers.length; layerIdx++) {
    if (ranOutOfCredits) break
    const layer = layers[layerIdx]
    console.log(
      `[orchestrator-v2] ${ideaId} layer ${layerIdx + 1}/${layers.length} starting ` +
      `(${layer.length} sections: ${layer.map((s) => s.key).join(", ")})`,
    )

    // Snapshot outcomes before launching this layer — none of the layer's
    // sections can affect each other's dep checks (by design). We pass
    // outcomes BY REFERENCE so each section sees prior-layer outcomes.
    const settled = await Promise.allSettled(layer.map((def) => runOneSection(def)))

    // Merge results into the shared state. Sequential merge — no concurrency
    // here, so map mutations are safe.
    for (let i = 0; i < settled.length; i++) {
      const res = settled[i]
      const def = layer[i]
      if (res.status === "rejected") {
        // runOneSection has its own try/catch, but bug defense.
        console.error(
          `[orchestrator-v2] ${ideaId} unexpected throw on ${def.key}:`,
          (res.reason as Error)?.message,
        )
        outcomes.set(def.key, "failed")
        continue
      }
      const r = res.value
      outcomes.set(r.key, r.outcome)
      if (r.charged !== undefined) netCharged += r.charged
      if (r.upstreamContent !== undefined && r.upstreamContent !== null) {
        upstream[r.key] = r.upstreamContent
      }
      if (r.outcome === "pending") {
        // Indicates insufficient credits — stop layer driving.
        ranOutOfCredits = true
      }
    }
  }

  // 4. Determine final status. Three buckets:
  //    a) All sections complete → kind-appropriate "done" status
  //    b) Ran out of credits → leave at running's predecessor so UI shows
  //       "pause + topup" affordance (we reuse intake_complete for that)
  //    c) Anything else (some failed/blocked) → keep at running's done
  //       form so the report stays readable; failed/blocked rows surface
  //       in the section list with their explanatory errorMsg
  const allComplete = allSections.every((s) => outcomes.get(s.key) === "complete")
  const noneStarted = allSections.every((s) => {
    const o = outcomes.get(s.key)
    return o === "pending" || o === undefined
  })

  let finalStatus: IdeaStatus
  if (ranOutOfCredits && noneStarted) {
    finalStatus = "intake_complete"
  } else if (kind === "upgrade") {
    finalStatus = allComplete || !ranOutOfCredits ? "upgrade_done" : "upgrade_running"
  } else {
    finalStatus = allComplete || !ranOutOfCredits ? "full_done" : "full_running"
  }

  // 5. Lift verdict + roast fields onto the Idea row (parity with v1 so the
  //    list view + share routes don't break). Only writes when the relevant
  //    section landed successfully.
  const verdictKey = kind === "upgrade" ? "upgrade-verdict" : "quick-verdict"
  const verdictSection = await db.ideaSection.findUnique({
    where: { ideaId_sectionKey: { ideaId, sectionKey: verdictKey } },
    select: { status: true, content: true },
  }).catch(() => null)

  let verdict: AnyVerdict | null = null
  let verdictScore: number | null = null
  let verdictBlurb: string | null = null
  if (verdictSection?.status === "complete" && verdictSection.content) {
    const v = verdictSection.content as Record<string, unknown>
    if (typeof v.verdict === "string") verdict = v.verdict as AnyVerdict
    if (typeof v.score === "number")   verdictScore = v.score as number
    if (typeof v.blurb === "string")   verdictBlurb = v.blurb as string
  }

  let roastText: string | null = null
  if (kind === "new") {
    const roastSection = await db.ideaSection.findUnique({
      where: { ideaId_sectionKey: { ideaId, sectionKey: "roast" } },
      select: { status: true, content: true },
    }).catch(() => null)
    if (roastSection?.status === "complete" && roastSection.content) {
      const r = roastSection.content as Record<string, unknown>
      if (typeof r.text === "string") roastText = r.text as string
    }
  }

  // ── Final-update with run metrics ────────────────────────────────────
  // Aggregate run metrics so /admin/idea-validation has cost + timing visibility
  // for v2 runs (parallel to what orchestrator.ts persists for v1). All written
  // in ONE idea.update so a partial-write can't leave verdict-set but report-
  // missing. `pipelineVersion: "v2"` lets the admin reader distinguish runs.
  const durationMs = Date.now() - t0
  const outcomeValues = [...outcomes.values()]
  const completedSections = outcomeValues.filter((o) => o === "complete").length
  const failedSections    = outcomeValues.filter((o) => o === "failed").length

  // Best-effort token aggregation. If it fails we still persist the report blob
  // with totalUsd=0 — timing + section counts are useful on their own.
  //
  // Priced per section, because a run mixes Opus verdict sections with Sonnet
  // body sections and one blended rate is wrong for both. The aggregate this
  // replaced applied Sonnet's rate to everything, which reported Opus runs at
  // a fifth of their real cost.
  const sectionCosts = await db.ideaSection.findMany({
    where:  { ideaId },
    select: { inputTokens: true, outputTokens: true, modelUsed: true },
  }).catch(() => [])
  const totalUsd = estimateUsdByModel(sectionCosts)

  // Per-section pipeline — no flat-charge / pipeline-level kill-switch.
  // `refunded` stays false because v2 refunds happen per-section as they fail.
  const reportBlob = {
    totalUsd,
    completedSections,
    failedSections,
    durationMs,
    killSwitch:      null,
    refunded:        false,
    pipelineVersion: "v2",
  }

  await db.idea.update({
    where: { id: ideaId },
    data: {
      status:       finalStatus,
      verdict,
      verdictScore,
      verdictBlurb,
      ...(roastText ? { roastText } : {}),
      // kind="upgrade" piggybacks on quickReport with a kind marker (matches v1).
      ...(kind === "upgrade"
        ? { quickReport: { ...reportBlob, kind: "upgrade" } as never }
        : { fullReport:  reportBlob as never }),
    },
  }).catch((e) => {
    console.error(`[orchestrator-v2] ${ideaId} final idea update failed:`, (e as Error)?.message)
  })

  // Fire email-when-ready notification on completed run (best-effort)
  const completedCount = [...outcomes.values()].filter((o) => o === "complete").length
  if (!ranOutOfCredits && completedCount > 0 && verdict && (finalStatus === "full_done" || finalStatus === "upgrade_done")) {
    const { sendIdeaReadyEmail } = await import("./email-notification")
    sendIdeaReadyEmail({
      ideaId,
      verdict,
      verdictScore,
      verdictBlurb,
      tier: kind === "upgrade" ? "upgrade" : "full",
      completedSections: completedCount,
      totalSections: outcomes.size,
    }).catch((e) => {
      console.warn(`[orchestrator-v2] ${ideaId} email notification failed:`, (e as Error)?.message)
    })
  }

  console.log(
    `[orchestrator-v2] ${ideaId} done — kind=${kind} status=${finalStatus} ` +
    `outcomes=${JSON.stringify(Object.fromEntries(outcomes))} ` +
    `netCharged=${netCharged} durationMs=${durationMs} totalUsd=${totalUsd.toFixed(4)}`,
  )

  return {
    finalStatus,
    sectionOutcomes: outcomes,
    netCreditsCharged: netCharged,
    ranOutOfCredits,
  }
}
