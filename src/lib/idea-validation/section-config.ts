/**
 * Per-section overrides for model + web_search behaviour.
 * ───────────────────────────────────────────────────────────────────────────
 * Phase G.2 + G.3 (2026-05-18). The default for every section is:
 *   - Model: Sonnet 4.6 (or Haiku 4.5 for upgrade-quick tier per tier router)
 *   - webSearch: whatever the section's buildPrompt() returned
 *
 * This file is the SECTION-LEVEL override layer. For sections where the
 * default is wrong — for example synthesis-only sections that don't need
 * fresh web data, or verdict-class sections that deserve Opus — declare
 * the override here. Generator.ts consults these maps after calling
 * buildPrompt() and adjusts the request before sending to Anthropic.
 *
 * Why centralise here instead of editing each section file:
 *   - Single audit point for "which sections use which model"
 *   - Don't have to touch 11 section files to flip web_search off
 *   - Future per-section knobs (extended thinking, temperature) land here too
 *
 * Cost + time impact (parallel-by-layer baseline ~13 min):
 *   - webSearch off on 11 reasoning sections → saves 3-6 min wall + ~30% $
 *   - Haiku on 4 synthesis sections → saves 1-3 min wall + ~5x $ cut
 *   - Opus on 2 verdict sections → +30s wall but worth it (highest-stakes outputs)
 */

/**
 * Sections where we FORCE webSearch=false regardless of what buildPrompt
 * returns. Picked because they're SYNTHESIS or REASONING, not RESEARCH:
 * the answers come from prior section outputs + general knowledge, not
 * from fresh facts on the web.
 *
 * If you're tempted to add a section here, ask: "does this section need
 * data that might have changed in the last 30 days?" If yes → keep web_search.
 * If no → safe to disable.
 */
export const SECTIONS_WITHOUT_WEB_SEARCH: ReadonlySet<string> = new Set([
  // Synthesis from prior sections — no external data needed
  "jtbd-analysis",
  "customer-personas",
  "founder-market-fit",
  "switching-costs",
  "risk-register",
  "executive-summary",
  "roast",
  // Methodology / framework sections — no fresh data
  "customer-interview-plan",
  "validation-experiments",
  // Stable-knowledge sections — patterns don't change quarter-to-quarter
  "founder-side-legal",
  "talent-hiring",
  "tech-stack-lockin",
  "unit-economics",
  // Verdict sections — synthesis only
  "quick-verdict",
  "upgrade-verdict",
  // Phase H synthesis sections (2026-05-18) — all are pure recombination
  // of upstream sections, no fresh web data needed.
  "swot",
  "porters-five-forces",
  "business-model-canvas",
  "pmf-score",
  "research-synthesis",
])

/**
 * Per-section model overrides. Keys not in this map use the tier router's
 * default (Sonnet for full, Haiku for upgrade-quick).
 *
 * Use:
 *   - "opus"    → the registry's deep tier — only for verdict-class outputs.
 *   - "haiku"   → the registry's cheap tier, for synthesis or extraction.
 *   - "sonnet"  → the registry's workhorse tier; the default, rarely set.
 *
 * Rationale per section:
 *   - quick-verdict / upgrade-verdict: founders bet months of their life on
 *     this output. Opus's deeper reasoning is worth the $.
 *   - roast: brutal-but-kind tone is well within Haiku's reach.
 *   - executive-summary: synthesizing prior sections into 4 paragraphs.
 *     Haiku handles this format well; saving the Sonnet budget for analysis.
 *   - customer-interview-plan: mostly formatted Mom-Test questions. Haiku.
 *   - brand-naming-check: after the web data is fetched, just narrating
 *     findings — Haiku is plenty.
 */
import { MODELS } from "@/lib/ai/models"

export type SectionModelTag = "haiku" | "sonnet" | "opus"

export const SECTION_MODEL_OVERRIDES: Record<string, SectionModelTag> = {
  // Verdict — most consequential output, founder bets months on it.
  "quick-verdict":           "opus",
  "upgrade-verdict":         "opus",
  // 2026-05-18 revert: user wants top quality on roast + executive-summary.
  // These DO benefit from Sonnet's nuance on critique + narrative synthesis.
  // Trade-off accepted: +60-90s wall-clock vs slightly sharper bite.
  //
  // Kept on Haiku — these are extraction/formatting tasks, not reasoning:
  "customer-interview-plan": "haiku",  // formulaic Mom-Test questions
  "brand-naming-check":      "haiku",  // narrates pre-fetched web data
}

// ── Resolved model ids ────────────────────────────────────────────────────
// Centralised so the env override pattern matches src/lib/idea-validation/generator.ts.
// If those defaults change, update here too (or refactor both to a shared const).

const HAIKU  = process.env["ANTHROPIC_HAIKU_MODEL"]  ?? "claude-haiku-4-5-20251001"
const SONNET = process.env["ANTHROPIC_SONNET_MODEL"] ?? "claude-sonnet-4-6"
// The deep tier, from the one registry that decides how high any call site
// may reach. Defaults to Sonnet 5; set ANTHROPIC_DEEP_MODEL to an Opus id to
// raise every deep site together. Naming an Opus model here is what let the
// verdict sections cost 5x quietly.
const DEEP   = MODELS.anthropic.deep

const TAG_TO_MODEL: Record<SectionModelTag, string> = {
  haiku:  HAIKU,
  sonnet: SONNET,
  opus:   DEEP,
}

/**
 * Returns the model id to use for a given section, honouring SECTION_MODEL_OVERRIDES
 * with fallback to the supplied tier default. Used by generator.ts after
 * buildPrompt() to decide which Anthropic endpoint to call.
 */
export function resolveSectionModel(sectionKey: string, tierDefault: string): string {
  const override = SECTION_MODEL_OVERRIDES[sectionKey]
  if (!override) return tierDefault
  return TAG_TO_MODEL[override]
}

/** True iff the section should have webSearch forcibly disabled. */
export function shouldDisableWebSearch(sectionKey: string): boolean {
  return SECTIONS_WITHOUT_WEB_SEARCH.has(sectionKey)
}

// ── Extended thinking (Phase D, 2026-05-18; updated 2026-07-03) ─────────
//
// Anthropic's extended thinking gives the model a private scratchpad before
// producing the final output. Significantly improves reasoning depth for
// chain-of-thought tasks (risk weighting, hypothesis design, frame
// application).
//
// API format as of Claude 4.x / Sonnet 4.6+:
//   thinking: { type: "adaptive" }   ← model controls its own budget
//   output_config: { effort: "high" } ← request high-effort reasoning
//
// The old format { type: "enabled", budget_tokens: N } is not supported on
// Sonnet 4.6 or Opus 4.7+. Using it causes: "thinking.type.enabled is not
// supported for this model."
export const SECTIONS_WITH_EXTENDED_THINKING: ReadonlySet<string> = new Set([
  // The premium-tier sections (matches PREMIUM_SECTION_KEYS in section-pricing.ts).
  // Phase H (2026-05-18) extended this set with the 4 new synthesis sections.
  "quick-verdict",
  "upgrade-verdict",
  "risk-register",
  "jtbd-analysis",
  "validation-experiments",
  "swot",
  "porters-five-forces",
  "business-model-canvas",
  "pmf-score",
])

export interface ExtendedThinkingConfig {
  type: "adaptive"
}

/**
 * Returns the Anthropic API's `thinking` parameter for a section, or null
 * if extended thinking is off. When non-null, generator.ts also sets
 * `output_config: { effort: "high" }` in the request body.
 */
export function thinkingConfigFor(sectionKey: string): ExtendedThinkingConfig | null {
  if (!SECTIONS_WITH_EXTENDED_THINKING.has(sectionKey)) return null
  return { type: "adaptive" }
}
