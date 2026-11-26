/**
 * Promotion-context builder
 * ───────────────────────────────────────────────────────────────────────────
 * When a founder clicks "Build this idea" and we promote an Idea to a
 * Project, we freeze a structured snapshot of the validation findings into
 * `Project.validationContextJson`. Every downstream generator (Architecture,
 * Features, Phases, Pricing, Outreach) reads that snapshot to produce
 * deeply-informed output instead of generic templates.
 *
 * Why a SNAPSHOT (frozen JSON) instead of live read of IdeaSection rows:
 *   • Reproducibility — re-running Architecture later produces consistent
 *     output regardless of whether the Idea was re-validated since.
 *   • Cheaper — generators don't N+1 query 22 sections on every run.
 *   • Versioning — a re-validation creates a NEW Idea (supersededByIdeaId
 *     chain). Old Project keeps its original snapshot; user can manually
 *     "refresh validation context" if they want the new findings to flow.
 *
 * Shape (the V1 snapshot — extend cautiously, downstream readers care):
 *
 *   {
 *     ideaId, promotedAt, tier ("quick" | "full"),
 *
 *     // Top-level verdict
 *     verdict, verdictScore, verdictBlurb, summary,
 *
 *     // Phase 1 (problem & customer)
 *     primaryProblem, problemSeverity, problemFrequency,
 *     personas: [{ name, role, painPoints[], jobsToBeDone[] }],
 *     jobsToBeDone: [{ statement, forces: { push, pull, anxiety, habit }}],
 *
 *     // Phase 2 (market)
 *     tam, sam, som, tamCagrPct, whyNow,
 *
 *     // Phase 3 (competition)
 *     competitors: [{ name, url, strength, weakness }],
 *     differentiators: [string], whitespace: [string],
 *
 *     // Phase 4 (economics)
 *     wtpOptimal, wtpRange: { lower, upper },
 *     unitEcon: { cac, ltv, paybackMonths },
 *     distribution: { primaryChannel, channels: [{ channel, cac, viability }] },
 *
 *     // Phase 5 (risk + legal + action)
 *     legalIndustries: [string], legalDisclaimers: [string],
 *     topRisks: [{ category, description, severity, mitigation }],
 *     experiments: [{ name, hypothesis, runtimeDays, costEstimate, successMetric }],
 *   }
 *
 * Missing sections (not yet generated for Quick tier) = undefined in
 * snapshot. Generators MUST handle missing fields gracefully — present
 * fields enrich output; absent ones fall back to old behaviour.
 */

import type { Prisma } from "@/generated/prisma/client"

export interface ValidationContext {
  ideaId:        string
  promotedAt:    string
  tier:          "quick" | "full"

  verdict?:      string
  verdictScore?: number | null
  verdictBlurb?: string | null
  summary?:      string

  // Problem
  primaryProblem?:   string
  problemSeverity?:  number
  problemFrequency?: string
  personas?:         Array<{ name: string; role?: string; painPoints?: string[]; jobsToBeDone?: string[] }>
  jobsToBeDone?:     Array<{ statement: string; forces?: { push?: string; pull?: string; anxiety?: string; habit?: string } }>

  // Market
  tam?:        number
  sam?:        number
  som?:        number
  tamCagrPct?: number
  whyNow?:     string

  // Competition
  competitors?:     Array<{ name: string; url?: string; strength?: string; weakness?: string }>
  differentiators?: string[]
  whitespace?:      string[]

  // Economics
  wtpOptimal?: number
  wtpRange?:   { lower?: number; upper?: number }
  unitEcon?:   { cac?: number; ltv?: number; paybackMonths?: number }
  distribution?: {
    primaryChannel?: string
    channels?:       Array<{ channel: string; cac?: number; viability?: string }>
  }

  // Risk + legal + action
  legalIndustries?:  string[]
  legalDisclaimers?: string[]
  topRisks?:         Array<{ category?: string; description: string; severity?: string; mitigation?: string }>
  experiments?:      Array<{ name: string; hypothesis?: string; runtimeDays?: number; costEstimate?: number; successMetric?: string }>
}

/** Idea + sections shape we need from the DB to build the snapshot. */
export interface IdeaForPromotion {
  id:            string
  verdict:       string | null
  verdictScore:  number | null
  verdictBlurb:  string | null
  intakeAnswers: Prisma.JsonValue
  sections:      Array<{
    sectionKey: string
    status:     string
    content:    Prisma.JsonValue
  }>
}

// ─── Helpers ───────────────────────────────────────────────────────────────

function pick<T = unknown>(obj: unknown, key: string): T | undefined {
  if (obj && typeof obj === "object" && key in obj) {
    return (obj as Record<string, unknown>)[key] as T
  }
  return undefined
}

function asNumber(v: unknown): number | undefined {
  if (typeof v === "number" && Number.isFinite(v)) return v
  if (typeof v === "string") {
    const n = Number(v.replace(/[$,\s]/g, ""))
    if (Number.isFinite(n)) return n
  }
  return undefined
}

function asString(v: unknown): string | undefined {
  if (typeof v === "string" && v.trim()) return v.trim()
  return undefined
}

function asStringArray(v: unknown, max = 20): string[] | undefined {
  if (!Array.isArray(v)) return undefined
  const out = v.filter((x): x is string => typeof x === "string" && x.trim().length > 0).slice(0, max)
  return out.length ? out : undefined
}

function findSection(idea: IdeaForPromotion, key: string): Record<string, unknown> | undefined {
  const sec = idea.sections.find((s) => s.sectionKey === key && s.status === "complete")
  if (!sec || !sec.content || typeof sec.content !== "object" || Array.isArray(sec.content)) return undefined
  return sec.content as Record<string, unknown>
}

// ─── Builder ────────────────────────────────────────────────────────────────

/**
 * Build the validation-context snapshot for a Project from an Idea + its
 * completed sections. Tier comes from the source Idea's report depth (quick
 * = 5 sections, full = 22). Missing fields are dropped — downstream
 * generators check for presence before using.
 */
export function buildValidationContext(idea: IdeaForPromotion, tier: "quick" | "full"): ValidationContext {
  const ctx: ValidationContext = {
    ideaId:     idea.id,
    promotedAt: new Date().toISOString(),
    tier,
  }

  // ── Verdict ──────────────────────────────────────────────────────────
  if (idea.verdict)       ctx.verdict      = idea.verdict
  if (idea.verdictScore !== null) ctx.verdictScore = idea.verdictScore
  if (idea.verdictBlurb)  ctx.verdictBlurb = idea.verdictBlurb

  // Quick verdict section may carry a richer summary
  const qv = findSection(idea, "quick-verdict")
  if (qv) {
    ctx.summary = asString(qv.summary) ?? asString(qv.headline) ?? ctx.verdictBlurb ?? undefined
  }

  // ── Problem ──────────────────────────────────────────────────────────
  const pv = findSection(idea, "problem-validation")
  if (pv) {
    ctx.primaryProblem  = asString(pv.problem) ?? asString(pv.statement) ?? asString(pv.headline)
    ctx.problemSeverity = asNumber(pv.severity) ?? asNumber(pv.severityScore)
    ctx.problemFrequency = asString(pv.frequency)
    const personas = pick<unknown[]>(pv, "personas")
    if (Array.isArray(personas) && personas.length) {
      ctx.personas = personas.slice(0, 5).map((p) => ({
        name:         asString(pick(p, "name")) ?? "Unnamed persona",
        role:         asString(pick(p, "role")),
        painPoints:   asStringArray(pick(p, "painPoints"), 8),
        jobsToBeDone: asStringArray(pick(p, "jobsToBeDone"), 8),
      }))
    }
  }

  // Sprint 3 dedicated personas section, if present, overrides the above
  const personasSec = findSection(idea, "customer-personas")
  if (personasSec) {
    const list = pick<unknown[]>(personasSec, "personas")
    if (Array.isArray(list) && list.length) {
      ctx.personas = list.slice(0, 5).map((p) => ({
        name:         asString(pick(p, "name")) ?? "Unnamed persona",
        role:         asString(pick(p, "role")),
        painPoints:   asStringArray(pick(p, "painPoints"), 8),
        jobsToBeDone: asStringArray(pick(p, "jobsToBeDone"), 8),
      }))
    }
  }

  // Sprint 3 JTBD section
  const jtbd = findSection(idea, "jtbd-analysis")
  if (jtbd) {
    const jobs = pick<unknown[]>(jtbd, "jobs") ?? pick<unknown[]>(jtbd, "jobsToBeDone")
    if (Array.isArray(jobs) && jobs.length) {
      ctx.jobsToBeDone = jobs.slice(0, 5).map((j) => ({
        statement: asString(pick(j, "statement")) ?? asString(pick(j, "job")) ?? "(unspecified)",
        forces:    {
          push:    asString(pick(pick(j, "forces"), "push")),
          pull:    asString(pick(pick(j, "forces"), "pull")),
          anxiety: asString(pick(pick(j, "forces"), "anxiety")),
          habit:   asString(pick(pick(j, "forces"), "habit")),
        },
      }))
    }
  }

  // ── Market ───────────────────────────────────────────────────────────
  const market = findSection(idea, "tam-sam-som")
  if (market) {
    ctx.tam        = asNumber(market.tam) ?? asNumber(pick(market.tam, "value"))
    ctx.sam        = asNumber(market.sam) ?? asNumber(pick(market.sam, "value"))
    ctx.som        = asNumber(market.som) ?? asNumber(pick(market.som, "value"))
    ctx.tamCagrPct = asNumber(market.cagr) ?? asNumber(market.cagrPct) ?? asNumber(market.tamCagrPct)
  }

  const whyNowSec = findSection(idea, "why-now")
  if (whyNowSec) {
    ctx.whyNow = asString(whyNowSec.summary) ?? asString(whyNowSec.thesis) ?? asString(whyNowSec.headline)
  }

  // ── Competition ──────────────────────────────────────────────────────
  const comp = findSection(idea, "competitive-landscape")
  if (comp) {
    const competitors = pick<unknown[]>(comp, "competitors")
    if (Array.isArray(competitors) && competitors.length) {
      ctx.competitors = competitors.slice(0, 8).map((c) => ({
        name:     asString(pick(c, "name")) ?? "(unknown)",
        url:      asString(pick(c, "url")),
        strength: asString(pick(c, "strength")) ?? asString(pick(c, "strengths")),
        weakness: asString(pick(c, "weakness")) ?? asString(pick(c, "weaknesses")),
      }))
    }
    ctx.differentiators = asStringArray(pick(comp, "differentiators"), 8)
    ctx.whitespace      = asStringArray(pick(comp, "whitespace"), 8) ?? asStringArray(pick(comp, "gaps"), 8)
  }

  // ── Economics (Sprint 4) ─────────────────────────────────────────────
  const wtp = findSection(idea, "willingness-to-pay")
  if (wtp) {
    ctx.wtpOptimal = asNumber(wtp.optimalPrice) ?? asNumber(wtp.optimal)
    const lower = asNumber(pick(pick(wtp, "range"), "lower")) ?? asNumber(wtp.priceFloor)
    const upper = asNumber(pick(pick(wtp, "range"), "upper")) ?? asNumber(wtp.priceCeiling)
    if (lower !== undefined || upper !== undefined) ctx.wtpRange = { lower, upper }
  }

  const unit = findSection(idea, "unit-economics")
  if (unit) {
    ctx.unitEcon = {
      cac:           asNumber(unit.cac),
      ltv:           asNumber(unit.ltv),
      paybackMonths: asNumber(unit.paybackMonths) ?? asNumber(unit.payback),
    }
  }

  const dist = findSection(idea, "distribution-channels")
  if (dist) {
    const channels = pick<unknown[]>(dist, "channels")
    const distribution: NonNullable<ValidationContext["distribution"]> = {
      primaryChannel: asString(dist.primaryChannel) ?? asString(dist.recommended),
    }
    if (Array.isArray(channels) && channels.length) {
      distribution.channels = channels.slice(0, 8).map((c) => ({
        channel:   asString(pick(c, "channel")) ?? asString(pick(c, "name")) ?? "(unknown)",
        cac:       asNumber(pick(c, "cac")),
        viability: asString(pick(c, "viability")) ?? asString(pick(c, "score")),
      }))
    }
    ctx.distribution = distribution
  }

  // ── Risk + legal + action ────────────────────────────────────────────
  const legal = findSection(idea, "legal-regulatory")
  if (legal) {
    ctx.legalIndustries  = asStringArray(pick(legal, "industries"), 6) ?? asStringArray(pick(legal, "detectedIndustries"), 6)
    ctx.legalDisclaimers = asStringArray(pick(legal, "disclaimers"), 6)
  }

  const risks = findSection(idea, "risk-register")
  if (risks) {
    const list = pick<unknown[]>(risks, "risks") ?? pick<unknown[]>(risks, "items")
    if (Array.isArray(list) && list.length) {
      ctx.topRisks = list.slice(0, 10).map((r) => ({
        category:    asString(pick(r, "category")),
        description: asString(pick(r, "description")) ?? asString(pick(r, "risk")) ?? "(unspecified)",
        severity:    asString(pick(r, "severity")) ?? asString(pick(r, "level")),
        mitigation:  asString(pick(r, "mitigation")) ?? asString(pick(r, "fix")),
      }))
    }
  }

  const exps = findSection(idea, "validation-experiments")
  if (exps) {
    const list = pick<unknown[]>(exps, "experiments")
    if (Array.isArray(list) && list.length) {
      ctx.experiments = list.slice(0, 10).map((e) => ({
        name:           asString(pick(e, "name")) ?? "(unnamed experiment)",
        hypothesis:     asString(pick(e, "hypothesis")),
        runtimeDays:    asNumber(pick(e, "runtimeDays")) ?? asNumber(pick(e, "days")),
        costEstimate:   asNumber(pick(e, "costEstimate")) ?? asNumber(pick(e, "cost")),
        successMetric:  asString(pick(e, "successMetric")) ?? asString(pick(e, "metric")),
      }))
    }
  }

  return ctx
}

// ─── Reader-side helpers (used by AI generators) ──────────────────────────

/**
 * Format a validation context as a Markdown briefing that can be prepended
 * to a generator's system prompt. Each section is omitted when missing,
 * so the prompt only carries fields that were actually validated.
 *
 * Generators call this once and inject the result before their own
 * domain-specific instructions. Token-cheap (~300-1200 tokens depending
 * on richness), high-signal.
 */
export function formatValidationContextForPrompt(ctx: ValidationContext | null | undefined): string {
  if (!ctx) return ""
  const lines: string[] = []
  lines.push("─── VALIDATION CONTEXT (frozen at promote time) ───")
  if (ctx.verdict) {
    const score = ctx.verdictScore !== undefined && ctx.verdictScore !== null ? ` (score ${ctx.verdictScore}/100)` : ""
    lines.push(`Verdict: ${ctx.verdict}${score}`)
  }
  if (ctx.summary)        lines.push(`Summary: ${ctx.summary}`)
  if (ctx.primaryProblem) lines.push(`Primary problem: ${ctx.primaryProblem}`)
  if (ctx.problemSeverity !== undefined) lines.push(`Severity: ${ctx.problemSeverity}/10`)
  if (ctx.whyNow)         lines.push(`Why now: ${ctx.whyNow}`)
  if (ctx.tam !== undefined || ctx.sam !== undefined || ctx.som !== undefined) {
    const m = [ctx.tam && `TAM $${ctx.tam.toLocaleString()}`, ctx.sam && `SAM $${ctx.sam.toLocaleString()}`, ctx.som && `SOM $${ctx.som.toLocaleString()}`].filter(Boolean).join(", ")
    lines.push(`Market: ${m}${ctx.tamCagrPct ? ` · CAGR ${ctx.tamCagrPct}%` : ""}`)
  }
  if (ctx.personas?.length) {
    lines.push("")
    lines.push("Personas:")
    for (const p of ctx.personas) {
      lines.push(`  · ${p.name}${p.role ? ` (${p.role})` : ""}`)
      if (p.painPoints?.length) lines.push(`    pains: ${p.painPoints.join("; ")}`)
    }
  }
  if (ctx.competitors?.length) {
    lines.push("")
    lines.push("Competitors:")
    for (const c of ctx.competitors.slice(0, 6)) {
      lines.push(`  · ${c.name}${c.url ? ` <${c.url}>` : ""}${c.weakness ? ` — weak: ${c.weakness}` : ""}`)
    }
  }
  if (ctx.differentiators?.length) lines.push(`Differentiators: ${ctx.differentiators.join("; ")}`)
  if (ctx.whitespace?.length)      lines.push(`Whitespace: ${ctx.whitespace.join("; ")}`)
  if (ctx.wtpOptimal !== undefined) {
    const range = ctx.wtpRange ? ` (range $${ctx.wtpRange.lower ?? "?"}–$${ctx.wtpRange.upper ?? "?"})` : ""
    lines.push(`Willingness-to-pay optimal: $${ctx.wtpOptimal}${range}`)
  }
  if (ctx.unitEcon) {
    const u = ctx.unitEcon
    const parts = [u.cac && `CAC $${u.cac}`, u.ltv && `LTV $${u.ltv}`, u.paybackMonths && `payback ${u.paybackMonths}mo`].filter(Boolean)
    if (parts.length) lines.push(`Unit economics: ${parts.join(", ")}`)
  }
  if (ctx.distribution?.primaryChannel) lines.push(`Primary channel: ${ctx.distribution.primaryChannel}`)
  if (ctx.legalIndustries?.length)      lines.push(`Legal industries: ${ctx.legalIndustries.join(", ")}`)
  if (ctx.topRisks?.length) {
    lines.push("")
    lines.push("Top risks:")
    for (const r of ctx.topRisks.slice(0, 5)) {
      lines.push(`  · [${r.severity ?? "?"}] ${r.description}${r.mitigation ? ` → ${r.mitigation}` : ""}`)
    }
  }
  if (ctx.experiments?.length) {
    lines.push("")
    lines.push("Validation experiments:")
    for (const e of ctx.experiments.slice(0, 5)) {
      const meta = [e.runtimeDays && `${e.runtimeDays}d`, e.costEstimate && `$${e.costEstimate}`].filter(Boolean).join(" · ")
      lines.push(`  · ${e.name}${meta ? ` (${meta})` : ""}${e.successMetric ? ` — measure: ${e.successMetric}` : ""}`)
    }
  }
  lines.push("─── END VALIDATION CONTEXT ───")
  return lines.join("\n")
}

/**
 * Best-effort cast of an arbitrary JSON column to ValidationContext.
 * Use this from generators that read `Project.validationContextJson`.
 * Returns null if the column is null or doesn't smell like a context object.
 */
export function readValidationContext(json: unknown): ValidationContext | null {
  if (!json || typeof json !== "object" || Array.isArray(json)) return null
  const obj = json as Record<string, unknown>
  if (typeof obj.ideaId !== "string") return null
  return obj as unknown as ValidationContext
}

// ═══════════════════════════════════════════════════════════════════════════
// UPGRADE CONTEXT (kind="upgrade")
// ───────────────────────────────────────────────────────────────────────────
// When a kind="upgrade" Idea promotes to a Project, we freeze a SECOND blob —
// `Project.upgradeContextJson` — derived from the 5 upgrade sections
// (snapshot / positioning / tech-debt / opportunity / verdict) plus the
// connected-repo metadata. Downstream generators read it to plan a v2/v3 of
// an EXISTING product (KEEP / DEEPEN / DROP / REBUILD) rather than greenfield.
// See docs/idea-validation/06-PROJECT-HANDOFF.md §Upgrade-kind handoff.
// ═══════════════════════════════════════════════════════════════════════════

export interface UpgradeContext {
  ideaId:     string
  promotedAt: string

  // ── Source repo (from the connected provider + current scan) ──────────
  source?: {
    provider?:      string   // "github" | "publicUrl"
    repo?:          string   // display name e.g. "alice/cool-app"
    scanRunId?:     string
    lastScannedAt?: string
  }

  // ── Current product (upgrade-snapshot) ────────────────────────────────
  productOneLiner?: string
  primaryUseCase?:  string
  userTypes?:       string[]
  scaleHint?:       string
  stack?:           Array<{ layer: string; name: string; versionGuess?: string }>

  // ── Positioning (upgrade-positioning) ─────────────────────────────────
  positionSummary?:    string
  positionTaxonomy?:   string
  positioningRisk?:    string   // low | medium | high | existential
  whitespace?:         string[]

  // ── Tech debt (upgrade-tech-debt) ─────────────────────────────────────
  overallHealth?:           string   // green | yellow | orange | red
  rewriteVsRefactor?:       string
  maintenanceHoursPerMonth?: number
  v2Blockers?:              string[]
  topDebtItems?:            Array<{ area?: string; severity?: string; description: string; v2Blocker?: boolean }>

  // ── Opportunity map (upgrade-opportunity) ─────────────────────────────
  rankedTopThree?: string[]
  opportunities?:  Array<{ title: string; bucket?: string; effort?: string; impact?: string }>
  doNotPursue?:    string[]

  // ── Verdict (upgrade-verdict) ─────────────────────────────────────────
  upgradeVerdict?:               string   // MAJOR_UPGRADE | INCREMENTAL | PIVOT | MAINTAIN
  upgradeScore?:                 number
  upgradeBlurb?:                 string
  topThreeV2Priorities?:         string[]
  topThreeRisks?:                string[]
  recommendedNextActionThisWeek?: string

  // ── Derived KEEP/DEEPEN/DROP/REBUILD scope (best-effort synthesis) ─────
  recommendedScope?: {
    deepen?:  string[]   // ranked top-three opportunities
    drop?:    string[]   // do-not-pursue titles
    rebuild?: string[]   // v2 blockers (must be reworked to ship v2)
  }
}

/** Optional scan/connection metadata passed in by the promote route. */
export interface UpgradeScanMeta {
  provider?:      string
  repo?:          string
  scanRunId?:     string
  lastScannedAt?: string | Date
}

/**
 * Build the upgrade-context snapshot for a Project from a kind="upgrade"
 * Idea + its completed upgrade sections. Every field is dropped when its
 * source section is absent — downstream generators check presence before use.
 */
export function buildUpgradeContext(idea: IdeaForPromotion, scan?: UpgradeScanMeta): UpgradeContext {
  const ctx: UpgradeContext = {
    ideaId:     idea.id,
    promotedAt: new Date().toISOString(),
  }

  if (scan) {
    ctx.source = {
      provider:      asString(scan.provider),
      repo:          asString(scan.repo),
      scanRunId:     asString(scan.scanRunId),
      lastScannedAt: scan.lastScannedAt
        ? (scan.lastScannedAt instanceof Date ? scan.lastScannedAt.toISOString() : asString(scan.lastScannedAt))
        : undefined,
    }
  }

  // ── Snapshot ───────────────────────────────────────────────────────────
  const snap = findSection(idea, "upgrade-snapshot")
  if (snap) {
    ctx.productOneLiner = asString(snap.productOneLiner)
    ctx.primaryUseCase  = asString(snap.primaryUseCase)
    ctx.userTypes       = asStringArray(snap.userTypes, 6)
    ctx.scaleHint       = asString(pick(pick(snap, "inferredScale"), "userBaseHint"))
    const stack = pick<unknown[]>(snap, "techStack")
    if (Array.isArray(stack) && stack.length) {
      ctx.stack = stack.slice(0, 20).map((s) => ({
        layer:        asString(pick(s, "layer")) ?? "other",
        name:         asString(pick(s, "name")) ?? "(unknown)",
        versionGuess: asString(pick(s, "versionGuess")),
      }))
    }
  }

  // ── Positioning ──────────────────────────────────────────────────────
  const pos = findSection(idea, "upgrade-positioning")
  if (pos) {
    ctx.positionSummary  = asString(pos.positionSummary)
    ctx.positionTaxonomy = asString(pos.positionTaxonomy)
    ctx.positioningRisk  = asString(pick(pick(pos, "positioningRisk"), "level"))
    const ws = pick<unknown[]>(pos, "whitespaceOpportunities")
    if (Array.isArray(ws) && ws.length) {
      ctx.whitespace = ws
        .map((w) => asString(pick(w, "segment")))
        .filter((x): x is string => !!x)
        .slice(0, 6)
    }
  }

  // ── Tech debt ──────────────────────────────────────────────────────────
  const debt = findSection(idea, "upgrade-tech-debt")
  if (debt) {
    ctx.overallHealth            = asString(debt.overallHealth)
    ctx.rewriteVsRefactor        = asString(debt.rewriteVsRefactorRecommendation)
    ctx.maintenanceHoursPerMonth = asNumber(pick(pick(debt, "maintenanceBurden"), "estimateHoursPerMonth"))
    ctx.v2Blockers               = asStringArray(debt.v2Blockers, 8)
    const items = pick<unknown[]>(debt, "debtItems")
    if (Array.isArray(items) && items.length) {
      ctx.topDebtItems = items.slice(0, 8).map((d) => ({
        area:        asString(pick(d, "area")),
        severity:    asString(pick(d, "severity")),
        description: asString(pick(d, "description")) ?? "(unspecified)",
        v2Blocker:   pick<boolean>(d, "v2Blocker") === true,
      }))
    }
  }

  // ── Opportunity map ────────────────────────────────────────────────────
  const opp = findSection(idea, "upgrade-opportunity")
  if (opp) {
    ctx.rankedTopThree = asStringArray(opp.rankedTopThree, 3)
    const list = pick<unknown[]>(opp, "opportunities")
    if (Array.isArray(list) && list.length) {
      ctx.opportunities = list.slice(0, 12).map((o) => ({
        title:  asString(pick(o, "title")) ?? "(untitled)",
        bucket: asString(pick(o, "bucket")),
        effort: asString(pick(o, "effort")),
        impact: asString(pick(o, "impact")),
      }))
    }
    const dnp = pick<unknown[]>(opp, "doNotPursue")
    if (Array.isArray(dnp) && dnp.length) {
      ctx.doNotPursue = dnp
        .map((d) => asString(pick(d, "title")))
        .filter((x): x is string => !!x)
        .slice(0, 6)
    }
  }

  // ── Verdict ──────────────────────────────────────────────────────────
  const verdict = findSection(idea, "upgrade-verdict")
  if (verdict) {
    ctx.upgradeVerdict                = asString(verdict.verdict)
    ctx.upgradeScore                  = asNumber(verdict.score)
    ctx.upgradeBlurb                  = asString(verdict.blurb)
    ctx.topThreeV2Priorities          = asStringArray(verdict.topThreeV2Priorities, 3)
    ctx.topThreeRisks                 = asStringArray(verdict.topThreeRisks, 3)
    ctx.recommendedNextActionThisWeek = asString(verdict.recommendedNextActionThisWeek)
  }

  // ── Derived KEEP/DEEPEN/DROP/REBUILD scope ───────────────────────────
  const scope: NonNullable<UpgradeContext["recommendedScope"]> = {}
  if (ctx.rankedTopThree?.length) scope.deepen  = ctx.rankedTopThree
  if (ctx.doNotPursue?.length)    scope.drop    = ctx.doNotPursue
  if (ctx.v2Blockers?.length)     scope.rebuild = ctx.v2Blockers
  if (Object.keys(scope).length)  ctx.recommendedScope = scope

  return ctx
}

/**
 * Format an upgrade context as a Markdown briefing prepended to a generator's
 * prompt when the project is a v2/v3 of an existing product. Omits missing
 * fields. Pair this with the validation block (both can be present).
 */
export function formatUpgradeContextForPrompt(ctx: UpgradeContext | null | undefined): string {
  if (!ctx) return ""
  const lines: string[] = []
  lines.push("─── UPGRADE CONTEXT — this is a v2/v3 of an EXISTING product, NOT greenfield ───")
  if (ctx.source?.repo) lines.push(`Source repo: ${ctx.source.repo}${ctx.source.provider ? ` (${ctx.source.provider})` : ""}`)
  if (ctx.upgradeVerdict) {
    const score = ctx.upgradeScore !== undefined ? ` (score ${ctx.upgradeScore}/100)` : ""
    lines.push(`Upgrade verdict: ${ctx.upgradeVerdict}${score}`)
  }
  if (ctx.upgradeBlurb)     lines.push(`Verdict rationale: ${ctx.upgradeBlurb}`)
  if (ctx.productOneLiner)  lines.push(`Current product: ${ctx.productOneLiner}`)
  if (ctx.primaryUseCase)   lines.push(`Primary use case: ${ctx.primaryUseCase}`)
  if (ctx.scaleHint)        lines.push(`Scale: ${ctx.scaleHint}`)
  if (ctx.positionSummary)  lines.push(`Positioning: ${ctx.positionSummary}`)
  if (ctx.positioningRisk)  lines.push(`Positioning risk: ${ctx.positioningRisk}`)
  if (ctx.stack?.length) {
    lines.push("")
    lines.push("Current stack (do NOT contradict unless a rebuild item justifies it):")
    for (const s of ctx.stack.slice(0, 14)) {
      lines.push(`  · ${s.layer}: ${s.name}${s.versionGuess ? ` ${s.versionGuess}` : ""}`)
    }
  }
  if (ctx.overallHealth || ctx.rewriteVsRefactor) {
    lines.push("")
    lines.push(`Tech-debt health: ${ctx.overallHealth ?? "?"} · approach: ${ctx.rewriteVsRefactor ?? "?"}${ctx.maintenanceHoursPerMonth ? ` · ~${ctx.maintenanceHoursPerMonth}h/mo upkeep` : ""}`)
  }
  if (ctx.topDebtItems?.length) {
    lines.push("Top tech-debt items:")
    for (const d of ctx.topDebtItems.slice(0, 5)) {
      lines.push(`  · [${d.severity ?? "?"}${d.v2Blocker ? ", v2-blocker" : ""}] ${d.description}`)
    }
  }
  if (ctx.recommendedScope) {
    lines.push("")
    lines.push("Recommended scope:")
    if (ctx.recommendedScope.deepen?.length)  lines.push(`  DEEPEN (invest here): ${ctx.recommendedScope.deepen.join("; ")}`)
    if (ctx.recommendedScope.rebuild?.length) lines.push(`  REBUILD (v2 blockers): ${ctx.recommendedScope.rebuild.join("; ")}`)
    if (ctx.recommendedScope.drop?.length)    lines.push(`  DROP (do not pursue): ${ctx.recommendedScope.drop.join("; ")}`)
  }
  if (ctx.topThreeV2Priorities?.length) lines.push(`Top v2 priorities: ${ctx.topThreeV2Priorities.join("; ")}`)
  if (ctx.topThreeRisks?.length)        lines.push(`Top upgrade risks: ${ctx.topThreeRisks.join("; ")}`)
  if (ctx.recommendedNextActionThisWeek) lines.push(`This week: ${ctx.recommendedNextActionThisWeek}`)
  lines.push("")
  lines.push("Rules: classify every proposed feature/component as KEEP / DEEPEN / ADD-NEW / REBUILD / DROP.")
  lines.push("Do not propose stack changes that contradict the current stack unless a REBUILD item justifies it.")
  lines.push("─── END UPGRADE CONTEXT ───")
  return lines.join("\n")
}

/**
 * Best-effort cast of an arbitrary JSON column to UpgradeContext.
 * Use from generators that read `Project.upgradeContextJson`.
 */
export function readUpgradeContext(json: unknown): UpgradeContext | null {
  if (!json || typeof json !== "object" || Array.isArray(json)) return null
  const obj = json as Record<string, unknown>
  if (typeof obj.ideaId !== "string") return null
  return obj as unknown as UpgradeContext
}
