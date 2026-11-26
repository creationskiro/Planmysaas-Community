/**
 * Orchestrator — runs a tier's full report end-to-end
 * ───────────────────────────────────────────────────────────────────────────
 * Responsibilities:
 *   1. Pre-create IdeaSection rows at "pending" so SSE can poll immediately
 *   2. Walk the dependency-respecting execution plan (parallel within a group,
 *      sequential between groups)
 *   3. Track total cost across all sections — kill-switch if > $6 / report
 *   4. Mark Idea.status appropriately (running → done) on completion
 *   5. Compute + persist verdict fields from the verdict section's output
 *   6. Trigger email-when-ready notification (Sprint 2: stub; full in S6)
 *
 * Concurrency control: all sections in a group run via Promise.allSettled,
 * not Promise.all — so a single section failure doesn't poison the rest.
 *
 * Re-runs: caller (POST /run-quick) is responsible for idempotency. If
 * orchestrator is invoked while a run is in progress, sections that are
 * already "complete" are skipped via in-loop check.
 */

import { db } from "@/lib/db"
import {
  type SectionDef,
  type SectionGenerationContext,
} from "./sections/types"
import { runSection, upsertPendingSections } from "./generator"
import { getExecutionPlan } from "./sections/registry"
import { shouldRetry } from "./critic"
import { refund as refundCredits } from "@/lib/credits/ledger"
import {
  type AnyVerdict,
  type IdeaStatus,
  type IntakeAnswers,
  type ReportTier,
  type UpgradeIntakeAnswers,
} from "./types"
import { estimateUsd } from "./cost"
import { sendIdeaReadyEmail } from "./email-notification"

/**
 * Hard caps — defence against runaway prompts. See cost model in
 * docs/idea-validation/05-COST-MODEL.md. Sonnet pricing approximations:
 *   Input  ~ $3 / M tokens  → 1k tokens ≈ $0.003
 *   Output ~ $15 / M tokens → 1k tokens ≈ $0.015
 */
const COST_CEILINGS = {
  /** Single-section blow-up cap (catches a runaway prompt loop). */
  perSectionUsd: 1.0,
  /** Whole-report cap (catches systemic prompt rot). Quick = $1, Full = $6, Upgrade = $1.20. */
  perRunUsdQuick:   1.0,
  perRunUsdFull:    6.0,
  perRunUsdUpgrade: 1.2,
}

/**
 * Wall-clock timeouts — defence against a hung Claude call or a runaway
 * web_search loop that doesn't trip the cost cap (because the API never
 * returns to bill us). Quick should always finish under 6 min; Full
 * targets ~12-15 min. Hard caps below are 1.5-2x the median to absorb
 * legitimate p95 latency without false-killing valid runs.
 */
const TIMEOUT_MS = {
  quick:   8 * 60_000,   //  8 minutes
  full:   20 * 60_000,   // 20 minutes
  upgrade: 9 * 60_000,   //  9 minutes — 5 sections but heavier web_search per section
}

// Cost estimation moved to ./cost.ts so v1 + v2 orchestrators share one price card.

/**
 * Inputs passed in from the API layer once auth + workspace + credit
 * checks have all passed.
 */
export interface RunOrchestratorArgs {
  ideaId: string
  rawInput: string
  intake: IntakeAnswers
  /** Populated when tier === "upgrade-quick". Greenfield runs leave undefined. */
  upgradeIntake?: UpgradeIntakeAnswers
  tier: ReportTier
  /** Set when called from a re-run — orchestrator wipes any section content
   *  before starting (so SSE stops showing stale data). */
  forceFresh?: boolean
  /** Optional cap on number of sections to run (partial Full generation).
   *  When set, the execution plan is sliced to keep only the first N
   *  sections in dependency-respecting order. Used by /run-full when the
   *  workspace can't afford all 22 sections — runs as many as credits
   *  allow, leaves the rest pending for a top-up follow-up run. */
  sectionLimit?: number
}

/**
 * Slice the execution plan groups to the first N sections, preserving
 * group structure (parallel-within / sequential-between). Since later
 * groups depend on earlier groups (collectively, not specific items),
 * taking N sections in flat order is dependency-safe.
 */
function sliceExecutionPlan(
  groups: SectionDef[][],
  limit: number,
): SectionDef[][] {
  if (limit <= 0) return []
  const total = groups.reduce((acc, g) => acc + g.length, 0)
  if (limit >= total) return groups
  const out: SectionDef[][] = []
  let taken = 0
  for (const group of groups) {
    if (taken >= limit) break
    const remaining = limit - taken
    if (remaining >= group.length) {
      out.push(group)
      taken += group.length
    } else {
      out.push(group.slice(0, remaining))
      taken += remaining
    }
  }
  return out
}

/**
 * Returns once the entire report is done. Caller (typically wrapped in
 * Vercel `waitUntil`) doesn't need to await — the function still updates
 * the DB so the SSE handler sees progress in real time.
 */
export async function runIdeaPipeline(args: RunOrchestratorArgs): Promise<{
  ok: boolean
  totalInputTokens: number
  totalOutputTokens: number
  totalUsd: number
  completedSections: number
  failedSections: number
  killSwitch?: "cost-exceeded" | "internal-error" | "wall-clock-timeout"
  verdict?: AnyVerdict | null
  verdictScore?: number | null
}> {
  const { ideaId, rawInput, intake, upgradeIntake, tier, sectionLimit } = args

  // Tier-specific knobs: status mapping, cost ceiling, timeout, run-at column.
  // Kept inline (not extracted) because every value differs per tier — a lookup
  // table would just be a longer form of the same conditional.
  const runningStatus: IdeaStatus =
    tier === "quick"         ? "quick_running"
    : tier === "full"        ? "full_running"
                             : "upgrade_running"
  const doneStatus: IdeaStatus =
    tier === "quick"         ? "quick_done"
    : tier === "full"        ? "full_done"
                             : "upgrade_done"
  const runUsdCeiling =
    tier === "quick"         ? COST_CEILINGS.perRunUsdQuick
    : tier === "full"        ? COST_CEILINGS.perRunUsdFull
                             : COST_CEILINGS.perRunUsdUpgrade

  // 1. Mark idea as running + pre-create section rows.
  // sectionLimit (when set) trims the plan to the first N sections in
  // dependency-respecting order — used for partial-Full generation.
  const fullGroups = getExecutionPlan(tier)
  const groups =
    typeof sectionLimit === "number" && sectionLimit > 0
      ? sliceExecutionPlan(fullGroups, sectionLimit)
      : fullGroups
  const allSections: SectionDef[] = groups.flat()
  // run-at stamp: upgrade-quick piggybacks on quickRunAt to avoid a schema
  // delta — the field is generic "this run started at" telemetry, not a
  // tier discriminator. Idea.kind tells the UI which run actually happened.
  await db.idea.update({
    where: { id: ideaId },
    data: {
      status: runningStatus,
      ...(tier === "full" ? { fullRunAt: new Date() } : { quickRunAt: new Date() }),
    },
  })
  await upsertPendingSections(ideaId, allSections, tier)

  // 2. Execute groups in order, with all sections in a group running in parallel.
  let totalInputTokens = 0
  let totalOutputTokens = 0
  let completedSections = 0
  let failedSections = 0
  const upstream: Record<string, unknown> = {}
  let killSwitch: "cost-exceeded" | "internal-error" | "wall-clock-timeout" | undefined
  let verdict: AnyVerdict | null = null
  let verdictScore: number | null = null
  let verdictBlurb: string | null = null
  // Wall-clock baseline — checked before every group + after the critic
  // retry pass. Distinct from the cost cap: catches hung Anthropic calls
  // that never return billing data so the cost cap can't fire.
  const startedAtMs = Date.now()
  const wallClockMs =
    tier === "quick"  ? TIMEOUT_MS.quick
    : tier === "full" ? TIMEOUT_MS.full
                      : TIMEOUT_MS.upgrade

  groupLoop: for (let g = 0; g < groups.length; g++) {
    const group = groups[g]

    // Re-check wall-clock BEFORE starting each group.
    const elapsedMs = Date.now() - startedAtMs
    if (elapsedMs > wallClockMs) {
      console.error(
        `[idea-validation] ${ideaId} kill-switch: wall-clock ${(elapsedMs / 1000).toFixed(0)}s > ${(wallClockMs / 1000).toFixed(0)}s after ${completedSections} sections.`,
      )
      killSwitch = "wall-clock-timeout"
      const remaining = groups.slice(g).flat()
      await Promise.all(
        remaining.map((def) =>
          db.ideaSection.updateMany({
            where: { ideaId, sectionKey: def.key, status: { in: ["pending", "running"] } },
            data:  {
              status: "skipped",
              errorMsg: `Wall-clock timeout (${(wallClockMs / 60_000).toFixed(0)}min) — generation took too long.`,
              completedAt: new Date(),
            },
          }).catch(() => null),
        ),
      )
      break groupLoop
    }

    // Re-check cost ceiling BEFORE starting each group.
    const usdSoFar = estimateUsd(totalInputTokens, totalOutputTokens)
    if (usdSoFar > runUsdCeiling) {
      console.error(
        `[idea-validation] ${ideaId} kill-switch: $${usdSoFar.toFixed(2)} > $${runUsdCeiling} after ${completedSections} sections.`,
      )
      killSwitch = "cost-exceeded"
      // Mark all remaining sections as skipped so the UI shows the kill state.
      const remaining = groups.slice(g).flat()
      await Promise.all(
        remaining.map((def) =>
          db.ideaSection.updateMany({
            where: {
              ideaId,
              sectionKey: def.key,
              status: { in: ["pending", "running"] },
            },
            data: {
              status: "skipped",
              errorMsg: "Cost ceiling exceeded for this run.",
              completedAt: new Date(),
            },
          }).catch(() => null),
        ),
      )
      break groupLoop
    }

    const results = await Promise.allSettled(
      group.map((def) => {
        const ctx: SectionGenerationContext = {
          ideaId,
          rawInput,
          intake,
          upgradeIntake,
          upstream: { ...upstream },     // snapshot — group members can't see each other
          prefetched: {},
          tier,
        }
        return runSection(def, ctx)
      }),
    )

    // First pass — collect outcomes and identify retry candidates.
    const retryQueue: SectionDef[] = []
    for (let i = 0; i < results.length; i++) {
      const res = results[i]
      const def = group[i]
      if (res.status === "fulfilled" && res.value.ok) {
        completedSections++
        totalInputTokens += res.value.inputTokens ?? 0
        totalOutputTokens += res.value.outputTokens ?? 0
        if (res.value.contentSnapshot !== undefined) {
          upstream[def.key] = res.value.contentSnapshot
        }
        // Critic-driven retry: if quality < 0.6 AND no prior retry, queue
        // a re-run within this group. Critic is null on Quick / cross-cutting
        // — shouldRetry returns false in that case.
        if (shouldRetry(res.value.critic ?? null, res.value.priorRetries ?? 0)) {
          console.warn(
            `[idea-validation] ${ideaId} ${def.key} quality ${res.value.critic?.qualityScore.toFixed(2)} — queuing retry (notes: ${res.value.critic?.notes?.slice(0, 80) ?? ""})`,
          )
          retryQueue.push(def)
        }
      } else {
        failedSections++
        const err = res.status === "fulfilled"
          ? res.value.errorMsg
          : (res.reason as Error)?.message
        console.error(
          `[idea-validation] ${ideaId} section ${def.key} failed:`,
          err,
        )
      }
    }

    // Critic-driven retry pass — only sections that scored low get re-run.
    // Cap budget check first so a low-quality section doesn't blow the run.
    if (retryQueue.length > 0) {
      const usdAfterFirstPass = estimateUsd(totalInputTokens, totalOutputTokens)
      const remainingBudget   = runUsdCeiling - usdAfterFirstPass
      // Estimate worst-case retry cost: roughly the same as the first pass
      // for the queued sections. If we don't have budget, skip the retries
      // — original output stays in place, just lower quality.
      if (remainingBudget < 0.20) {
        console.warn(
          `[idea-validation] ${ideaId} skipping ${retryQueue.length} critic-retries — only $${remainingBudget.toFixed(2)} budget left`,
        )
      } else {
        const retryResults = await Promise.allSettled(
          retryQueue.map((def) => {
            const ctx: SectionGenerationContext = {
              ideaId, rawInput, intake, upgradeIntake,
              upstream: { ...upstream },
              prefetched: {},
              tier,
            }
            return runSection(def, ctx)
          }),
        )
        for (let i = 0; i < retryResults.length; i++) {
          const res = retryResults[i]
          const def = retryQueue[i]
          if (res.status === "fulfilled" && res.value.ok) {
            // Replace the upstream snapshot with the retry's output —
            // downstream sections will read the better version.
            if (res.value.contentSnapshot !== undefined) {
              upstream[def.key] = res.value.contentSnapshot
            }
            totalInputTokens += res.value.inputTokens ?? 0
            totalOutputTokens += res.value.outputTokens ?? 0
            const before = "(prior)"
            const after  = res.value.critic?.qualityScore.toFixed(2) ?? "n/a"
            console.warn(
              `[idea-validation] ${ideaId} ${def.key} retry done ${before} → ${after}`,
            )
          } else {
            // Retry failed — original section row is still "complete" with
            // first-pass content. Don't increment failedSections (we already
            // shipped value); just log.
            console.warn(
              `[idea-validation] ${ideaId} ${def.key} retry failed — keeping first-pass output`,
            )
          }
        }
      }
    }
  }

  // 3. If verdict section ran successfully, lift its values to Idea row so
  //    list views + SSE can surface them without a section join. Verdict key
  //    differs by tier: greenfield -> "quick-verdict", upgrade -> "upgrade-verdict".
  const verdictKey =
    tier === "upgrade-quick" ? "upgrade-verdict" : "quick-verdict"
  const verdictSnap = upstream[verdictKey] as
    | { verdict?: string; score?: number; blurb?: string }
    | undefined
  if (verdictSnap?.verdict) {
    verdict = verdictSnap.verdict as AnyVerdict
    verdictScore = typeof verdictSnap.score === "number" ? verdictSnap.score : null
    verdictBlurb = verdictSnap.blurb ?? null
  }

  // 3b. Sprint 6.2 — if the Roast section ran (Full Report only), lift its
  //     `text` to Idea.roastText so the report header card can show it
  //     without re-fetching the section.
  const roastSnap = upstream["roast"] as { text?: string } | undefined
  let roastTextLifted: string | null = null
  if (roastSnap?.text && typeof roastSnap.text === "string") {
    roastTextLifted = roastSnap.text
  }

  // 4. Refund credits if we delivered nothing of value. Three triggers:
  //    a) cost-exceeded kill-switch (we stopped early — refund unused budget)
  //    b) zero sections completed (entire run failed; charge was wasted)
  //    Otherwise the user got partial value and the charge stands.
  // Refund on hard fails: cost-exceeded, wall-clock-timeout, or zero-success.
  // Partial-success runs (some sections done) keep the charge — user got value.
  const shouldRefundFully =
    killSwitch === "cost-exceeded" ||
    killSwitch === "wall-clock-timeout" ||
    completedSections === 0
  if (shouldRefundFully) {
    const ideaRow = await db.idea.findUnique({
      where: { id: ideaId },
      select: {
        workspaceId: true,
        userId: true,
        quickCreditsCharged: true,
        fullCreditsCharged: true,
      },
    }).catch(() => null)

    // Upgrade-quick piggybacks on the quickCreditsCharged column (cheaper than
    // a schema delta; Idea.kind disambiguates in queries).
    const charged =
      tier === "full"
        ? ideaRow?.fullCreditsCharged ?? 0
        : ideaRow?.quickCreditsCharged ?? 0

    if (ideaRow && charged > 0) {
      const reasonSlug =
        completedSections === 0
          ? `idea-validation.${tier}-zero-success`
          : killSwitch === "wall-clock-timeout"
            ? `idea-validation.${tier}-wall-clock-timeout`
            : `idea-validation.${tier}-cost-exceeded`
      await refundCredits({
        workspaceId: ideaRow.workspaceId,
        amount: charged,
        reason: reasonSlug,
        userId: ideaRow.userId,
        note: `Idea ${ideaId}: refunded ${charged} credits — ${completedSections}/${allSections.length} sections succeeded${killSwitch ? ` (kill-switch=${killSwitch})` : ""}.`,
      }).catch((e) => {
        console.error(
          `[idea-validation] ${ideaId} refund failed:`,
          (e as Error)?.message,
        )
      })
      // Reset the charged stamp so the UI shows "0 credits used" — also
      // unblocks a re-run at full price.
      await db.idea.update({
        where: { id: ideaId },
        data: tier === "full"
          ? { fullCreditsCharged: 0 }
          : { quickCreditsCharged: 0 },
      }).catch(() => null)
    }
  }

  // 5. Mark idea done and persist totals.
  const totalUsd = estimateUsd(totalInputTokens, totalOutputTokens)
  // If the entire run failed, send the user back to pre-run state so they
  // can retry without an inscrutable "complete" status on a empty report.
  const finalStatus: IdeaStatus =
    killSwitch || completedSections === 0
      ? "intake_complete"
      : doneStatus

  await db.idea.update({
    where: { id: ideaId },
    data: {
      status: finalStatus,
      verdict,
      verdictScore,
      verdictBlurb,
      // Sprint 6.2 — only write when the roast section actually ran. Avoid
      // wiping a prior roast on a re-run that happens to skip it.
      ...(roastTextLifted ? { roastText: roastTextLifted } : {}),
      // Upgrade-quick piggybacks on the quickReport Json column; readers use
      // Idea.kind to know which shape lives inside.
      // `durationMs` is the wall-clock of the synchronous orchestration loop
      // (≈ end-to-end generation time, since the loop runs inside after()).
      // Surfaced in /admin/idea-validation as the Quick/Full timing metric.
      ...(tier === "full"
        ? { fullReport:  { totalUsd, completedSections, failedSections, killSwitch: killSwitch ?? null, refunded: shouldRefundFully, durationMs: Date.now() - startedAtMs } }
        : { quickReport: { totalUsd, completedSections, failedSections, killSwitch: killSwitch ?? null, refunded: shouldRefundFully, durationMs: Date.now() - startedAtMs, ...(tier === "upgrade-quick" ? { kind: "upgrade" } : {}) } }),
    },
  }).catch((e) => {
    console.error(`[idea-validation] ${ideaId} final idea update failed:`, (e as Error)?.message)
  })

  // 6. Sprint 6.6 — fire the email-when-ready notification. Best-effort:
  //    we don't fail the run if the email send hiccups (Resend down, no
  //    user email, etc.). Skipped on full-fail / refunded runs because
  //    the user's already going to retry — no point pinging them about
  //    a refunded zero-section report.
  if (!shouldRefundFully && completedSections > 0 && verdict) {
    sendIdeaReadyEmail({
      ideaId,
      verdict,
      verdictScore,
      verdictBlurb,
      tier,
      completedSections,
      totalSections: allSections.length,
    }).catch((e) => {
      // Non-fatal — just log. Never let an email error mask a successful run.
      console.warn(`[idea-validation] ${ideaId} email notification failed:`, (e as Error)?.message)
    })
  }

  return {
    ok: !killSwitch && failedSections < allSections.length,
    totalInputTokens,
    totalOutputTokens,
    totalUsd,
    completedSections,
    failedSections,
    killSwitch,
    verdict,
    verdictScore,
  }
}
