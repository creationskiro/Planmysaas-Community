/**
 * Per-section generator
 * ───────────────────────────────────────────────────────────────────────────
 * Runs ONE section's prompt through Claude, parses output, persists to
 * IdeaSection, and extracts citations into IdeaSource. Used by the
 * orchestrator (parallel, per-group) and the SSE handler is a passive
 * observer of the resulting DB rows.
 *
 * Failure modes handled here (per docs/idea-validation/04-GENERATION-STRATEGY.md):
 *   • API 5xx / 429 → retry once with backoff
 *   • JSON parse fail → re-prompt with "fix this JSON" pass via safeParseJSON
 *   • Schema validation fail → throw (orchestrator decides retry semantics)
 *   • Token budget exceeded → mark skipped, no spend
 *   • Wall-clock timeout → caller's responsibility (waitUntil ceiling)
 *
 * Cost discipline: every call writes inputTokens + outputTokens to
 * IdeaSection so the admin dashboard can flag prompts that consistently
 * exceed budget.
 */

import { targetMarketBlock } from "./market"
import { db } from "@/lib/db"
import {
  ANTHROPIC_API_VERSION,
  safeParseJSON,
} from "@/lib/ai/router"
import {
  type SectionDef,
  type SectionGenerationContext,
} from "./sections/types"
import { extractSources, persistSources, checkSourceLivenessAsync } from "./citations"
import { scoreSection, type CriticVerdict } from "./critic"
import type { ReportTier } from "./types"
import { resolveSectionModel, shouldDisableWebSearch, thinkingConfigFor } from "./section-config"
import { isModernClaude } from "@/lib/ai/models"
import { recordAnthropicResponse } from "@/lib/ai/usage"

// Quick Check uses Haiku — faster (~30s vs ~90s per section) and cheaper
// (~3x), perfect for the free 100-credit tier where we want results NOW.
// Full Report uses Sonnet for deeper synthesis where the user is paying
// 1200 credits and a few extra minutes are acceptable for higher quality.
const QUICK_MODEL = process.env.ANTHROPIC_HAIKU_MODEL ?? "claude-haiku-4-5-20251001"
const FULL_MODEL  = process.env.ANTHROPIC_SONNET_MODEL ?? "claude-sonnet-4-6"

function modelForTier(tier: ReportTier): string {
  // Upgrade tier shares Quick's per-section budget profile (5 sections,
  // tight prompts) so we route it through the Haiku-tier model too.
  return tier === "full" ? FULL_MODEL : QUICK_MODEL
}

/**
 * Hard per-call timeout — shorter than the orchestrator's overall budget.
 * If a single section is taking >120s something is wrong (prompt loop,
 * web_search hang, network issue). Better to fail one section + ship the
 * rest than block the entire pipeline.
 */
const PER_SECTION_TIMEOUT_MS = 120_000

/**
 * Result of generating a single section. Used by the orchestrator to decide
 * whether to run dependent sections.
 */
export interface SectionRunResult {
  ok: boolean
  sectionKey: string
  sectionId?: string
  inputTokens?: number
  outputTokens?: number
  contentSnapshot?: unknown        // for verdict prompt synthesis
  errorMsg?: string
  warnings?: string[]
  /** Critic verdict — null if critic skipped (Quick tier / cross-cutting) or failed. */
  critic?: CriticVerdict | null
  /** Prior retries before THIS run started — orchestrator uses to decide further retry. */
  priorRetries?: number
}

/**
 * Update a section row's status. Centralised so the orchestrator AND the
 * generator both go through the same write path — avoids drift.
 */
type SectionUpdatePatch = {
  status?: string
  content?: object | null            // JSON column accepts plain objects
  rawText?: string | null
  qualityScore?: number | null
  criticNotes?: string | null
  inputTokens?: number | null
  outputTokens?: number | null
  modelUsed?: string | null
  startedAt?: Date | null
  completedAt?: Date | null
  errorMsg?: string | null
  retries?: { increment: number }
}

async function updateSection(
  ideaId: string,
  sectionKey: string,
  patch: SectionUpdatePatch,
): Promise<{ id: string }> {
  // Prisma's JSON `content` field requires `InputJsonValue`. Casting via
  // `as never` here because the generator helper deliberately stays generic
  // — concrete shape is enforced upstream by each section's Zod parse.
  return db.ideaSection.update({
    where: { ideaId_sectionKey: { ideaId, sectionKey } },
    data: patch as never,
    select: { id: true },
  })
}

/**
 * Ensure an IdeaSection row exists for this (idea, section) — orchestrator
 * pre-creates them at "pending" so the SSE handler has rows to poll.
 */
export async function upsertPendingSections(
  ideaId: string,
  sectionDefs: SectionDef[],
  tier: ReportTier,
): Promise<void> {
  await Promise.all(
    sectionDefs.map((def) =>
      db.ideaSection.upsert({
        where: { ideaId_sectionKey: { ideaId, sectionKey: def.key } },
        create: {
          ideaId,
          sectionKey: def.key,
          phase: def.phase,
          tier,
          status: "pending",
        },
        update: {
          // On re-run: reset state but keep the row id stable (so source
          // foreign keys remain valid; persistSources skips duplicates).
          status: "pending",
          content: null as unknown as never,                      // Prisma JSON
          rawText: null,
          qualityScore: null,
          criticNotes: null,
          inputTokens: null,
          outputTokens: null,
          modelUsed: null,
          startedAt: null,
          completedAt: null,
          errorMsg: null,
        },
      }),
    ),
  )
}

/**
 * The Anthropic call itself. We don't use the existing `callAnthropic` from
 * src/lib/ai/router.ts because we need the raw input/output token counts
 * separately (router only returns the sum). This is a thin variant.
 */
async function callClaude(args: {
  systemPrompt: string
  userPrompt: string
  webSearch?: boolean
  webSearchMaxUses?: number
  maxTokens?: number
  temperature?: number
  /** Per-call timeout override (default 120s). Web-search-heavy sections
   *  set this higher because each web_search round-trip is 15-30s. */
  timeoutMs?: number
  /** Anthropic extended-thinking config (Phase D — 2026-05-18). Gives the
   *  model a private reasoning scratchpad before producing output. Enables
   *  significantly deeper reasoning for premium sections. Pass `null`
   *  (default) to disable. When set, generator also adds output_config. */
  thinking?: { type: "adaptive" } | null
  /** Model to use — picked by orchestrator based on tier. */
  model: string
}): Promise<{
  text: string
  inputTokens: number
  outputTokens: number
  model: string
}> {
  const apiKey = process.env.ANTHROPIC_API_KEY
  if (!apiKey) {
    throw new Error("ANTHROPIC_API_KEY missing — cannot generate sections.")
  }

  const baseMaxTokens = args.maxTokens ?? 8_000
  // With adaptive thinking the model uses a private scratchpad before output.
  // That scratchpad counts against max_tokens, so we need headroom for both
  // thinking tokens AND the actual JSON response. 16k extra is conservative
  // but prevents the model from running out of tokens mid-response.
  const effectiveMaxTokens = args.thinking
    ? Math.max(baseMaxTokens + 16_000, 24_000)
    : baseMaxTokens

  const body: Record<string, unknown> = {
    model: args.model,
    max_tokens: effectiveMaxTokens,
    system: args.systemPrompt,
    messages: [{ role: "user", content: args.userPrompt }],
  }
  // Modern Claude (Opus/Sonnet 5, Opus 4.7/4.8) rejects a custom temperature
  // (400); classic models still take one. Thinking models want temperature
  // unset/1 anyway.
  if (!isModernClaude(args.model) && !args.thinking) body.temperature = args.temperature ?? 0.4

  if (args.thinking) {
    // New API format (Claude 4.x / Sonnet 4.6+):
    //   thinking: { type: "adaptive" } — model controls scratchpad budget
    //   output_config: { effort: "high" } — request deep reasoning
    // Old format { type: "enabled", budget_tokens: N } is rejected with:
    // "thinking.type.enabled is not supported for this model."
    body.thinking = args.thinking
    body.output_config = { effort: "high" }
  }

  if (args.webSearch) {
    body.tools = [
      {
        type: isModernClaude(args.model) ? "web_search_20260209" : "web_search_20250305",
        name: "web_search",
        max_uses: args.webSearchMaxUses ?? 5,
      },
    ]
  }

  const controller = new AbortController()
  // 2026-05-18 (Phase A.4): smart timeout selection. Without this, web-
  // search-heavy sections (legal-regulatory, competitive-landscape, etc.)
  // silently abort at 2 min mid-search and ship as `failed` with the
  // unhelpful "This operation was aborted" message.
  //
  // Precedence:
  //   1. explicit args.timeoutMs (section opts in to a custom budget)
  //   2. for web_search sections: 35s per allowed search + 60s synthesis
  //      padding, floored at 120s (so we never go BELOW the default).
  //      6 searches × 35s + 60s = 270s, comfortably above worst-case.
  //   3. default 120s (sections without web_search are pure synthesis
  //      and finish in 10-40s).
  // Extended-thinking sections need MUCH longer budgets — a 16k thinking
  // pass routinely takes 60-120s on its own, on top of the actual output
  // generation. Without this bump, jtbd-analysis / risk-register / verdict /
  // SWOT / Porter's / BMC / PMF all time out at 120s every run.
  // 2026-05-24 (post live verify hit on jtbd-analysis).
  const thinkingExtraMs = args.thinking ? 180_000 : 0
  const sectionTimeoutMs = args.timeoutMs
    ?? (args.webSearch
      ? Math.max(PER_SECTION_TIMEOUT_MS, (args.webSearchMaxUses ?? 5) * 35_000 + 60_000) + thinkingExtraMs
      : PER_SECTION_TIMEOUT_MS + thinkingExtraMs)
  const timer = setTimeout(() => controller.abort(), sectionTimeoutMs)

  // ── API call with retry-on-transient (2026-05-25) ────────────────────
  //
  // Anthropic occasionally returns 429 (rate limit) or 5xx (server blip) on
  // healthy requests — especially under concurrent load when 8 parallel
  // sections in a layer all fire simultaneously. Before, ONE blip = the
  // section gets marked failed → user clicks Continue → API charged again
  // for the retry. Now we retry transient errors inside the call itself,
  // with exponential backoff, so the user's run doesn't fail for a network
  // hiccup.
  //
  // Retry policy:
  //   • 429 / 5xx → backoff 1s → 3s → 7s and retry (up to 3 attempts total)
  //   • 4xx (except 429) → no retry, throw immediately (real client error)
  //   • Network/abort → no retry, throw immediately (timeout is a real fail)
  // Wall-clock budget: backoff sums to ~11s worst case, well under the
  // section's 120-300s timeout.
  const TRANSIENT_RETRY_DELAYS_MS = [1_000, 3_000, 7_000]
  let res!: Response
  let lastErrText = ""
  try {
    for (let attempt = 0; attempt <= TRANSIENT_RETRY_DELAYS_MS.length; attempt++) {
      res = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: {
          "x-api-key": apiKey,
          "anthropic-version": ANTHROPIC_API_VERSION,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
        signal: controller.signal,
      })
      if (res.ok) break
      const isTransient = res.status === 429 || (res.status >= 500 && res.status < 600)
      if (!isTransient || attempt === TRANSIENT_RETRY_DELAYS_MS.length) break
      // Eat the response body so the connection releases cleanly before retry.
      lastErrText = await res.text().catch(() => "")
      const delay = TRANSIENT_RETRY_DELAYS_MS[attempt]
      console.warn(
        `[idea-validation] Anthropic ${res.status} (attempt ${attempt + 1}/${TRANSIENT_RETRY_DELAYS_MS.length + 1}) — retrying in ${delay}ms`,
      )
      await new Promise((r) => setTimeout(r, delay))
    }
  } finally {
    clearTimeout(timer)
  }

  if (!res.ok) {
    const errText = lastErrText || (await res.text().catch(() => ""))
    throw new Error(
      `Anthropic ${res.status}: ${errText.slice(0, 300)}`,
    )
  }

  const data = await res.json()
  recordAnthropicResponse(data, { model: args.model, purpose: "section" })
  let text = ""
  for (const block of data.content ?? []) {
    if (block.type === "text") text += block.text
  }

  return {
    text,
    inputTokens: data.usage?.input_tokens ?? 0,
    outputTokens: data.usage?.output_tokens ?? 0,
    model: data.model ?? args.model,
  }
}

/**
 * Run one section end-to-end. Caller (orchestrator) ensures the IdeaSection
 * row already exists at status "pending" (via upsertPendingSections).
 *
 * Returns ok=false on irrecoverable errors so the orchestrator can decide
 * whether dependent sections should still run.
 */
export async function runSection(
  def: SectionDef,
  ctx: SectionGenerationContext,
): Promise<SectionRunResult> {
  const startedAt = new Date()
  // Phase G.2 + G.3 (2026-05-18): tier-default model first, then per-section
  // override if section-config.ts has one (e.g., Opus for verdicts, Haiku
  // for synthesis sections like roast / executive-summary).
  const tierDefaultModel = modelForTier(ctx.tier)
  const sectionModel = resolveSectionModel(def.key, tierDefaultModel)

  // Mark running — drives the SSE "section is being generated" UI badge.
  await updateSection(ctx.ideaId, def.key, {
    status: "running",
    startedAt,
    modelUsed: sectionModel,
  }).catch(() => null)

  let inputTokens = 0
  let outputTokens = 0
  let claudeText = ""

  try {
    // ── Pre-prompt deterministic-tool fetch (Phase E, 2026-05-24) ────────
    // Sections that need real evidence in their AI reasoning implement
    // `def.prefetch`. Result goes into ctx.prefetched for buildPrompt to
    // read. Failures here are non-fatal — section falls back to
    // web_search-only mode.
    if (!ctx.prefetched) ctx.prefetched = {}
    if (def.prefetch) {
      try {
        const { prefetched: _omit, ...prefetchCtx } = ctx
        const fetched = await def.prefetch(prefetchCtx)
        ctx.prefetched = { ...ctx.prefetched, ...fetched }
      } catch (prefetchErr) {
        const msg = (prefetchErr as Error)?.message ?? "unknown prefetch error"
        console.warn(
          `[idea-validation] ${def.key} prefetch failed (non-fatal):`,
          msg,
        )
      }
    }

    const promptArgs = def.buildPrompt(ctx)

    // Phase G.2: force webSearch off for reasoning-only sections regardless
    // of what buildPrompt returned. The section's prompt is already worded
    // for synthesis-from-upstream; we just stop paying Anthropic for the
    // 30-90s/section of unnecessary search round-trips.
    const effectiveWebSearch = shouldDisableWebSearch(def.key)
      ? false
      : promptArgs.webSearch

    // Phase D: extended thinking on premium reasoning sections (verdicts,
    // risk-register, jtbd, validation-experiments). Anthropic forbids
    // combining `thinking` with `tools` in the same request — if the
    // section asks for web_search AND we want thinking, thinking wins
    // (because the sections we mark thinking-eligible are also in our
    // SECTIONS_WITHOUT_WEB_SEARCH set — see section-config.ts).
    const thinking = thinkingConfigFor(def.key)
    if (thinking && effectiveWebSearch) {
      // Belt-and-braces — should never happen given how SECTIONS_WITH_EXTENDED_THINKING
      // overlaps with SECTIONS_WITHOUT_WEB_SEARCH. Log + drop web_search.
      console.warn(
        `[generator] ${def.key} has thinking + webSearch both set; ` +
        `disabling webSearch (Anthropic does not allow both).`,
      )
    }

    const claude = await callClaude({
      ...promptArgs,
      // The founder's market binds every section (lib/idea-validation/market.ts):
      // money in its currency, its companies and laws — never an Indian or US default.
      systemPrompt: `${promptArgs.systemPrompt}\n\n${targetMarketBlock(ctx.intake)}`,
      webSearch: thinking ? false : effectiveWebSearch,
      thinking,
      model: sectionModel,
    })
    inputTokens = claude.inputTokens
    outputTokens = claude.outputTokens
    claudeText = claude.text

    // Section's own parse can throw on schema/JSON failure. Wrap in
    // safeParseJSON to give it ONE repair pass before giving up.
    let parsed: ReturnType<SectionDef["parse"]>
    try {
      parsed = def.parse(claudeText)
    } catch (firstErr) {
      // Try to repair the JSON via the AI router's `safeParseJSON` helper
      // (it asks Haiku to fix the JSON syntax). If repair succeeds, re-run
      // the section's parse on the cleaned text.
      console.warn(
        `[idea-validation] ${def.key} parse failed on first attempt:`,
        (firstErr as Error)?.message,
      )
      const repairedJson = await safeParseJSON(claudeText, "anthropic").catch(
        () => null,
      )
      if (!repairedJson) throw firstErr
      parsed = def.parse(JSON.stringify(repairedJson))
    }

    // ── Post-parse enrichment (Phase E, 2026-05-24) ─────────────────────
    // Sections that wire deterministic tools (URL liveness, trademark
    // lookups, etc.) implement `def.enrich`. Runs AFTER parse so the AI's
    // structured output is the input + safe fallback. Failures here are
    // non-fatal — original content ships if anything goes wrong.
    if (def.enrich) {
      try {
        const enriched = await def.enrich(parsed.content)
        parsed = {
          content:  enriched.content,
          rawText:  parsed.rawText,
          warnings: [
            ...(parsed.warnings ?? []),
            ...(enriched.warnings ?? []),
          ],
        }
      } catch (enrichErr) {
        const msg = (enrichErr as Error)?.message ?? "unknown enrich error"
        console.warn(
          `[idea-validation] ${def.key} enrich failed (non-fatal):`,
          msg,
        )
        parsed = {
          ...parsed,
          warnings: [
            ...(parsed.warnings ?? []),
            `Enrichment skipped: ${msg}`,
          ],
        }
      }
    }

    // Read prior retries so the orchestrator can enforce its retry budget.
    // We snapshot this BEFORE marking complete so a critic-driven retry
    // doesn't double-count the current run.
    const priorRow = await db.ideaSection.findUnique({
      where:  { ideaId_sectionKey: { ideaId: ctx.ideaId, sectionKey: def.key } },
      select: { retries: true },
    }).catch(() => null)
    const priorRetries = priorRow?.retries ?? 0

    // Persist content + token accounting first.
    const row = await updateSection(ctx.ideaId, def.key, {
      status: "complete",
      content: parsed.content as object,
      rawText: parsed.rawText ?? null,
      inputTokens,
      outputTokens,
      completedAt: new Date(),
      errorMsg: null,
    })

    // Citation extraction is best-effort — failure here doesn't fail the
    // section, since the content is already shipped.
    const sources = extractSources(parsed.content)
    if (sources.length > 0) {
      await persistSources(ctx.ideaId, row.id, sources).catch((e) =>
        console.warn(
          `[idea-validation] ${def.key} citation persist failed:`,
          (e as Error)?.message,
        ),
      )
      // Liveness check fires async — does not block section completion.
      // Errors swallowed (cron will re-check anyway).
      checkSourceLivenessAsync(ctx.ideaId, row.id).catch(() => null)
    }

    // ── Critic pass (Full tier only, non-fatal) ─────────────────────────
    // Score the structured output on 5 axes. Persist to qualityScore +
    // criticNotes so the admin dashboard can surface drift over time.
    // Returns null on Quick tier or critic failure — orchestrator treats
    // null as "no opinion, don't retry".
    const critic = await scoreSection({
      def,
      content: parsed.content,
      rawIdea: ctx.rawInput,
      tier:    ctx.tier,
    })
    if (critic) {
      await updateSection(ctx.ideaId, def.key, {
        qualityScore: critic.qualityScore,
        criticNotes:  critic.notes || null,
      }).catch(() => null)
    }

    return {
      ok: true,
      sectionKey: def.key,
      sectionId: row.id,
      inputTokens,
      outputTokens,
      contentSnapshot: parsed.content,
      warnings: parsed.warnings,
      critic,
      priorRetries,
    }
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e)
    console.error(`[idea-validation] ${def.key} failed:`, msg)

    await updateSection(ctx.ideaId, def.key, {
      status: "failed",
      inputTokens: inputTokens || null,
      outputTokens: outputTokens || null,
      completedAt: new Date(),
      errorMsg: msg.slice(0, 1000),
      retries: { increment: 1 },
    }).catch(() => null)

    return {
      ok: false,
      sectionKey: def.key,
      inputTokens,
      outputTokens,
      errorMsg: msg,
    }
  }
}
