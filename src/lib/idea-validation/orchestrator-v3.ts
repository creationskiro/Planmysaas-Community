/**
 * Orchestrator V3 — strictly sequential "beat human consultant" pipeline.
 * ───────────────────────────────────────────────────────────────────────────
 * Started 2026-05-27. Quality-first rewrite of V2.
 *
 * Differences from V2:
 *   • DEPENDENCY-ORDERED — a section starts only once every section it
 *     depends on has an outcome, and sees all content finished by then.
 *     Up to SECTION_CONCURRENCY run at once (2026-10-07: strictly one at a
 *     time took 2–3 hours, long enough that a deploy killed most runs —
 *     see run-recovery.ts).
 *   • PER-SECTION 6-STAGE PIPELINE (see v3/run-section.ts):
 *       Plan → Research → Draft → Critique → Refine (conditional) → Persist
 *   • CRITIC-DRIVEN REFINE — drafts scoring below 0.75 are refined once.
 *   • HARD vs SOFT DEPS — hard fail blocks downstream; soft fail degrades.
 *   • UPSTREAM DIGEST STRATEGY — full content for early sections, compressed
 *     digest for late ones to stay under token budget.
 *   • PIPELINE VERSION TAG — Idea.fullReport.pipelineVersion = "v3" so the
 *     admin dashboard can split V2 vs V3 metrics for the A/B compare.
 *
 * Spec: docs/idea-validation/15-V3-REBUILD-PLAN.md
 */

import { db } from "@/lib/db"
import { ALL_SECTIONS } from "./sections/registry"
import { compressUpstream } from "./sections/upstream-digest"
import { chargeSection, refundSection, CreditError } from "./section-pricing-server"
import { estimateUsdByModel } from "./cost"
import { loadAttachmentsForModel, prepareAttachments } from "@/lib/ai/attachments"
import { understandingSchema, formatUnderstandingForPrompt } from "./understanding"
import { runSectionV3 } from "./v3/run-section"
import { resolveRunReason, snapshotReportVersion, type RunReason } from "./versioning"
import { getSectionCreditCost } from "./section-pricing"
import {
  getLatestExistingAppFactsForIdea,
  formatExistingAppForPrompt,
} from "@/lib/upgrade-mode/existing-app-facts"
import type {
  RunPipelineV3Args,
  RunPipelineV3Result,
  SectionRunResultV3,
} from "./v3/types"
import type { SectionDef } from "./sections/types"
import type { IdeaStatus, ReportTier, AnyVerdict } from "./types"
import { maybeAlertOpsCritical } from "@/lib/observability/ops-alert"
import { reportError } from "@/lib/observability/report"
import { enterSubRun, inRun, outsideRun, scopeRuns } from "@/lib/ai/usage-context"
import { withOwnAnthropicKey } from "@/lib/ai/own-key"
import { charge as ledgerCharge, refund as ledgerRefund, preflight as ledgerPreflight } from "@/lib/credits/ledger"
import { BYO_STEP_ACTION } from "./byo/fee"
import { markRunActive, markRunEnded } from "./run-recovery"
import { settleCurrentRun } from "@/lib/credits/ledger"

// ── Hard vs soft dependency overrides ───────────────────────────────────
/**
 * V3 splits each section's deps into hard (block on fail) and soft (degrade
 * on fail). Default: every existing dependency is hard. Soft entries listed
 * here can run with degraded context if their upstream failed.
 *
 * Conservative defaults — we ship V3 with mostly-hard deps, then soften
 * over time based on what actually breaks in production.
 */
const SOFT_DEPS: Record<string, readonly string[]> = {
  // The verdict can run with degraded context if a few non-essential sections
  // failed — better partial-verdict than no verdict.
  "quick-verdict": ["analogies-postmortems", "research-synthesis", "swot", "porters-five-forces"],
  "upgrade-verdict": [],
  // The roast benefits from full context but can survive missing late sections.
  "roast": ["analogies-postmortems", "swot", "research-synthesis"],
  // Executive summary similar.
  "executive-summary": ["analogies-postmortems", "research-synthesis"],
}

export function getHardDeps(section: Pick<SectionDef, "key" | "dependencies">): string[] {
  const soft = new Set(SOFT_DEPS[section.key] ?? [])
  return section.dependencies.filter((d) => !soft.has(d))
}

/** How many sections run at once. Each is a chain of 6–7 model calls (~5 min);
 *  three at a time brings a 30-section run from ~2.5 h to under an hour. */
export const SECTION_CONCURRENCY = Math.max(1, Math.min(6, Number(process.env.IDEA_VALIDATION_CONCURRENCY) || 3))

/**
 * Sections that can start now, in topological order: no outcome yet, not in
 * flight, and every dependency inside this run has an outcome. Pure — the
 * scheduler and its tests share it.
 */
export function readySections(args: {
  ordered: Pick<SectionDef, "key" | "dependencies">[]
  outcomes: ReadonlyMap<string, string>
  inFlight: ReadonlySet<string>
}): string[] {
  const inRunKeys = new Set(args.ordered.map((s) => s.key))
  return args.ordered
    .filter((s) => !args.outcomes.has(s.key) && !args.inFlight.has(s.key))
    .filter((s) => s.dependencies.every((d) => !inRunKeys.has(d) || args.outcomes.has(d)))
    .map((s) => s.key)
}

/**
 * What to do now, given what has finished and what is running: sections to
 * start (up to `limit` in flight) and sections to mark blocked because a hard
 * dependency failed or was blocked. Repeats until nothing changes, since
 * blocking one section can make its dependents ready to be blocked too.
 * Pure — the orchestrator applies it; the tests run it to the end.
 */
export function planLaunches(args: {
  ordered: Pick<SectionDef, "key" | "dependencies">[]
  outcomes: ReadonlyMap<string, string>
  inFlight: ReadonlySet<string>
  limit: number
}): { launch: string[]; block: { key: string; dep: string }[] } {
  const outcomes = new Map(args.outcomes)
  const inFlight = new Set(args.inFlight)
  const byKey = new Map(args.ordered.map((s) => [s.key, s]))
  const launch: string[] = []
  const block: { key: string; dep: string }[] = []
  let changed = true
  while (changed) {
    changed = false
    for (const key of readySections({ ordered: args.ordered, outcomes, inFlight })) {
      const dep = getHardDeps(byKey.get(key)!).find((d) => outcomes.get(d) === "failed" || outcomes.get(d) === "blocked")
      if (dep) {
        // Blocking takes no slot, so it happens even when the limit is reached.
        outcomes.set(key, "blocked")
        block.push({ key, dep })
        changed = true
        continue
      }
      if (inFlight.size >= args.limit) continue
      inFlight.add(key)
      launch.push(key)
    }
  }
  return { launch, block }
}

// ── Section filtering + topological sort ────────────────────────────────

export function sectionsForKind(kind: "new" | "upgrade"): SectionDef[] {
  const wanted: ReportTier = kind === "upgrade" ? "upgrade-quick" : "full"
  return ALL_SECTIONS.filter((s) => s.tiers.includes(wanted))
}

/**
 * Topological sort — stable wrt registry order. Same algorithm as V2's
 * `topologicalSort` but returns a flat list, not layers, because V3 runs
 * STRICTLY sequentially.
 */
export function topologicalOrder(sections: SectionDef[]): SectionDef[] {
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
      if (!byKey.has(dep)) continue
      inDegree.set(s.key, (inDegree.get(s.key) ?? 0) + 1)
      adjacents.get(dep)!.push(s.key)
    }
  }

  const ready: string[] = []
  for (const s of sections) if ((inDegree.get(s.key) ?? 0) === 0) ready.push(s.key)
  const out: SectionDef[] = []
  while (ready.length > 0) {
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

// ── Section row helpers ─────────────────────────────────────────────────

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
          ideaId: args.ideaId,
          sectionKey: def.key,
          phase: def.phase,
          tier: args.tier,
          status: "pending",
        },
        update: {},
      }).catch((e) => {
        console.error(`[orchestrator-v3] ensure row failed for ${def.key}:`, (e as Error).message)
      }),
    ),
  )
}

async function resetFailedAndBlocked(args: {
  ideaId: string
  sectionKeys: string[]
}): Promise<void> {
  await db.ideaSection.updateMany({
    where: {
      ideaId: args.ideaId,
      sectionKey: { in: args.sectionKeys },
      status: { in: ["failed", "blocked"] },
    },
    data: {
      status: "pending",
      errorMsg: null,
      completedAt: null,
    },
  })
}

// Targeted re-run: force the given already-complete sections back to pending
// so the loop regenerates them, and clear their `stale` flag in the same
// write. We keep the old content in place (it's overwritten when the section
// completes) so the report never flashes empty mid-re-run. Only rows that are
// genuinely complete are touched — a defensive guard so a caller can't blank a
// still-running or failed section.
async function resetSectionsForReRun(args: {
  ideaId: string
  sectionKeys: string[]
}): Promise<number> {
  if (args.sectionKeys.length === 0) return 0
  const res = await db.ideaSection.updateMany({
    where: {
      ideaId: args.ideaId,
      sectionKey: { in: args.sectionKeys },
      status: "complete",
    },
    data: {
      status: "pending",
      stale: false,
      errorMsg: null,
      startedAt: null,
      completedAt: null,
    },
  })
  return res.count
}

async function readSectionContent(ideaId: string, key: string): Promise<unknown | null> {
  const row = await db.ideaSection.findUnique({
    where: { ideaId_sectionKey: { ideaId, sectionKey: key } },
    select: { status: true, content: true },
  })
  if (!row || row.status !== "complete") return null
  return row.content
}

// ── Upstream context builder ────────────────────────────────────────────

/**
 * Decide whether to send full upstream content or a compressed digest. Late
 * sections (index >= DIGEST_THRESHOLD) use the digest to stay under token
 * budget. Early sections use full content for maximum fidelity.
 */
const DIGEST_THRESHOLD = 15

function buildUpstreamContext(args: {
  upstreamFull: Record<string, unknown>
  sectionIndex: number
}): { full: Record<string, unknown>; digest: string } {
  // Always pass full content when there are few upstream sections — the cost
  // is bounded and the extra fidelity helps.
  if (args.sectionIndex < DIGEST_THRESHOLD) {
    return { full: args.upstreamFull, digest: "" }
  }
  // Build a compressed digest using the existing V2 compressUpstream helper.
  const digestParts: string[] = []
  for (const [key, content] of Object.entries(args.upstreamFull)) {
    const compressed = compressUpstream(key, content)
    if (compressed.length > 0) {
      digestParts.push(`## ${key}\n${compressed}`)
    }
  }
  return { full: args.upstreamFull, digest: digestParts.join("\n\n") }
}

// ── Verdict + roast lift to Idea row ────────────────────────────────────

export async function liftVerdictAndRoastToIdea(args: {
  ideaId: string
  kind: "new" | "upgrade"
}): Promise<{ verdict: AnyVerdict | null; verdictScore: number | null; verdictBlurb: string | null; roastText: string | null }> {
  const verdictKey = args.kind === "upgrade" ? "upgrade-verdict" : "quick-verdict"
  const verdictSection = await db.ideaSection.findUnique({
    where: { ideaId_sectionKey: { ideaId: args.ideaId, sectionKey: verdictKey } },
    select: { status: true, content: true },
  }).catch(() => null)

  let verdict: AnyVerdict | null = null
  let verdictScore: number | null = null
  let verdictBlurb: string | null = null
  if (verdictSection?.status === "complete" && verdictSection.content) {
    const v = verdictSection.content as Record<string, unknown>
    if (typeof v.verdict === "string") verdict = v.verdict as AnyVerdict
    if (typeof v.score === "number") verdictScore = v.score
    if (typeof v.blurb === "string") verdictBlurb = v.blurb
  }

  let roastText: string | null = null
  if (args.kind === "new") {
    const roastSection = await db.ideaSection.findUnique({
      where: { ideaId_sectionKey: { ideaId: args.ideaId, sectionKey: "roast" } },
      select: { status: true, content: true },
    }).catch(() => null)
    if (roastSection?.status === "complete" && roastSection.content) {
      const r = roastSection.content as Record<string, unknown>
      if (typeof r.text === "string") roastText = r.text
    }
  }
  return { verdict, verdictScore, verdictBlurb, roastText }
}

// ── Main entry ──────────────────────────────────────────────────────────

export async function runIdeaPipelineV3(
  args: RunPipelineV3Args,
): Promise<RunPipelineV3Result> {
  // Everything below — six stages per section, dozens of provider calls —
  // inherits this attribution without a single stage signature knowing about
  // it. See lib/ai/usage-context.ts on why it is ambient rather than threaded.
  // One metered run per validation: the route that charged for it opened
  // the run (and its charge carries the id); a resume or retry starts one.
  return inRun(
    {
      action:      "idea-validation",
      workspaceId: args.workspaceId,
      userId:      args.userId,
      ideaId:      args.ideaId,
      purposePrefix: "idea-validation",
    },
    async () => {
      // This server is running it: the watchdog and the run route must not
      // treat it as dead, however long one section takes.
      markRunActive(args.ideaId)
      try {
        // On the founder's own key, every call inside goes on theirs.
        return args.ownAnthropicKey
          ? await withOwnAnthropicKey(args.ownAnthropicKey, () => runIdeaPipelineV3Inner(args))
          : await runIdeaPipelineV3Inner(args)
      } finally {
        markRunEnded(args.ideaId)
      }
    },
  )
}

async function runIdeaPipelineV3Inner(
  args: RunPipelineV3Args,
): Promise<RunPipelineV3Result> {
  const { ideaId, workspaceId, userId, kind } = args
  const ownKey = !!args.ownAnthropicKey
  const t0 = Date.now()

  // 1a. Files the founder attached when they wrote the idea.
  //
  // Resolved once, here, and carried into every section. Doing it per section
  // would re-query and re-fetch the same documents thirty times for one
  // answer. Images and PDFs ride along as native content blocks; text-like
  // files are inlined into the prompt, because Anthropic has no URL block for
  // those and an uploaded spec the model cannot open is an upload that did
  // nothing — which is what this used to be.
  const attachmentIds = Array.isArray((args.intake as Record<string, unknown> | undefined)?.attachmentIds)
    ? ((args.intake as Record<string, unknown>).attachmentIds as string[])
    : []
  const resolvedFiles = await loadAttachmentsForModel({ fileIds: attachmentIds, workspaceId })
  const { blocks: rawBlocks, promptText: attachmentText } =
    await prepareAttachments(resolvedFiles)

  // Images and PDFs are read ONCE, by the understanding step, and never sent
  // here. Sending them to each section multiplied a single document by thirty:
  // the 293 KB PDF on the first project to use this weighed 343k input tokens
  // and $1.03 a call, so one validation run would have been roughly $31 — and
  // the upload cap allows 5 MB, which is about $18 a call, or $540 for a run.
  //
  // What the sections need from a file is what it MEANT, and that is already
  // in the confirmed understanding below (including its per-file `fromFiles`
  // notes). Text-like attachments still ride along as prompt text: they are
  // small, already capped at 20k characters each, and cost cents.
  const attachmentBlocks: typeof rawBlocks = []
  if (resolvedFiles.length > 0) {
    console.log(
      `[orchestrator-v3] ${ideaId} — ${resolvedFiles.length} founder file(s); ` +
      `${rawBlocks.length} binary held back from the per-section prompts (read once at the understanding step)`,
    )
  }

  // The text-like contents and the "treat these as the founder's own material"
  // preamble go into the raw idea, which every section prompt already carries.
  const rawIdeaWithFiles = attachmentText
    ? `${args.rawIdea}\n\n${attachmentText}`
    : args.rawIdea

  // 1b. The reading the founder confirmed, if they did.
  //
  // Every section below descends from one interpretation of the idea. When the
  // founder has read that interpretation back and said it is right, it leads
  // the prompt and wins over the raw text wherever the two disagree — it has
  // been checked by the one person who knows the answer. An UNCONFIRMED
  // reading is deliberately ignored: it is the model agreeing with itself, and
  // promoting that to authoritative is how a misreading gets laundered into
  // thirty confident sections.
  const ideaRow = await db.idea.findUnique({
    where:  { id: ideaId },
    select: { understanding: true, understandingConfirmedAt: true },
  }).catch(() => null)

  let confirmedBlock = ""
  if (ideaRow?.understandingConfirmedAt && ideaRow.understanding) {
    const parsedUnderstanding = understandingSchema.safeParse(ideaRow.understanding)
    if (parsedUnderstanding.success) {
      confirmedBlock = formatUnderstandingForPrompt(parsedUnderstanding.data)
      console.log(`[orchestrator-v3] ${ideaId} — using the founder-confirmed reading of the idea`)
    }
  }

  const groundedRawIdea = confirmedBlock
    ? `${confirmedBlock}\n\nTHE FOUNDER'S ORIGINAL WORDING (for tone and detail):\n${rawIdeaWithFiles}`
    : rawIdeaWithFiles

  // 1. Resolve the section set + topological order.
  const sections = sectionsForKind(kind)
  const ordered = topologicalOrder(sections)
  const tier: ReportTier = kind === "upgrade" ? "upgrade-quick" : "full"

  // 1b. Upgrade-kind scan facts hydration (2026-05-30).
  // The upgrade-scanner writes UpgradeScanRun rows tied to the idea
  // during intake. Fetch the latest one + format as a prompt evidence
  // block so upgrade-snapshot / upgrade-tech-debt / upgrade-opportunity
  // can ground their analysis in real facts (framework, prisma models,
  // commit cadence, dependency counts) instead of guessing from the
  // founder narrative + URL metadata alone.
  //
  // Non-fatal: if no scan exists, scanFactsPrompt stays null and the
  // sections fall back to their previous narrative-only behaviour.
  let scanFactsPrompt: string | null = null
  if (kind === "upgrade") {
    try {
      const facts = await getLatestExistingAppFactsForIdea(ideaId)
      if (facts) {
        scanFactsPrompt = formatExistingAppForPrompt(facts)
        console.log(
          `[orchestrator-v3] ${ideaId} hydrated upgrade scan facts ` +
          `(scanned ${facts.scannedAt.toISOString()}, status=${facts.status})`,
        )
      } else {
        console.log(`[orchestrator-v3] ${ideaId} no upgrade scan facts available — running on narrative only`)
      }
    } catch (e) {
      console.warn(
        `[orchestrator-v3] ${ideaId} scan fact hydration failed (non-fatal):`,
        (e as Error)?.message,
      )
    }
  }
  // Mutate upgradeIntake to carry the formatted prompt block so sections
  // get it through the standard ctx.upgradeIntake path. Type was extended
  // on the same date — see types.ts § UpgradeIntakeAnswers.
  const hydratedUpgradeIntake = args.upgradeIntake
    ? { ...args.upgradeIntake, scanFactsPrompt }
    : undefined

  console.log(
    `[orchestrator-v3] ${ideaId} starting kind=${kind} ${ordered.length} sections, up to ${SECTION_CONCURRENCY} at once`,
  )

  await ensureSectionRows({ ideaId, sections: ordered, tier })
  if (args.retryFailedAndBlocked) {
    await resetFailedAndBlocked({ ideaId, sectionKeys: ordered.map((s) => s.key) })
  }
  // Targeted re-run of already-complete sections whose inputs changed. Restrict
  // to keys that are actually part of this idea's section set (defensive).
  const isTargetedReRun = !!(args.reRunSectionKeys && args.reRunSectionKeys.length > 0)
  if (isTargetedReRun) {
    const validKeys = new Set(ordered.map((s) => s.key))
    const toReRun = args.reRunSectionKeys!.filter((k) => validKeys.has(k))
    const resetCount = await resetSectionsForReRun({ ideaId, sectionKeys: toReRun })
    console.log(`[orchestrator-v3] ${ideaId} re-run reset ${resetCount}/${toReRun.length} section(s): ${toReRun.join(", ")}`)
  } else if (args.fullReValidate) {
    // Full re-validate in place — reset ALL complete sections so the whole
    // report regenerates within this same Idea. Not a targeted re-run, so
    // runReason resolves to "revalidate" and a new "Re-validated" report
    // version is snapshotted at the end.
    const allKeys = ordered.map((s) => s.key)
    const resetCount = await resetSectionsForReRun({ ideaId, sectionKeys: allKeys })
    console.log(`[orchestrator-v3] ${ideaId} full re-validate reset ${resetCount}/${allKeys.length} section(s)`)
  }

  // Tag every section snapshot written this pass, and the closing report
  // snapshot, with a consistent reason. "initial" for the first full run,
  // "revalidate" for a later full re-run, "rerun" for a targeted pass.
  const runReason: RunReason = await resolveRunReason({ ideaId, isTargetedReRun })

  // 2. Flip Idea.status to a "running" state matching the kind.
  const runningStatus: IdeaStatus = kind === "upgrade" ? "upgrade_running" : "full_running"
  await db.idea.update({
    where: { id: ideaId },
    data: { status: runningStatus },
  }).catch(() => null)

  // 3. Run the sections: up to SECTION_CONCURRENCY at once, each as soon as
  //    its dependencies have an outcome.
  const upstreamFull: Record<string, unknown> = {}
  const perSection: SectionRunResultV3[] = []
  const outcomeByKey = new Map<string, "complete" | "failed" | "blocked">()
  let netCharged = 0
  let ranOutOfCredits = false
  let pausedByUser = false
  /** Sections the balance could not pay for this pass. Each is tried once;
   *  the run carries on with every other section the credits still cover
   *  (a 35-credit section can run when an 80-credit one cannot), and pauses
   *  only when nothing left is affordable. */
  const unaffordable = new Set<string>()
  const byKey = new Map(ordered.map((s) => [s.key, s]))
  const indexByKey = new Map(ordered.map((s, i) => [s.key, i]))

  // Work an earlier pass already finished (resume): complete sections feed the
  // ones after them; failed ones stay failed unless retry reset them above.
  // Blocked ones are re-evaluated against their dependencies.
  const priorRows = await db.ideaSection.findMany({
    where:  { ideaId, sectionKey: { in: ordered.map((s) => s.key) } },
    select: { sectionKey: true, status: true, content: true },
  }).catch(() => [])
  for (const row of priorRows) {
    if (row.status === "complete") {
      outcomeByKey.set(row.sectionKey, "complete")
      if (row.content) upstreamFull[row.sectionKey] = row.content
    } else if (row.status === "failed") {
      outcomeByKey.set(row.sectionKey, "failed")
    }
  }

  /** One section: charge, the 6-stage pipeline (retried once), refund on
   *  failure. In its own async scope with its own metered sub-run, so sections
   *  running side by side never share a charge, a model call or a refund. */
  const runOne = (def: SectionDef) => scopeRuns(async () => {
    const leaveSectionRun = enterSubRun({ action: "idea-validation.section" })
    let charged = 0
    try {
      try {
        if (ownKey) {
          // Own key: the flat step fee, final — charged outside the section's
          // run so it isn't a hold trued up to a meter that stays at zero.
          charged = await outsideRun(async () => {
            await ledgerPreflight(workspaceId, BYO_STEP_ACTION)
            const r = await ledgerCharge({
              workspaceId, userId, action: BYO_STEP_ACTION,
              note: `Idea ${ideaId} · section ${def.key} · own Anthropic key`,
            })
            return r.cost
          })
        } else {
          const r = await chargeSection({
            workspaceId, userId, sectionKey: def.key, ideaId, pipelineTier: "pro",
          })
          charged = r.charged
        }
      } catch (e) {
        if (e instanceof CreditError && e.code === "insufficient_credits") {
          console.warn(
            `[orchestrator-v3] ${ideaId} ${def.key} — not enough credits (needs ${e.required}, balance ${e.balance}) — skipped; carrying on with what the balance covers`,
          )
          unaffordable.add(def.key)
          ranOutOfCredits = true
          return
        }
        throw e
      }

      // Full upstream content for early sections, a digest for late ones.
      const { full, digest } = buildUpstreamContext({
        upstreamFull: { ...upstreamFull },
        sectionIndex: indexByKey.get(def.key) ?? 0,
      })
      const userFeedback = args.reRunFeedback?.[def.key]
      const runArgs = {
        section: def,
        ideaId,
        rawIdea: groundedRawIdea,
        intake: args.intake,
        upgradeIntake: hydratedUpgradeIntake,
        tier,
        upstreamFull: full,
        upstreamDigest: digest,
        userFeedback,
        runReason,
        attachments: attachmentBlocks,
        meta: { workspaceId, userId, ideaId },
      }
      let result = await runSectionV3(runArgs)

      // Auto-retry once on failure. Most V3 failures are transient (stage
      // timeout, brief API overload, partial JSON).
      if (result.outcome === "failed") {
        console.warn(`[orchestrator-v3] ${ideaId}/${def.key} failed on attempt 1 — auto-retrying in 6s (${result.errorMsg?.slice(0, 120)})`)
        await db.ideaSection.updateMany({
          where: { ideaId, sectionKey: def.key },
          data:  { status: "pending", errorMsg: null, startedAt: null },
        }).catch(() => null)
        await new Promise((r) => setTimeout(r, 6_000))
        result = await runSectionV3(runArgs)
      }

      perSection.push(result)
      outcomeByKey.set(def.key, result.outcome)

      if (result.outcome === "complete" && result.finalContent !== undefined) {
        upstreamFull[def.key] = result.finalContent
        netCharged += charged
      } else if (result.outcome === "failed") {
        // Platform-wide infra incident (provider out of credits / bad key /
        // overload) → email the admin once per incident. Fire-and-forget.
        // Not on the founder's own key: its refusals are theirs to fix.
        if (!ownKey) void maybeAlertOpsCritical("idea-validation (v3)", result.errorMsg)
        // /admin/errors + admin notify; deduped by fingerprint.
        void reportError({
          level:       "error",
          kind:        "job",
          message:     result.errorMsg ?? `Validation section "${def.key}" failed`,
          route:       "idea-validation/v3",
          userId,
          workspaceId,
          meta:        { ideaId, sectionKey: def.key, ideaKind: kind, pipeline: "v3" },
        })
        netCharged += charged - await refundSafely(def.key, "failed", charged)
      }
      // Bill what the section cost (a no-op unless it was billed, or voided).
      await settleCurrentRun()
    } catch (e) {
      // Anything unexpected fails this section only — the others carry on.
      const msg = (e as Error)?.message ?? String(e)
      console.error(`[orchestrator-v3] ${ideaId}/${def.key} crashed:`, msg)
      await db.ideaSection.updateMany({
        where: { ideaId, sectionKey: def.key },
        data:  { status: "failed", errorMsg: `Section crashed: ${msg}`.slice(0, 1000), completedAt: new Date() },
      }).catch(() => null)
      outcomeByKey.set(def.key, "failed")
      void reportError({ level: "error", kind: "job", error: e, route: "idea-validation/v3", userId, workspaceId, meta: { ideaId, sectionKey: def.key, pipeline: "v3" } })
      if (charged > 0) netCharged += charged - await refundSafely(def.key, "failed", charged)
    } finally {
      leaveSectionRun()
    }
  })

  async function refundSafely(sectionKey: string, reason: "failed", charged = 0): Promise<number> {
    try {
      if (ownKey) {
        // What was actually taken: a metered flat charge stops at the balance.
        const amount = charged
        if (amount <= 0) return 0
        // Outside the run, like the charge: inside it a metered refund voids
        // the run, which was charged nothing.
        await outsideRun(() => ledgerRefund({
          workspaceId, userId, amount,
          reason: `refund:${BYO_STEP_ACTION}:${reason}`,
          note: `Idea ${ideaId} · section ${sectionKey} ${reason} — refunded ${amount} credits`,
        }))
        return amount
      }
      return await refundSection({ workspaceId, userId, sectionKey, ideaId, reason, pipelineTier: "pro" })
    } catch (refundErr) {
      console.error(`[orchestrator-v3] ${ideaId} refund failed for ${sectionKey}:`, (refundErr as Error)?.message)
      return 0
    }
  }

  const inFlight = new Map<string, Promise<void>>()
  for (;;) {
    // USER-PAUSE GATE: /pause (or anything else) moved the idea out of the
    // running state → start nothing new; sections in flight finish (they are
    // paid for), the rest stay pending for a later resume.
    if (!pausedByUser) {
      const ideaCheck = await db.idea.findUnique({ where: { id: ideaId }, select: { status: true } }).catch(() => null)
      if (ideaCheck && ideaCheck.status !== runningStatus) {
        pausedByUser = true
        console.log(`[orchestrator-v3] ${ideaId} — pause detected (status=${ideaCheck.status}), finishing ${inFlight.size} in flight, starting nothing new`)
      }
    }

    if (!pausedByUser) {
      // Credits are checked one section at a time, never as a total up front:
      // a section the balance cannot cover is skipped, the rest still run.
      const plan = planLaunches({ ordered, outcomes: outcomeByKey, inFlight: new Set([...inFlight.keys(), ...unaffordable]), limit: SECTION_CONCURRENCY })
      for (const { key, dep } of plan.block) {
        await db.ideaSection.update({
          where: { ideaId_sectionKey: { ideaId, sectionKey: key } },
          data: {
            status: "blocked",
            errorMsg: `Blocked by failed/blocked dependency: ${dep}. Regenerate that section first.`,
          },
        }).catch(() => null)
        outcomeByKey.set(key, "blocked")
        perSection.push({
          sectionKey: key,
          outcome: "blocked",
          finalQualityScore: null,
          refined: false,
          stageMetrics: [],
          warnings: [`Blocked by ${dep}.`],
          errorMsg: `Blocked by ${dep}`,
        })
      }
      for (const key of plan.launch) {
        inFlight.set(key, runOne(byKey.get(key)!).finally(() => { inFlight.delete(key) }))
      }
    }

    if (inFlight.size === 0) break
    await Promise.race(inFlight.values())
  }

  // 4. Determine final status.
  const completed = [...outcomeByKey.values()].filter((o) => o === "complete").length
  const failed = [...outcomeByKey.values()].filter((o) => o === "failed").length
  const blocked = [...outcomeByKey.values()].filter((o) => o === "blocked").length

  // 2026-06-17 — credit-exhaustion → intake_complete (audit fix).
  // The prior gate `ranOutOfCredits && noneStarted` only protected the
  // 0-sections-ran case. The much more common case (free user has 100 cr,
  // first 2-3 sections charge fine then 4th can't, loop break) hit the
  // "else → full_done" branch — same status as a real complete run. So:
  //  · Downstream UI says "Done" with 2/30 sections actually filled.
  //  · Promote gate (which requires every expected section status=complete)
  //    rejects every attempt forever — the only path forward was a clear
  //    "incomplete validation, top up to resume" signal, which we never
  //    surfaced.
  // Fix: ANY credit exhaustion (regardless of how many sections ran)
  // reverts to intake_complete. The orchestrator's own resume logic
  // (line 318 — skip sections with currentStatus="complete") then makes
  // the next run idempotent — only the un-charged sections re-attempt
  // after the top-up. The `ranOutOfCredits` flag + minCreditsToResume in
  // the return payload tell the UI exactly how to message the founder.
  let finalStatus: IdeaStatus
  if (args.keepPromoted) {
    // In-place re-run of a promoted idea — stay promoted regardless of outcome
    // so the promotion link + project snapshot are preserved. Any sections that
    // couldn't finish (e.g. credits ran out) simply remain pending for a later
    // resume; the idea doesn't fall back to a pre-promotion status.
    finalStatus = "promoted"
  } else if (ranOutOfCredits || pausedByUser) {
    // Paused (credits or the founder): resumable, never "done" with sections
    // left. Ending a paused run on full_done used to hide the pause.
    finalStatus = "intake_complete"
  } else if (kind === "upgrade") {
    finalStatus = "upgrade_done"
  } else {
    finalStatus = "full_done"
  }

  // 5. Lift verdict + roast onto Idea row.
  const { verdict, verdictScore, verdictBlurb, roastText } =
    await liftVerdictAndRoastToIdea({ ideaId, kind })

  // 6. Final-update with run metrics — admin visibility + pipelineVersion tag.
  const durationMs = Date.now() - t0
  // Priced per section, because a run mixes Opus verdict sections with Sonnet
  // body sections and one blended rate is wrong for both. The aggregate this
  // replaced applied Sonnet's rate to everything, which reported Opus runs at
  // a fifth of their real cost.
  const sectionCosts = await db.ideaSection.findMany({
    where: { ideaId },
    select: { inputTokens: true, outputTokens: true, modelUsed: true },
  }).catch(() => [])
  const totalUsd = estimateUsdByModel(sectionCosts)

  // Average quality score across completed sections (for admin dashboard).
  const qualityScores = perSection
    .filter((r) => r.outcome === "complete" && r.finalQualityScore !== null)
    .map((r) => r.finalQualityScore!)
  const avgQuality = qualityScores.length > 0
    ? qualityScores.reduce((a, b) => a + b, 0) / qualityScores.length
    : null
  const refinedCount = perSection.filter((r) => r.refined).length

  // Surface credit-exhaustion state to the UI. Without these fields the
  // client has no way to know the pipeline paused mid-run vs ran to
  // completion — so the user sees a "Done" UI with missing sections and is
  // confused about whether to keep waiting or top up. 2026-05-28 fix.
  const totalExpected = ordered.length
  const sectionsRemaining = totalExpected - completed - failed - blocked

  const reportBlob = {
    totalUsd,
    completedSections: completed,
    failedSections: failed,
    blockedSections: blocked,
    sectionsRemaining,
    totalSections: totalExpected,
    durationMs,
    killSwitch: null,
    refunded: false,
    pipelineVersion: "v3" as const,
    // Whose key paid the provider: "user" when the founder ran it on theirs.
    keySource: ownKey ? "user" as const : "platform" as const,
    avgQualityScore: avgQuality,
    refinedSections: refinedCount,
    // True when chargeSection threw insufficient_credits mid-run. Drives
    // the UI's CreditExhaustionBanner + the auto-resume-on-Continue path.
    ranOutOfCredits,
    // Kept so the report still reads as paused by the founder.
    ...(pausedByUser && !ranOutOfCredits ? { userPausedAt: new Date().toISOString() } : {}),
    // Credits needed to write the next section — the cheapest one still
    // pending — so the UI can say "need at least N credits to continue".
    // Null when nothing is pending.
    minCreditsToResume: ranOutOfCredits
      ? (() => {
        const costs = ordered
          .filter((def) => !outcomeByKey.has(def.key))
          .map((def) => getSectionCreditCost(def.key, "pro"))
        return costs.length ? Math.min(...costs) : null
      })()
      : null,
  }

  await db.idea.update({
    where: { id: ideaId },
    data: {
      status: finalStatus,
      verdict,
      verdictScore,
      verdictBlurb,
      ...(roastText ? { roastText } : {}),
      ...(kind === "upgrade"
        ? { quickReport: { ...reportBlob, kind: "upgrade" } as never }
        : { fullReport: reportBlob as never }),
    },
  }).catch((e) => {
    console.error(`[orchestrator-v3] ${ideaId} final idea update failed:`, (e as Error)?.message)
  })

  // 7. Snapshot this pass as a new report version (project-style versioning).
  // Captures each complete section's current snapshot into a manifest and
  // makes it the idea's current version. Best-effort — never fails the run.
  const snapshot = await snapshotReportVersion({ ideaId, runReason })
  if (snapshot) {
    console.log(`[orchestrator-v3] ${ideaId} report version ${snapshot.versionTag} snapshotted (reason=${runReason})`)
  }

  // 8. Fire the email-when-ready notification on completed run (best-effort)
  if (!ranOutOfCredits && completed > 0 && verdict && (finalStatus === "full_done" || finalStatus === "upgrade_done" || finalStatus === "promoted")) {
    const { sendIdeaReadyEmail } = await import("./email-notification")
    sendIdeaReadyEmail({
      ideaId,
      verdict,
      verdictScore,
      verdictBlurb,
      tier: kind === "upgrade" ? "upgrade" : "full",
      completedSections: completed,
      totalSections: ordered.length,
    }).catch((e) => {
      console.warn(`[orchestrator-v3] ${ideaId} email notification failed:`, (e as Error)?.message)
    })
  }

  console.log(
    `[orchestrator-v3] ${ideaId} done — kind=${kind} status=${finalStatus} ` +
    `completed=${completed} failed=${failed} blocked=${blocked} ` +
    `avgQuality=${avgQuality?.toFixed(2) ?? "n/a"} refined=${refinedCount} ` +
    `durationMs=${durationMs} totalUsd=${totalUsd.toFixed(4)}`,
  )

  return {
    finalStatus,
    totalSectionsAttempted: ordered.length,
    completedSections: completed,
    failedSections: failed,
    blockedSections: blocked,
    netCreditsCharged: netCharged,
    totalCostUsd: totalUsd,
    totalDurationMs: durationMs,
    ranOutOfCredits,
    perSection,
  }
}
