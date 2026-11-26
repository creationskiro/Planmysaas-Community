/**
 * Validation context → prompt briefing (deep formatter)
 * ───────────────────────────────────────────────────────────────────────────
 * Phase 2 (2026-05-30). The pre-existing `formatValidationContextForPrompt`
 * in promotion-context.ts produces a SHALLOW briefing — only the snapshot
 * fields (verdict, top 6 competitors, top 5 risks, etc.). That's fine for
 * legacy projects but wastes the depth a fresh ~30-section validation run
 * already produced.
 *
 * This module is the DEEP formatter. It reads the live section content from
 * `ProjectValidationContext.sections[sectionKey]` and emits a markdown
 * briefing that:
 *   • Carries every persona's JTBD forces (not just names + pain bullets)
 *   • Lists every competitor with strengths AND weaknesses AND positioning
 *   • Surfaces the full risk register with severity + mitigation
 *   • Includes the validation experiments with measurable success criteria
 *   • For upgrade projects, drills into U.3 tech-debt items and U.4 ranked
 *     opportunities so the generator builds against current code reality
 *
 * Used by:
 *   - /api/projects/[id]/architecture/route.ts  → grounds component design
 *   - /api/projects/[id]/features/route.ts      → grounds feature priority
 *   - /api/projects/[id]/phases/route.ts        → grounds phase sequencing
 *   - /api/projects/[id]/generate/route.ts      → grounds product-def + cascading downstream
 *   - /api/projects/[id]/prompts/route.ts       → grounds prompt-pack examples
 *
 * Falls back to the snapshot formatter when `ctx.sections` is empty
 * (grandfathered projects pre-2026-05-30).
 *
 * Token budget: ~1.5k–4k tokens depending on validation richness. The
 * per-section length cap below keeps any single section from monopolising
 * the budget — generators reach for ~30 sections; better breadth than
 * one section's full text.
 */

import type { ProjectValidationContext } from "./get-validation-context"
import { formatValidationContextForPrompt } from "@/lib/idea-validation/promotion-context"

// ── Section formatters ──────────────────────────────────────────────────
//
// Each entry pulls the highest-signal fields out of one section's content
// and emits a sub-block of the briefing. Missing or empty fields render
// nothing — the briefing only carries what was actually validated.
//
// Per-section soft cap: ~500 chars after formatting. Verdict + summary +
// problem + market + competitors + risks gets ~3k chars total; more would
// crowd the system prompt with diminishing returns.

const SECTION_CHAR_BUDGET = 600

/** The validation intake (greenfield or upgrade), as plain lines. */
export function intakeLines(raw: unknown): string[] {
  const a = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>
  const out: string[] = []
  const tu = a.targetUser as { type?: string; role?: string; industry?: string } | undefined
  if (tu && typeof tu === "object") {
    const who = [tu.type, tu.role, tu.industry && `in ${tu.industry}`].filter(Boolean).join(" ")
    if (who) out.push(`Target user: ${who}`)
  }
  const geo = a.geography === "custom" ? a.geographyCustom : a.geography
  if (typeof geo === "string" && geo.trim()) out.push(`Primary geography: ${geo.trim()}`)
  if (typeof a.budget === "string") out.push(`Budget: ${a.budget} (USD)`)
  if (typeof a.timeline === "string") out.push(`Timeline: ${a.timeline}`)
  if (typeof a.founderAdvantage === "string" && a.founderAdvantage.trim()) out.push(`Founder advantage: ${a.founderAdvantage.trim().slice(0, 400)}`)
  if (typeof a.competitorWatch === "string" && a.competitorWatch.trim() && a.competitorWatch.trim().toLowerCase() !== "none") out.push(`Competitor they worry about: ${a.competitorWatch.trim()}`)
  return out
}

function clip(s: string, max = SECTION_CHAR_BUDGET): string {
  if (!s) return ""
  if (s.length <= max) return s
  return s.slice(0, max - 1) + "…"
}

function asArr<T>(v: unknown): T[] {
  return Array.isArray(v) ? (v as T[]) : []
}

function asStr(v: unknown, fallback = ""): string {
  return typeof v === "string" ? v : fallback
}

function asNum(v: unknown): number | null {
  return typeof v === "number" && Number.isFinite(v) ? v : null
}

// Each formatter returns either a populated section block (with header)
// or "" when the input had nothing worth surfacing. The caller filters
// "" before joining so we never emit a header for an empty section.

type Formatter = (content: unknown) => string

const formatters: Record<string, Formatter> = {
  "problem-validation": (c) => {
    const o = (c as any) ?? {}
    const lines: string[] = []
    if (o.primaryProblem)  lines.push(`Primary problem: ${asStr(o.primaryProblem)}`)
    if (o.problemSeverity !== undefined) lines.push(`Severity: ${o.problemSeverity}/10`)
    if (o.problemFrequency) lines.push(`Frequency: ${asStr(o.problemFrequency)}`)
    const signals = asArr<string>(o.demandSignals).slice(0, 4)
    if (signals.length) lines.push(`Demand signals: ${signals.join("; ")}`)
    return lines.length ? `▸ Problem\n${clip(lines.join("\n"))}` : ""
  },

  "customer-personas": (c) => {
    const o = (c as any) ?? {}
    const personas = asArr<any>(o.personas)
    if (!personas.length) return ""
    const blocks = personas.slice(0, 4).map((p) => {
      const pains = asArr<string>(p.painPoints).slice(0, 3).join("; ")
      const jtbd  = asArr<string>(p.jobsToBeDone).slice(0, 2).join("; ")
      return `· ${asStr(p.name)}${p.role ? ` (${p.role})` : ""}\n  pains: ${pains}\n  jobs:  ${jtbd}`
    })
    return `▸ Personas\n${clip(blocks.join("\n"))}`
  },

  "jtbd-analysis": (c) => {
    const o = (c as any) ?? {}
    const jobs = asArr<any>(o.jobs)
    if (!jobs.length) return ""
    const blocks = jobs.slice(0, 3).map((j) => {
      const f = j.forces ?? {}
      const fParts = [
        f.push    && `push: ${asStr(f.push)}`,
        f.pull    && `pull: ${asStr(f.pull)}`,
        f.anxiety && `anxiety: ${asStr(f.anxiety)}`,
        f.habit   && `habit: ${asStr(f.habit)}`,
      ].filter(Boolean).join(" · ")
      return `· ${asStr(j.statement)}${fParts ? `\n  ${fParts}` : ""}`
    })
    return `▸ Jobs to be done\n${clip(blocks.join("\n"))}`
  },

  "tam-sam-som": (c) => {
    const o = (c as any) ?? {}
    const parts = [
      o.tam && `TAM $${Number(o.tam).toLocaleString()}`,
      o.sam && `SAM $${Number(o.sam).toLocaleString()}`,
      o.som && `SOM $${Number(o.som).toLocaleString()}`,
    ].filter(Boolean).join(" · ")
    const lines: string[] = []
    if (parts) lines.push(parts)
    if (o.cagrPct !== undefined) lines.push(`CAGR: ${o.cagrPct}%`)
    if (o.reasoning) lines.push(`Reasoning: ${asStr(o.reasoning)}`)
    return lines.length ? `▸ Market sizing\n${clip(lines.join("\n"))}` : ""
  },

  "why-now": (c) => {
    const o = (c as any) ?? {}
    const lines: string[] = []
    if (o.thesis) lines.push(`Thesis: ${asStr(o.thesis)}`)
    const triggers = asArr<any>(o.triggers).slice(0, 4)
    if (triggers.length) {
      lines.push("Triggers:")
      for (const t of triggers) lines.push(`  · ${asStr(t.label ?? t)}`)
    }
    return lines.length ? `▸ Why now\n${clip(lines.join("\n"))}` : ""
  },

  "competitive-landscape": (c) => {
    const o = (c as any) ?? {}
    const comps = asArr<any>(o.competitors)
    if (!comps.length) return ""
    const blocks = comps.slice(0, 8).map((x) => {
      const s = asArr<string>(x.strengths).slice(0, 2).join(", ")
      const w = asArr<string>(x.weaknesses).slice(0, 2).join(", ")
      const pos = x.position ? ` [${asStr(x.position)}]` : ""
      return `· ${asStr(x.name)}${pos} — ${s ? `S: ${s}` : ""}${s && w ? " | " : ""}${w ? `W: ${w}` : ""}`
    })
    const ws = asArr<string>(o.whitespace).slice(0, 4)
    const wsLine = ws.length ? `\nWhitespace: ${ws.join("; ")}` : ""
    return `▸ Competitive landscape\n${clip(blocks.join("\n") + wsLine, 900)}`
  },

  "willingness-to-pay": (c) => {
    const o = (c as any) ?? {}
    const lines: string[] = []
    if (o.optimalPrice !== undefined) lines.push(`Optimal price: $${o.optimalPrice}/mo`)
    if (o.range) {
      const r = o.range
      const lower = r.lower ?? r.min
      const upper = r.upper ?? r.max
      if (lower !== undefined || upper !== undefined) lines.push(`Range: $${lower ?? "?"}–$${upper ?? "?"}`)
    }
    const tiers = asArr<any>(o.tiers).slice(0, 4)
    if (tiers.length) {
      lines.push("Tiers:")
      for (const t of tiers) lines.push(`  · ${asStr(t.name)} — $${t.price}${t.cap ? ` (${asStr(t.cap)})` : ""}`)
    }
    return lines.length ? `▸ Willingness to pay\n${clip(lines.join("\n"))}` : ""
  },

  "unit-economics": (c) => {
    const o = (c as any) ?? {}
    const parts = [
      o.cac           && `CAC $${o.cac}`,
      o.ltv           && `LTV $${o.ltv}`,
      o.paybackMonths && `payback ${o.paybackMonths}mo`,
      o.grossMargin   && `gross margin ${o.grossMargin}%`,
    ].filter(Boolean).join(" · ")
    const lines: string[] = []
    if (parts) lines.push(parts)
    if (o.reasoning) lines.push(`Reasoning: ${asStr(o.reasoning)}`)
    return lines.length ? `▸ Unit economics\n${clip(lines.join("\n"))}` : ""
  },

  "distribution-channels": (c) => {
    const o = (c as any) ?? {}
    const channels = asArr<any>(o.channels)
    if (!channels.length) return ""
    const blocks = channels.slice(0, 5).map((ch) => {
      const cac = ch.cac !== undefined ? ` (CAC $${ch.cac})` : ""
      const viab = ch.viability ? ` [${asStr(ch.viability)}]` : ""
      return `· ${asStr(ch.channel)}${cac}${viab}${ch.reasoning ? ` — ${asStr(ch.reasoning).slice(0, 120)}` : ""}`
    })
    const primary = o.primaryChannel ? `\nPrimary: ${asStr(o.primaryChannel)}` : ""
    return `▸ Distribution channels\n${clip(blocks.join("\n") + primary, 700)}`
  },

  "risk-register": (c) => {
    const o = (c as any) ?? {}
    const risks = asArr<any>(o.risks)
    if (!risks.length) return ""
    const blocks = risks.slice(0, 8).map((r) => {
      const sev = r.severity ?? "?"
      const cat = r.category ? `[${asStr(r.category)}] ` : ""
      const mit = r.mitigation ? ` → ${asStr(r.mitigation)}` : ""
      return `· (${sev}) ${cat}${asStr(r.description)}${mit}`
    })
    return `▸ Risks\n${clip(blocks.join("\n"), 900)}`
  },

  "validation-experiments": (c) => {
    const o = (c as any) ?? {}
    const exps = asArr<any>(o.experiments)
    if (!exps.length) return ""
    const blocks = exps.slice(0, 5).map((e) => {
      const meta = [
        e.runtimeDays  && `${e.runtimeDays}d`,
        e.costEstimate && `$${e.costEstimate}`,
      ].filter(Boolean).join(" · ")
      return `· ${asStr(e.name)}${meta ? ` (${meta})` : ""}${e.hypothesis ? ` — H: ${asStr(e.hypothesis)}` : ""}${e.successMetric ? ` | measure: ${asStr(e.successMetric)}` : ""}`
    })
    return `▸ Validation experiments\n${clip(blocks.join("\n"), 700)}`
  },

  "legal-regulatory": (c) => {
    const o = (c as any) ?? {}
    const industries = asArr<string>(o.industries)
    const disclaimers = asArr<string>(o.disclaimers).slice(0, 3)
    const lines: string[] = []
    if (industries.length) lines.push(`Industries: ${industries.join(", ")}`)
    if (disclaimers.length) {
      lines.push("Required disclaimers:")
      for (const d of disclaimers) lines.push(`  · ${d}`)
    }
    return lines.length ? `▸ Legal & regulatory\n${clip(lines.join("\n"))}` : ""
  },

  "tech-stack-lockin": (c) => {
    const o = (c as any) ?? {}
    const risks = asArr<any>(o.lockins).slice(0, 4)
    if (!risks.length) return ""
    const blocks = risks.map((r) => `· ${asStr(r.vendor)} — ${asStr(r.reason)}${r.severity ? ` [${asStr(r.severity)}]` : ""}`)
    return `▸ Tech-stack lock-in\n${clip(blocks.join("\n"))}`
  },

  "switching-costs": (c) => {
    const o = (c as any) ?? {}
    const items = asArr<any>(o.costs).slice(0, 4)
    if (!items.length) return ""
    const blocks = items.map((x) => `· ${asStr(x.type)} — ${asStr(x.description)}${x.severity ? ` [${asStr(x.severity)}]` : ""}`)
    return `▸ Switching costs\n${clip(blocks.join("\n"))}`
  },

  "founder-market-fit": (c) => {
    const o = (c as any) ?? {}
    const lines: string[] = []
    if (o.score !== undefined) lines.push(`FMF score: ${o.score}/100`)
    if (o.strengths)  lines.push(`Strengths: ${asArr<string>(o.strengths).slice(0, 3).join("; ")}`)
    if (o.gaps)       lines.push(`Gaps: ${asArr<string>(o.gaps).slice(0, 3).join("; ")}`)
    return lines.length ? `▸ Founder–market fit\n${clip(lines.join("\n"))}` : ""
  },

  "executive-summary": (c) => {
    const o = (c as any) ?? {}
    const text = asStr(o.summary ?? o.text ?? o.narrative)
    return text ? `▸ Executive summary\n${clip(text, 800)}` : ""
  },

  "swot": (c) => {
    const o = (c as any) ?? {}
    const parts = [
      o.strengths     && `S: ${asArr<string>(o.strengths).slice(0, 3).join("; ")}`,
      o.weaknesses    && `W: ${asArr<string>(o.weaknesses).slice(0, 3).join("; ")}`,
      o.opportunities && `O: ${asArr<string>(o.opportunities).slice(0, 3).join("; ")}`,
      o.threats       && `T: ${asArr<string>(o.threats).slice(0, 3).join("; ")}`,
    ].filter(Boolean)
    return parts.length ? `▸ SWOT\n${clip(parts.join("\n"))}` : ""
  },

  "porters-five-forces": (c) => {
    const o = (c as any) ?? {}
    const forces = asArr<any>(o.forces).slice(0, 5)
    if (!forces.length) return ""
    const blocks = forces.map((f) => `· ${asStr(f.force)}: ${asStr(f.intensity)}${f.reasoning ? ` — ${asStr(f.reasoning).slice(0, 100)}` : ""}`)
    return `▸ Porter's five forces\n${clip(blocks.join("\n"), 700)}`
  },

  "business-model-canvas": (c) => {
    const o = (c as any) ?? {}
    const lines: string[] = []
    if (o.valuePropositions)  lines.push(`Value props: ${asArr<string>(o.valuePropositions).slice(0, 3).join("; ")}`)
    if (o.customerSegments)   lines.push(`Segments: ${asArr<string>(o.customerSegments).slice(0, 3).join("; ")}`)
    if (o.revenueStreams)     lines.push(`Revenue: ${asArr<string>(o.revenueStreams).slice(0, 3).join("; ")}`)
    if (o.keyActivities)      lines.push(`Key activities: ${asArr<string>(o.keyActivities).slice(0, 3).join("; ")}`)
    return lines.length ? `▸ Business model canvas\n${clip(lines.join("\n"), 600)}` : ""
  },

  "pmf-score": (c) => {
    const o = (c as any) ?? {}
    const score = asNum(o.score)
    const lines: string[] = []
    if (score !== null) lines.push(`PMF score: ${score}/100`)
    if (o.reasoning) lines.push(`Reasoning: ${asStr(o.reasoning).slice(0, 300)}`)
    return lines.length ? `▸ PMF score\n${clip(lines.join("\n"))}` : ""
  },

  // ── Upgrade-kind sections (Idea.kind="upgrade") ─────────────────────
  "upgrade-snapshot": (c) => {
    const o = (c as any) ?? {}
    const lines: string[] = []
    if (o.productOneLiner) lines.push(`Product: ${asStr(o.productOneLiner)}`)
    if (o.primaryUseCase)  lines.push(`Primary use case: ${asStr(o.primaryUseCase)}`)
    if (o.userTypes)       lines.push(`User types: ${asArr<string>(o.userTypes).join(", ")}`)
    if (o.scaleHint)       lines.push(`Scale: ${asStr(o.scaleHint)}`)
    const stack = asArr<any>(o.stack).slice(0, 8)
    if (stack.length) {
      lines.push("Stack:")
      for (const s of stack) lines.push(`  · ${asStr(s.layer)}: ${asStr(s.name)}${s.versionGuess ? ` ${s.versionGuess}` : ""}`)
    }
    return lines.length ? `▸ Current product (U.1)\n${clip(lines.join("\n"), 700)}` : ""
  },

  "upgrade-positioning": (c) => {
    const o = (c as any) ?? {}
    const lines: string[] = []
    if (o.taxonomy)          lines.push(`Positioning: ${asStr(o.taxonomy)}`)
    if (o.currentSegment)    lines.push(`Current segment: ${asStr(o.currentSegment)}`)
    if (o.threats)           lines.push(`Threats: ${asArr<string>(o.threats).slice(0, 3).join("; ")}`)
    if (o.defensibility)     lines.push(`Defensibility: ${asStr(o.defensibility)}`)
    return lines.length ? `▸ Positioning today (U.2)\n${clip(lines.join("\n"))}` : ""
  },

  "upgrade-tech-debt": (c) => {
    const o = (c as any) ?? {}
    const items = asArr<any>(o.debtItems)
    if (!items.length) return ""
    const blocks = items.slice(0, 6).map((d) => {
      const v2 = d.blocksV2 ? " [BLOCKS V2]" : ""
      return `· ${asStr(d.title)} [${asStr(d.severity)}]${v2}${d.fix ? ` — fix: ${asStr(d.fix).slice(0, 120)}` : ""}`
    })
    return `▸ Tech debt (U.3)\n${clip(blocks.join("\n"), 800)}`
  },

  "upgrade-opportunity": (c) => {
    const o = (c as any) ?? {}
    const ranked = asArr<string>(o.rankedTopThree)
    const lines: string[] = []
    if (o.opportunityNarrative) lines.push(asStr(o.opportunityNarrative).slice(0, 300))
    if (ranked.length) lines.push(`Ranked top: ${ranked.join(" → ")}`)
    const opps = asArr<any>(o.opportunities).slice(0, 5)
    if (opps.length) {
      lines.push("")
      for (const op of opps) {
        const meta = [op.bucket, op.effort && `${op.effort} effort`, op.impact && `${op.impact} impact`].filter(Boolean).join(", ")
        lines.push(`  · ${asStr(op.title)}${meta ? ` [${meta}]` : ""}`)
      }
    }
    const dnp = asArr<any>(o.doNotPursue).slice(0, 3)
    if (dnp.length) {
      lines.push("")
      lines.push("Do NOT pursue:")
      for (const x of dnp) lines.push(`  · ${asStr(x.title)} — ${asStr(x.reason).slice(0, 100)}`)
    }
    return lines.length ? `▸ Opportunity matrix (U.4)\n${clip(lines.join("\n"), 1000)}` : ""
  },

  "upgrade-verdict": (c) => {
    const o = (c as any) ?? {}
    const lines: string[] = []
    if (o.verdict) lines.push(`Upgrade verdict: ${asStr(o.verdict)}${o.score ? ` (${o.score}/100)` : ""}`)
    if (o.blurb)   lines.push(asStr(o.blurb).slice(0, 400))
    if (o.topThreeV2Priorities) lines.push(`Top 3 v2 priorities: ${asArr<string>(o.topThreeV2Priorities).slice(0, 3).join("; ")}`)
    if (o.recommendedNextActionThisWeek) lines.push(`This week: ${asStr(o.recommendedNextActionThisWeek)}`)
    return lines.length ? `▸ Upgrade verdict (U.5)\n${clip(lines.join("\n"), 800)}` : ""
  },
}

// ── Public formatter ────────────────────────────────────────────────────

/**
 * Emit a deep validation briefing for injection into a generator's system
 * prompt. Reads `ctx.sections` (live content per sectionKey) where present;
 * falls back to the snapshot formatter when sections aren't loaded
 * (grandfathered projects).
 *
 * Returns "" when there's nothing to inject — caller should check before
 * adding the leading `\n\n` separator.
 */
export function formatProjectValidationForPrompt(
  ctx: ProjectValidationContext | null | undefined,
): string {
  if (!ctx || !ctx.hasValidation) return ""

  // Grandfathered case — no live sections, but the frozen snapshot exists.
  // Fall back to the shallow formatter so we don't break legacy generators.
  if (!ctx.idea || Object.keys(ctx.sections).length === 0) {
    return ctx.snapshot ? formatValidationContextForPrompt(ctx.snapshot) : ""
  }

  const isUpgrade = ctx.idea.kind === "upgrade"
  const header: string[] = [
    "═══════════════════════════════════════════════════════════════",
    `VALIDATION CONTEXT (${isUpgrade ? "upgrade-kind" : "greenfield"} idea — frozen at promote time)`,
    "═══════════════════════════════════════════════════════════════",
    "",
    "Every recommendation below is grounded in a real validation run.",
    "When the founder's intake and these findings disagree, the FINDINGS",
    "win — they are what the market told us, not what we hoped.",
    "",
  ]

  // Idea identity + verdict line — anchors every downstream decision.
  if (ctx.idea.title) header.push(`Idea: ${ctx.idea.title}`)
  if (ctx.idea.verdict) {
    const score = ctx.idea.verdictScore !== null ? ` (score ${ctx.idea.verdictScore}/100)` : ""
    header.push(`Verdict: ${ctx.idea.verdict}${score}`)
  }
  if (ctx.idea.verdictBlurb) header.push(`Verdict reasoning: ${clip(ctx.idea.verdictBlurb, 500)}`)
  header.push("")

  // The founder's own words and intake answers. They were loaded but never
  // rendered, so every stage saw the market's findings and not what the
  // founder actually asked for — features, market, budget, timeline.
  if (ctx.idea.rawInput?.trim()) {
    header.push("FOUNDER'S OWN DESCRIPTION (what they asked for — plan every capability it names):")
    header.push(clip(ctx.idea.rawInput.trim(), 2500), "")
  }
  const intake = intakeLines(ctx.idea.intakeAnswers)
  if (intake.length) header.push("FOUNDER'S INTAKE ANSWERS:", ...intake.map(l => `  · ${l}`), "")

  // ── Section blocks ───────────────────────────────────────────────
  //
  // Render in a deliberate order — problem first, then customers, then
  // market, then competition, then economics, then risks/experiments,
  // then synthesis. Generators benefit from this consistent narrative
  // flow far more than alphabetical or phase-numeric ordering.
  const renderOrder = isUpgrade
    ? [
        "upgrade-snapshot",
        "upgrade-positioning",
        "upgrade-tech-debt",
        "upgrade-opportunity",
        "upgrade-verdict",
      ]
    : [
        "problem-validation",
        "customer-personas",
        "jtbd-analysis",
        "founder-market-fit",
        "tam-sam-som",
        "why-now",
        "competitive-landscape",
        "switching-costs",
        "willingness-to-pay",
        "unit-economics",
        "distribution-channels",
        "legal-regulatory",
        "tech-stack-lockin",
        "risk-register",
        "validation-experiments",
        "swot",
        "porters-five-forces",
        "business-model-canvas",
        "pmf-score",
        "executive-summary",
      ]

  const blocks: string[] = []
  for (const key of renderOrder) {
    const fmt = formatters[key]
    const content = ctx.sections[key]
    if (!fmt || content === undefined) continue
    const block = fmt(content)
    if (block) blocks.push(block)
  }

  if (blocks.length === 0) {
    // We had sections in the map but none of them matched the formatter
    // registry (unusual — would mean every section is custom). Fall back
    // to the snapshot formatter so we still inject SOMETHING.
    return ctx.snapshot ? formatValidationContextForPrompt(ctx.snapshot) : ""
  }

  const footer = [
    "",
    "═══════════════════════════════════════════════════════════════",
    "END VALIDATION CONTEXT",
    "═══════════════════════════════════════════════════════════════",
  ]

  return [...header, ...blocks, ...footer].join("\n")
}
