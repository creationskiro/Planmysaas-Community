/**
 * Upstream-content digest — replaces full-JSON dumps in section prompts
 * with compact, type-aware summaries.
 * ───────────────────────────────────────────────────────────────────────────
 * Phase A.3 (2026-05-25). Cost analysis showed 80% of section API spend is
 * INPUT tokens, and a big chunk of that is upstream context — every
 * section's prompt currently injects `JSON.stringify(upstream, null, 2)`
 * up to 3000 chars per upstream. With 3-5 upstream sections per dependent
 * section, that's 9-15k input tokens of mostly-irrelevant JSON.
 *
 * This helper extracts the 4-8 KEY FACTS per upstream section as a
 * human-readable bullet block — 200-400 chars per upstream. Quality is
 * preserved because:
 *   • The fields extracted are the ones downstream sections actually need
 *     (verdict score, top competitors, JTBD statement, etc.).
 *   • The AI doesn't need the full JSON — it just needs to know "the
 *     problem is X" not the entire problem-validation schema serialized.
 *   • Citations + Source objects are not extracted (they're noise for
 *     synthesis sections).
 *
 * Measured impact (expected): ~30% INPUT-token reduction = ~25% cost
 * reduction on synthesis-heavy layers (3-5+). Wall-clock unchanged.
 *
 * Falls back to truncated JSON for unknown upstream keys (Phase H
 * synthesis sections added later, upgrade-tier sections, etc.) — so
 * adding a new section doesn't require updating this file immediately;
 * it just doesn't benefit from compression until added.
 */

/** Per-key extractor — pulls compact text from one upstream section's content. */
type Extractor = (content: Record<string, unknown>) => string

// Truncate any cell to keep prompt-block stable + grep-able.
function cap(s: string | undefined | null, max = 180): string {
  if (!s || typeof s !== "string") return ""
  const trimmed = s.trim().replace(/\s+/g, " ")
  if (trimmed.length <= max) return trimmed
  return trimmed.slice(0, max - 1) + "…"
}

function num(v: unknown, fallback = "?"): string {
  if (typeof v === "number" && Number.isFinite(v)) return v.toLocaleString()
  return fallback
}

function arr(v: unknown): unknown[] {
  return Array.isArray(v) ? v : []
}

function str(v: unknown): string {
  return typeof v === "string" ? v : ""
}

const EXTRACTORS: Record<string, Extractor> = {
  // Phase 1 — Problem & Customer
  "problem-validation": (c) => {
    return [
      `Problem: ${cap(str(c.problemStatement))}`,
      `Pain severity: ${num(c.painSeverity)}/10. Frequency: ${str(c.problemFrequency) || "?"}.`,
      `Who suffers: ${cap(str(c.whoSuffersToday), 140)}.`,
      `Trend: ${str((c.isProblemGrowing as Record<string, unknown>)?.trend) || "?"}.`,
      `Data confidence: ${str(c.dataConfidence) || "?"}.`,
    ].join("\n")
  },

  "customer-personas": (c) => {
    const personas = arr(c.personas) as Array<Record<string, unknown>>
    const lines = personas.slice(0, 3).map((p, i) => {
      const pain = (arr(p.painPoints)[0] as Record<string, unknown> | undefined)?.pain
      return `  ${i + 1}. ${cap(str(p.name), 60)} (${cap(str(p.role), 80)}) — top pain: ${cap(str(pain), 100)}`
    })
    return [
      `${personas.length} persona${personas.length === 1 ? "" : "s"}. Primary: ${cap(str(c.primaryPersona), 80)}.`,
      ...lines,
    ].join("\n")
  },

  "jtbd-analysis": (c) => {
    const jobs = arr(c.jobs) as Array<Record<string, unknown>>
    return [
      `Dominant force: ${str(c.dominantForce) || "?"}. ${jobs.length} job${jobs.length === 1 ? "" : "s"} identified.`,
      jobs.length > 0 ? `Top job: ${cap(str(jobs[0].statement), 200)}` : "",
      cap(str(c.productImplication), 200) ? `Implication: ${cap(str(c.productImplication), 200)}` : "",
    ].filter(Boolean).join("\n")
  },

  "founder-market-fit": (c) => {
    return [
      `FMF score: ${num(c.score)}/100 (${str(c.band) || "?"}).`,
      `Verdict: ${cap(str(c.verdict), 200)}.`,
      `Strengths: ${arr(c.strengths).length}. Gaps: ${arr(c.gaps).length}. Red flags: ${arr(c.redFlags).length}.`,
    ].join("\n")
  },

  // Phase 2 — Market
  "tam-sam-som": (c) => {
    return [
      `TAM: ${cap(str((c.tam as Record<string, unknown>)?.value), 60) || num((c.tam as Record<string, unknown>)?.value)}.`,
      `SAM: ${cap(str((c.sam as Record<string, unknown>)?.value), 60) || num((c.sam as Record<string, unknown>)?.value)}.`,
      `SOM: ${cap(str((c.som as Record<string, unknown>)?.value), 60) || num((c.som as Record<string, unknown>)?.value)}.`,
      `Maturity: ${str(c.marketMaturity) || "?"}. Confidence: ${str(c.confidence) || "?"}.`,
    ].join("\n")
  },

  "why-now": (c) => {
    const shifts = arr(c.enablingShifts) as Array<Record<string, unknown>>
    return [
      `Thesis strength: ${str(c.thesisStrength) || "?"}.`,
      `${shifts.length} enabling shift${shifts.length === 1 ? "" : "s"}.`,
      cap(str(c.thesis), 220),
    ].join("\n")
  },

  "demand-signals": (c) => {
    const signals = arr(c.signals) as Array<Record<string, unknown>>
    return [
      `Composite read: ${str(c.composite) || "?"}. ${signals.length} signal${signals.length === 1 ? "" : "s"}.`,
      signals.length > 0
        ? `Strongest: ${cap(str(signals[0].source), 80)} — ${cap(str(signals[0].metric), 80)} (${str(signals[0].trend) || "?"}).`
        : "",
      cap(str(c.narrative), 200),
    ].filter(Boolean).join("\n")
  },

  "analogies-postmortems": (c) => {
    const wins = arr(c.successes) as Array<Record<string, unknown>>
    const fails = arr(c.failures) as Array<Record<string, unknown>>
    return [
      `Pattern read: ${str(c.patternRead) || "?"}.`,
      `${wins.length} success analog${wins.length === 1 ? "" : "s"}, ${fails.length} failure postmortem${fails.length === 1 ? "" : "s"}.`,
      cap(str(c.takeaway), 220),
    ].join("\n")
  },

  // Phase 3 — Competition
  "competitive-landscape": (c) => {
    const comps = arr(c.competitors) as Array<Record<string, unknown>>
    const top = comps.slice(0, 5).map((cmp) => cap(str(cmp.name), 40)).filter(Boolean)
    return [
      `Intensity: ${str(c.competitiveIntensity) || "?"}. ${comps.length} competitor${comps.length === 1 ? "" : "s"} mapped.`,
      top.length > 0 ? `Top: ${top.join(", ")}.` : "",
      `${arr(c.whitespace).length} whitespace gap${arr(c.whitespace).length === 1 ? "" : "s"}.`,
      cap(str(c.headlineInsight), 180),
    ].filter(Boolean).join("\n")
  },

  "switching-costs": (c) => {
    return [
      `Inbound friction: ${str(c.inboundFriction) || "?"}. Outbound moat: ${str(c.outboundMoat) || "?"}.`,
      cap(str(c.takeaway), 200),
    ].join("\n")
  },

  // Phase 4 — Economics
  "willingness-to-pay": (c) => {
    return [
      `Optimal price: ${cap(str(c.optimalPrice), 60)}. Acceptable range: ${cap(str(c.acceptableRange), 80)}.`,
      `Pricing model: ${str(c.pricingModel) || "?"}.`,
      cap(str(c.takeaway), 180),
    ].join("\n")
  },

  "unit-economics": (c) => {
    return [
      `CAC ${num(c.cac)} | LTV ${num(c.ltv)} | Payback ${num(c.paybackMonths)}mo | LTV/CAC ${num(c.ltvOverCac)}.`,
      `Verdict: ${str(c.verdict) || "?"}. Gross margin: ${num(c.grossMarginPct)}%.`,
    ].join("\n")
  },

  "distribution-channels": (c) => {
    const channels = arr(c.channels) as Array<Record<string, unknown>>
    return [
      `Primary channel: ${cap(str(c.primaryChannel), 60)}.`,
      `${channels.length} channel${channels.length === 1 ? "" : "s"} ranked.`,
      cap(str(c.primaryRationale), 180),
    ].join("\n")
  },

  "content-seo-landscape": (c) => {
    return [
      `SEO viability: ${str(c.seoViability) || "?"}.`,
      `${arr(c.keywords).length} keywords, ${arr(c.pillars).length} pillars.`,
      cap(str(c.seoViabilityRationale), 180),
    ].join("\n")
  },

  // Phase 5 — Risk, Legal & Action
  "legal-regulatory": (c) => {
    const industries = arr(c.industriesDetected) as string[]
    return [
      `Industries: ${industries.slice(0, 3).join(", ") || "general SaaS"}.`,
      `Risk level: ${str(c.overallRiskLevel) || "?"}.`,
      `${arr(c.permissions).length} permission${arr(c.permissions).length === 1 ? "" : "s"} required.`,
    ].join("\n")
  },

  "tech-stack-lockin": (c) => {
    return [
      `Composite lock-in: ${str(c.composite) || "?"}. ${arr(c.lockins).length} dependencies tracked.`,
      cap(str(c.takeaway), 220),
    ].join("\n")
  },

  "talent-hiring": (c) => {
    return [
      `Hiring feasibility: ${str(c.feasibility) || "?"}. ${arr(c.rolesNeeded).length} roles needed Y1.`,
      cap(str(c.takeaway), 180),
    ].join("\n")
  },

  "risk-register": (c) => {
    return [
      `Risk surface: ${str(c.composite) || "?"}. ${arr(c.risks).length} risks tracked.`,
      cap(str(c.takeaway), 220),
    ].join("\n")
  },

  // Cross-cutting (rare as upstream, but support them anyway)
  "quick-verdict": (c) => {
    return [
      `Verdict: ${str(c.verdict) || "?"} (score ${num(c.score)}/100, confidence ${str(c.confidence) || "?"}).`,
      cap(str(c.blurb), 220),
    ].join("\n")
  },
}

/**
 * Compress an upstream section's content into a compact text digest.
 *
 *   const block = compressUpstream("problem-validation", ctx.upstream["problem-validation"])
 *   // "Problem: founders manually... \nPain severity: 8/10. Frequency: weekly...\n..."
 *
 * Falls back to truncated JSON for unknown sections (preserves behaviour
 * for sections not yet covered by an explicit extractor).
 */
export function compressUpstream(sectionKey: string, content: unknown): string {
  if (!content || typeof content !== "object") return "(not available)"
  const extractor = EXTRACTORS[sectionKey]
  if (extractor) {
    try {
      const digest = extractor(content as Record<string, unknown>)
      return digest || "(empty)"
    } catch {
      // Extractor errored on unexpected shape — fall through to JSON dump.
    }
  }
  // Unknown key OR extractor failed — fall back to truncated JSON.
  const str = JSON.stringify(content, null, 2)
  return str.length > 1_500 ? str.slice(0, 1_500) + "\n…(truncated)" : str
}
