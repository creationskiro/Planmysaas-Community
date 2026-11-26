/**
 * Section definition framework
 * ───────────────────────────────────────────────────────────────────────────
 * Every section in the validation report is described by one `SectionDef`
 * object that the orchestrator + generator + UI all read from. This lets us
 * add/remove sections without touching the pipeline code.
 *
 * Spec: docs/idea-validation/02-SECTION-CATALOG.md
 */

import type {
  IdeaStatus,
  IntakeAnswers,
  ReportTier,
  UpgradeIntakeAnswers,
} from "../types"

/**
 * Inputs passed to every section's prompt builder. Includes the idea + intake
 * + outputs from any sections this one depends on.
 *
 * For kind="upgrade" runs the orchestrator passes the empty {} greenfield
 * intake AND a populated `upgradeIntake` blob. Upgrade sections (U.1–U.5)
 * read from `upgradeIntake`; greenfield sections ignore it.
 */
export interface SectionGenerationContext {
  ideaId: string
  rawInput: string
  intake: IntakeAnswers
  /** Populated only when tier === "upgrade-quick". */
  upgradeIntake?: UpgradeIntakeAnswers
  /** Outputs from sections this one depends on, keyed by sectionKey. */
  upstream: Record<string, unknown>
  /** Tier we're generating for — affects depth of prompts. */
  tier: ReportTier
  /**
   * Deterministic-tool data fetched BEFORE buildPrompt by the section's
   * optional `prefetch()` method. Sections that need real evidence in their
   * AI reasoning (HN posts, Reddit threads, USPTO marks, Wayback snapshots)
   * read from here. Empty object when the section doesn't implement prefetch.
   */
  prefetched: Record<string, unknown>
}

/**
 * Result returned by a section's `parse` callback. The orchestrator persists
 * this to IdeaSection.content and emits an SSE event.
 */
export interface SectionGenerationResult {
  /** Structured section payload — shape is section-specific. */
  content: unknown
  /** Optional narrative version for export-as-PDF flows. */
  rawText?: string
  /**
   * Arbitrary "I don't have data for X" markers so we can surface low-data
   * confidence in the UI instead of pretending it was a clean run.
   */
  warnings?: string[]
}

/**
 * The single source of truth for one section. The pipeline reads:
 *   1. Dependencies → schedules sections in dependency-respecting groups
 *   2. buildPrompt → produces the system + user prompt to send to Claude
 *   3. parse → turns Claude's raw text into structured content + extracts
 *      citations (which the generator persists to IdeaSource)
 */
export interface SectionDef {
  /** Stable kebab-case identifier — also the IdeaSection.sectionKey. */
  key: string
  /** Human-readable name for UI. */
  label: string
  /** 1-5 — phase grouping for the report. */
  phase: number
  /** Shown in which tier(s). Quick = light, Full = deep. */
  tiers: ReportTier[]
  /**
   * Other section keys this section reads from. Orchestrator schedules so
   * dependencies complete first. Empty array = independent (Group A).
   */
  dependencies: string[]
  /**
   * Optional pre-prompt deterministic-tool fetch — runs BEFORE buildPrompt.
   * Use to call validateUrl / searchHN / searchReddit / searchTrademarks
   * etc. so the AI sees real evidence rather than hallucinating it.
   *
   * Contract:
   *   • Receives the SAME context buildPrompt will get (minus the
   *     prefetched field itself, which is what THIS method populates).
   *   • Returns a record that gets attached to ctx.prefetched for
   *     buildPrompt to read.
   *   • MUST be tolerant of network failures — never throw; return what
   *     you could fetch + omit what failed.
   *
   * Generator behaviour on prefetch exceptions:
   *   • Caught + logged as a warning.
   *   • ctx.prefetched stays an empty object — buildPrompt falls back to
   *     web_search-only mode.
   *   • Section still runs.
   */
  prefetch?(ctx: Omit<SectionGenerationContext, "prefetched">): Promise<Record<string, unknown>>
  /**
   * Build the prompt sent to Claude. Has access to the idea, intake, and
   * any upstream sections' outputs.
   */
  buildPrompt(ctx: SectionGenerationContext): {
    systemPrompt: string
    userPrompt: string
    /** Whether this section needs Claude's web_search (defaults true for fact-heavy sections). */
    webSearch?: boolean
    /** Cap on web searches; default 5. Tighter for cost-sensitive sections. */
    webSearchMaxUses?: number
    /** Token budget; default 8000. */
    maxTokens?: number
    /** Temperature; default 0.4 for factual, 0.7 for narrative. */
    temperature?: number
    /**
     * Per-section abort timeout in ms. Default in generator is 120_000.
     * Override for sections that use web_search heavily — each search
     * round-trip can take 15-30s, so a section with 4-6 searches plus
     * synthesis often needs 180-240s. Without an override, web_search-
     * heavy sections silently abort at 2 min and ship as "failed" with
     * the unhelpful "This operation was aborted" message.
     */
    timeoutMs?: number
  }
  /**
   * Parse Claude's raw text response into structured content.
   * Throws if response is unrecoverably malformed — orchestrator will retry.
   */
  parse(rawResponse: string): SectionGenerationResult
  /**
   * Optional post-parse enrichment — runs AFTER `parse()` succeeds and BEFORE
   * the content is persisted. Use to hit deterministic external tools
   * (validateUrl, searchTrademarks, enrichCompetitorUrls, etc.) and decorate
   * the parsed content with structured liveness / availability data.
   *
   * Contract:
   *   • Receives the parsed `content` from `parse()`.
   *   • Returns the same shape (possibly augmented with new fields).
   *   • MUST be tolerant of network failures — never throw; on partial failure
   *     return the original content (or as much as could be enriched).
   *
   * Generator behaviour on enrich exceptions:
   *   • Caught + logged as a warning.
   *   • Original content (unmodified) is persisted.
   *   • Section still completes successfully.
   *
   * Why optional method (not always-async parse): the vast majority of
   * sections are pure synthesis with no deterministic-tool needs. Forcing
   * every section to be async would add overhead for zero value. Sections
   * that DO need enrichment opt in via this method.
   */
  enrich?(content: unknown): Promise<{ content: unknown; warnings?: string[] }>
  /**
   * Per-section budget cap. If we'd exceed this, the orchestrator skips it
   * (after logging) rather than running away on cost.
   * Default: 30k tokens (~$0.50 worst case).
   */
  maxBudgetTokens?: number
}

/**
 * Lifecycle states for a single section during generation. Mirrors
 * IdeaSection.status enum.
 */
export type SectionStatus =
  | "pending"     // queued, not yet running
  | "running"     // generation in flight
  | "complete"    // success
  | "failed"      // hard fail after retries
  | "skipped"     // intentionally skipped (e.g., wrong tier, budget cap)

/**
 * In-memory snapshot of generation state — used by the orchestrator AND the
 * SSE handler to compute deltas. Each section's row in IdeaSection mirrors
 * this once persisted.
 */
export interface SectionRunState {
  key: string
  phase: number
  tier: ReportTier
  status: SectionStatus
  qualityScore: number | null
  startedAt: string | null     // ISO
  completedAt: string | null   // ISO
  errorMsg: string | null
}

/**
 * Top-level idea generation state. The orchestrator updates the Idea row
 * (status + verdict fields) once all sections finish.
 */
export type IdeaPipelineStatus = Extract<
  IdeaStatus,
  | "quick_running"
  | "quick_done"
  | "full_running"
  | "full_done"
  | "upgrade_running"
  | "upgrade_done"
>

/**
 * Convenience helper: get only the sections valid for a given tier.
 * Used by the orchestrator to pick the section set per run.
 */
export function sectionsForTier(
  defs: SectionDef[],
  tier: ReportTier,
): SectionDef[] {
  return defs.filter((d) => d.tiers.includes(tier))
}

/**
 * Topological grouping: returns sections in dependency-respecting parallel
 * groups. Each inner array can run concurrently; groups must run in order.
 *
 * Throws on cycles (which would be a programmer error in section defs).
 */
export function buildExecutionGroups(defs: SectionDef[]): SectionDef[][] {
  const remaining = new Map(defs.map((d) => [d.key, d]))
  const groups: SectionDef[][] = []
  const placed = new Set<string>()

  while (remaining.size > 0) {
    const group: SectionDef[] = []
    for (const def of remaining.values()) {
      const deps = def.dependencies.filter((depKey) =>
        // Only count deps that exist in this run's set. Missing deps =
        // section is generating without that input (allowed for tier
        // mismatches: e.g., quick verdict doesn't depend on full sections).
        defs.some((d) => d.key === depKey),
      )
      if (deps.every((depKey) => placed.has(depKey))) {
        group.push(def)
      }
    }
    if (group.length === 0) {
      // Nothing made progress — must be a cycle.
      throw new Error(
        `Section dependency cycle detected. Remaining: ${[...remaining.keys()].join(", ")}`,
      )
    }
    for (const def of group) {
      placed.add(def.key)
      remaining.delete(def.key)
    }
    groups.push(group)
  }

  return groups
}
