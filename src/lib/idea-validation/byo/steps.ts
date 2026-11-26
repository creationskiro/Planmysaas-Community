/**
 * Own-AI validation — the founder's Claude / ChatGPT / Gemini writes the report
 * ───────────────────────────────────────────────────────────────────────────
 * The same sections, order, prompts and checks as the app's own pipeline
 * (orchestrator-v3), with one difference: no model of ours is called. The
 * founder's AI client (over MCP, /api/v1/mcp/byo) asks for the next step, writes
 * the section, and hands it back; this module checks it, saves it exactly where
 * a normal run would, and charges a small flat fee per saved section
 * ("idea-validation.byo-step").
 *
 * What goes out with a step: the section's own instructions and the founder's
 * data (idea, intake, upstream sections, prefetched evidence). What stays here:
 * the order sections run in, which upstream each one sees, the schema and
 * emptiness checks every answer must pass, verdict lifting and report assembly.
 *
 * Deliberately NOT done here, so the app's AI and credits are never touched:
 *   · No critic / refine / polish model call — those are our AI.
 *   · No AI JSON repair — a malformed answer goes back to the founder's AI with
 *     the parse error, at no charge.
 *   · The idea's status is never set to a *_running state, so the stuck-run
 *     watchdog (cron/reap-stuck-ideas) can never take an own-AI report over
 *     and finish it on our models at full price.
 */

import { db } from "@/lib/db"
import { charge, preflight, refund, getBalance, CreditError } from "@/lib/credits/ledger"
import { sectionsForKind, topologicalOrder, liftVerdictAndRoastToIdea } from "../orchestrator-v3"
import { emptyFieldRatio, MAX_EMPTY_RATIO } from "../v3/ship-gate"
import { VOICE_RULES_BLOCK } from "../v3/style-guide"
import { targetMarketBlock } from "../market"
import { shouldDisableWebSearch } from "../section-config"
import { parseAiJson } from "../sections/parse-json"
import { extractSources, persistSources, checkSourceLivenessAsync } from "../citations"
import { recordSectionVersion, resolveRunReason, snapshotReportVersion } from "../versioning"
import type { SectionDef, SectionGenerationContext } from "../sections/types"
import type { IntakeAnswers, ReportTier, UpgradeIntakeAnswers } from "../types"

import { BYO_STEP_ACTION, byoStepFee } from "./fee"
export { BYO_STEP_ACTION, byoStepFee }

/** Our own pipeline is writing this idea — an own-AI step would race it. */
const RUNNING = new Set(["quick_running", "full_running", "upgrade_running"])

export class ByoError extends Error {
  constructor(public code: "not_found" | "not_ready" | "busy" | "unknown_section" | "not_next" | "credits", message: string) {
    super(message)
  }
}

// ── Reading an idea ─────────────────────────────────────────────────────────

interface IdeaRow {
  id: string
  workspaceId: string
  kind: string
  status: string
  rawInput: string
  intakeAnswers: unknown
  title: string | null
}

async function loadIdea(ideaId: string, workspaceId: string): Promise<IdeaRow> {
  const idea = await db.idea.findFirst({
    where: { id: ideaId, workspaceId },
    select: { id: true, workspaceId: true, kind: true, status: true, rawInput: true, intakeAnswers: true, title: true },
  })
  if (!idea) throw new ByoError("not_found", "No idea with that id in this workspace.")
  if (idea.status === "draft") {
    throw new ByoError("not_ready", "This idea's intake isn't finished. Answer the intake questions in Plan My SaaS first.")
  }
  return idea
}

const kindOf = (idea: IdeaRow): "new" | "upgrade" => (idea.kind === "upgrade" ? "upgrade" : "new")
const tierOf = (kind: "new" | "upgrade"): ReportTier => (kind === "upgrade" ? "upgrade-quick" : "full")

/** Sections of this idea's report, in the order the app's pipeline runs them. */
function plannedSections(kind: "new" | "upgrade"): SectionDef[] {
  return topologicalOrder(sectionsForKind(kind))
}

async function sectionRows(ideaId: string) {
  const rows = await db.ideaSection.findMany({
    where: { ideaId },
    select: { sectionKey: true, status: true, content: true },
  })
  return new Map(rows.map((r) => [r.sectionKey, r]))
}

async function ensureRows(ideaId: string, sections: SectionDef[], tier: ReportTier) {
  await Promise.all(sections.map((def) =>
    db.ideaSection.upsert({
      where: { ideaId_sectionKey: { ideaId, sectionKey: def.key } },
      create: { ideaId, sectionKey: def.key, phase: def.phase, tier, status: "pending" },
      update: {},
    })))
}

/** A section can be written once every dependency inside the report is complete. */
function isReady(def: SectionDef, planned: Set<string>, done: (key: string) => boolean): boolean {
  return def.dependencies.every((d) => !planned.has(d) || done(d))
}

// ── Progress ────────────────────────────────────────────────────────────────

export interface ByoProgress {
  ideaId: string
  title: string
  kind: "new" | "upgrade"
  status: string
  completed: number
  total: number
  sections: { key: string; label: string; status: string }[]
}

export async function getByoProgress(ideaId: string, workspaceId: string): Promise<ByoProgress> {
  const idea = await loadIdea(ideaId, workspaceId)
  const kind = kindOf(idea)
  const planned = plannedSections(kind)
  const rows = await sectionRows(idea.id)
  const sections = planned.map((d) => ({ key: d.key, label: d.label, status: rows.get(d.key)?.status ?? "pending" }))
  return {
    ideaId: idea.id,
    title: idea.title ?? idea.rawInput.slice(0, 80),
    kind,
    status: idea.status,
    completed: sections.filter((s) => s.status === "complete").length,
    total: sections.length,
    sections,
  }
}

export async function listByoIdeas(workspaceId: string, limit = 20) {
  const ideas = await db.idea.findMany({
    where: { workspaceId, archivedAt: null, status: { not: "draft" } },
    orderBy: { updatedAt: "desc" },
    take: Math.min(Math.max(limit, 1), 50),
    select: { id: true, title: true, rawInput: true, kind: true, status: true, updatedAt: true },
  })
  return ideas.map((i) => ({
    ideaId: i.id,
    title: i.title ?? i.rawInput.slice(0, 80),
    kind: i.kind,
    status: i.status,
    updatedAt: i.updatedAt.toISOString(),
  }))
}

// ── Handing out a step ──────────────────────────────────────────────────────

export interface ByoStep {
  ideaId: string
  sectionKey: string
  label: string
  /** 1-based position of this section in the report, and the report's size. */
  position: number
  total: number
  completed: number
  /** The section's rules — what to write and how. */
  instructions: string
  /** The founder's data for this section and the exact JSON shape to return. */
  task: string
  /** Whether the section is written from live evidence (the client's web search). */
  useWebSearch: boolean
  /** Credits charged when the answer is saved. Nothing is charged before. */
  fee: number
}

export type ByoNext =
  | { done: false; step: ByoStep }
  | { done: true; progress: ByoProgress }

/** Wraps the section's instructions for a model that is not ours. */
function clientRules(def: SectionDef, useWebSearch: boolean): string {
  return [
    `You are writing one section ("${def.label}") of a Plan My SaaS idea-validation report for the founder.`,
    useWebSearch
      ? "Use your web search for current facts if you have it, and cite the real URLs you used. Never invent a source, a number or a company."
      : "Work from the founder's data and the earlier sections below. Never invent a source, a number or a company.",
    "When you are done, call the submit_section tool with the JSON object as `output` (no prose, no code fences).",
    'Also include in that JSON a "tldr" (one sentence, 40-200 characters) and a "thisWeek" array of exactly 3 objects { "text": "...", "why": "..." }.',
    "If submit_section reports problems, fix exactly those and submit again — a rejected answer is not charged.",
  ].join("\n")
}

export async function nextByoStep(args: { ideaId: string; workspaceId: string; sectionKey?: string }): Promise<ByoNext> {
  const idea = await loadIdea(args.ideaId, args.workspaceId)
  if (RUNNING.has(idea.status)) {
    throw new ByoError("busy", "Plan My SaaS is already running this idea on its own AI. Wait for it to finish, or pause it in the app.")
  }
  const kind = kindOf(idea)
  const tier = tierOf(kind)
  const planned = plannedSections(kind)
  const plannedKeys = new Set(planned.map((d) => d.key))
  await ensureRows(idea.id, planned, tier)
  const rows = await sectionRows(idea.id)
  const isDone = (key: string) => rows.get(key)?.status === "complete"

  let def: SectionDef | undefined
  if (args.sectionKey) {
    def = planned.find((d) => d.key === args.sectionKey)
    if (!def) throw new ByoError("unknown_section", `"${args.sectionKey}" is not a section of this report.`)
    if (!isReady(def, plannedKeys, isDone)) {
      const missing = def.dependencies.filter((d) => plannedKeys.has(d) && !isDone(d))
      throw new ByoError("not_next", `"${def.key}" needs these sections first: ${missing.join(", ")}.`)
    }
  } else {
    // The first unfinished section in pipeline order always has its
    // dependencies done — they come before it.
    def = planned.find((d) => !isDone(d.key))
  }

  if (!def) {
    await finalizeIfComplete(idea)
    return { done: true, progress: await getByoProgress(idea.id, args.workspaceId) }
  }

  // Say so now, not after the founder's AI has written the section.
  await preflight(args.workspaceId, BYO_STEP_ACTION).catch((e) => {
    if (e instanceof CreditError) throw new ByoError("credits", e.message)
    throw e
  })

  const ctx = await buildContext(idea, def, tier, rows)
  const prompt = def.buildPrompt(ctx)
  const useWebSearch = !!prompt.webSearch && !shouldDisableWebSearch(def.key)
  const completed = planned.filter((d) => isDone(d.key)).length

  return {
    done: false,
    step: {
      ideaId: idea.id,
      sectionKey: def.key,
      label: def.label,
      position: planned.findIndex((d) => d.key === def!.key) + 1,
      total: planned.length,
      completed,
      instructions: [
        clientRules(def, useWebSearch),
        "",
        prompt.systemPrompt,
        "",
        VOICE_RULES_BLOCK,
        "",
        targetMarketBlock(ctx.intake),
      ].join("\n"),
      task: prompt.userPrompt,
      useWebSearch,
      fee: byoStepFee(),
    },
  }
}

async function buildContext(
  idea: IdeaRow,
  def: SectionDef,
  tier: ReportTier,
  rows: Awaited<ReturnType<typeof sectionRows>>,
): Promise<SectionGenerationContext> {
  const upstream: Record<string, unknown> = {}
  for (const [key, row] of rows) if (row.status === "complete" && row.content) upstream[key] = row.content
  const intake = (idea.intakeAnswers ?? {}) as IntakeAnswers
  const base = {
    ideaId: idea.id,
    rawInput: idea.rawInput,
    intake: kindOf(idea) === "upgrade" ? ({} as IntakeAnswers) : intake,
    upgradeIntake: kindOf(idea) === "upgrade" ? (idea.intakeAnswers as unknown as UpgradeIntakeAnswers) : undefined,
    upstream,
    tier,
  }
  let prefetched: Record<string, unknown> = {}
  if (def.prefetch) {
    // Deterministic lookups (HN, Reddit, trademarks…) — no model of ours.
    prefetched = await def.prefetch(base).catch((e) => {
      console.warn(`[byo] ${def.key} prefetch failed (non-fatal):`, (e as Error)?.message)
      return {}
    })
  }
  return { ...base, prefetched }
}

// ── Taking an answer back ───────────────────────────────────────────────────

export type ByoSubmitResult =
  | { ok: false; sectionKey: string; problems: string[]; charged: 0 }
  | { ok: true; sectionKey: string; charged: number; balance: number; completed: number; total: number; reportDone: boolean; warnings: string[] }

/** Pull the client's TL;DR + this-week actions off the answer (the app's
 *  polish stage writes these for its own runs; here the founder's AI does). */
function takeaways(raw: string): { tldr: string; thisWeek: { text: string; why?: string }[] } | null {
  let json: unknown
  try { json = parseAiJson(raw) } catch { return null }
  if (!json || typeof json !== "object" || Array.isArray(json)) return null
  const o = json as Record<string, unknown>
  const tldr = typeof o.tldr === "string" ? o.tldr.trim().slice(0, 400) : ""
  const thisWeek = Array.isArray(o.thisWeek)
    ? o.thisWeek
      .map((a) => (typeof a === "string" ? { text: a } : a && typeof a === "object" ? a as Record<string, unknown> : null))
      .filter((a): a is Record<string, unknown> => !!a && typeof a.text === "string" && a.text.trim().length > 0)
      .slice(0, 3)
      .map((a) => ({ text: String(a.text).trim().slice(0, 300), ...(typeof a.why === "string" ? { why: a.why.slice(0, 300) } : {}) }))
    : []
  if (!tldr || thisWeek.length === 0) return null
  return { tldr, thisWeek }
}

export async function submitByoStep(args: {
  ideaId: string
  workspaceId: string
  userId: string
  sectionKey: string
  output: unknown
  /** Which AI wrote it, from the MCP client's name ("claude-ai", "chatgpt"…). */
  client?: string | null
}): Promise<ByoSubmitResult> {
  const idea = await loadIdea(args.ideaId, args.workspaceId)
  if (RUNNING.has(idea.status)) {
    throw new ByoError("busy", "Plan My SaaS is already running this idea on its own AI. Wait for it to finish, or pause it in the app.")
  }
  const kind = kindOf(idea)
  const tier = tierOf(kind)
  const planned = plannedSections(kind)
  const plannedKeys = new Set(planned.map((d) => d.key))
  const def = planned.find((d) => d.key === args.sectionKey)
  if (!def) throw new ByoError("unknown_section", `"${args.sectionKey}" is not a section of this report.`)
  await ensureRows(idea.id, planned, tier)
  const rows = await sectionRows(idea.id)
  const isDone = (key: string) => rows.get(key)?.status === "complete"
  if (!isReady(def, plannedKeys, isDone)) {
    const missing = def.dependencies.filter((d) => plannedKeys.has(d) && !isDone(d))
    throw new ByoError("not_next", `"${def.key}" needs these sections first: ${missing.join(", ")}.`)
  }

  const raw = typeof args.output === "string" ? args.output : JSON.stringify(args.output ?? null)
  const reject = (problems: string[]): ByoSubmitResult => ({ ok: false, sectionKey: def.key, problems, charged: 0 })

  // 1. The section's own parse + schema — the same check our runs pass.
  let parsed: ReturnType<SectionDef["parse"]>
  try {
    parsed = def.parse(raw)
  } catch (e) {
    return reject([(e as Error).message.slice(0, 1500)])
  }

  // 2. The ship gate's emptiness check (run-section.ts): tolerant parsing fills
  //    skipped fields with "" / [], which would pass the schema empty.
  const emptiness = emptyFieldRatio(parsed.content)
  if (emptiness.total >= 3 && emptiness.empty / emptiness.total >= MAX_EMPTY_RATIO) {
    return reject([`${emptiness.empty} of ${emptiness.total} fields are empty. Fill every field with real content.`])
  }

  // 3. Deterministic enrichment (URL liveness, trademarks…) — no model of ours.
  const warnings = [...(parsed.warnings ?? [])]
  let content = parsed.content
  if (def.enrich) {
    try {
      const enriched = await def.enrich(content)
      content = enriched.content
      warnings.push(...(enriched.warnings ?? []))
    } catch (e) {
      warnings.push(`Enrichment skipped: ${(e as Error)?.message ?? "unknown error"}`)
    }
  }
  const take = takeaways(raw)
  if (take && content && typeof content === "object" && !Array.isArray(content)) {
    content = { ...(content as Record<string, unknown>), _v3_meta: { pipelineVersion: "v3", tldr: take.tldr, thisWeek: take.thisWeek, jargonRewritten: false } }
  } else if (!take) {
    warnings.push("No tldr / thisWeek in the answer — the section shows without its takeaway box.")
  }

  // 4. Charge, then save; a save that fails gives the fee back.
  let charged = 0
  try {
    // Metered charges outside a run take the estimate capped at the balance,
    // so an empty balance must be refused here, not saved for free.
    await preflight(args.workspaceId, BYO_STEP_ACTION)
    const r = await charge({
      workspaceId: args.workspaceId,
      userId: args.userId,
      action: BYO_STEP_ACTION,
      note: `Idea ${idea.id} · section ${def.key} · own AI${args.client ? ` (${args.client})` : ""}`,
    })
    charged = r.cost
  } catch (e) {
    if (e instanceof CreditError) throw new ByoError("credits", e.message)
    throw e
  }

  const modelUsed = `byo:${(args.client ?? "client").replace(/[^\w.-]+/g, "-").slice(0, 40)}`
  const hadContent = rows.get(def.key)?.status === "complete"
  let rowId: string
  try {
    const row = await db.ideaSection.update({
      where: { ideaId_sectionKey: { ideaId: idea.id, sectionKey: def.key } },
      data: {
        status: "complete",
        content: content as never,
        rawText: parsed.rawText ?? null,
        qualityScore: null,
        criticNotes: null,
        inputTokens: null,
        outputTokens: null,
        modelUsed,
        stale: false,
        startedAt: new Date(),
        completedAt: new Date(),
        errorMsg: null,
      },
      select: { id: true },
    })
    rowId = row.id
  } catch (e) {
    if (charged > 0) {
      await refund({
        workspaceId: args.workspaceId,
        userId: args.userId,
        amount: charged,
        reason: `refund:${BYO_STEP_ACTION}:failed`,
        note: `Idea ${idea.id} · section ${def.key} — save failed, refunded ${charged}`,
      }).catch((err) => console.error(`[byo] refund failed for ${idea.id}/${def.key}:`, (err as Error)?.message))
    }
    throw e
  }

  await recordSectionVersion({
    ideaSectionId: rowId,
    ideaId: idea.id,
    sectionKey: def.key,
    content,
    rawText: parsed.rawText ?? null,
    qualityScore: null,
    criticNotes: null,
    inputTokens: null,
    outputTokens: null,
    modelUsed,
    runReason: hadContent ? "rerun" : "initial",
  })
  const sources = extractSources(content)
  if (sources.length > 0) {
    await persistSources(idea.id, rowId, sources).catch((e) =>
      console.warn(`[byo] ${def.key} citation persist failed:`, (e as Error)?.message))
    checkSourceLivenessAsync(idea.id, rowId).catch(() => null)
  }

  const after = await sectionRows(idea.id)
  const completed = planned.filter((d) => after.get(d.key)?.status === "complete").length
  const reportDone = completed === planned.length && (await finalizeIfComplete(idea))
  const balance = (await getBalance(args.workspaceId)).credits

  return { ok: true, sectionKey: def.key, charged, balance, completed, total: planned.length, reportDone, warnings }
}

// ── Finishing the report ────────────────────────────────────────────────────

/**
 * Every section complete → the idea reads as a finished report, exactly like
 * the end of an app run: verdict and roast lifted onto the idea, status done
 * (promoted ideas stay promoted), a report version snapshotted. Idempotent.
 */
async function finalizeIfComplete(idea: IdeaRow): Promise<boolean> {
  const kind = kindOf(idea)
  const planned = plannedSections(kind)
  const rows = await sectionRows(idea.id)
  if (!planned.every((d) => rows.get(d.key)?.status === "complete")) return false

  const { verdict, verdictScore, verdictBlurb, roastText } = await liftVerdictAndRoastToIdea({ ideaId: idea.id, kind })
  const reportBlob = {
    totalUsd: 0,
    completedSections: planned.length,
    failedSections: 0,
    blockedSections: 0,
    sectionsRemaining: 0,
    totalSections: planned.length,
    killSwitch: null,
    refunded: false,
    pipelineVersion: "byo" as const,
    ranOutOfCredits: false,
    minCreditsToResume: null,
  }
  const status = idea.status === "promoted" ? "promoted" : kind === "upgrade" ? "upgrade_done" : "full_done"
  const alreadyDone = idea.status === status
  await db.idea.update({
    where: { id: idea.id },
    data: {
      status,
      verdict,
      verdictScore,
      verdictBlurb,
      ...(roastText ? { roastText } : {}),
      ...(kind === "upgrade"
        ? { quickReport: { ...reportBlob, kind: "upgrade" } as never }
        : { fullReport: reportBlob as never, fullRunAt: new Date() }),
    },
  })
  if (!alreadyDone) {
    await snapshotReportVersion({ ideaId: idea.id, runReason: await resolveRunReason({ ideaId: idea.id, isTargetedReRun: false }) })
  }
  return true
}
