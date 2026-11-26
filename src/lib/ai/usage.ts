// ────────────────────────────────────────────────────────────────────────────
// Recording what a model call cost.
//
// Written at the BOUNDARY — inside the client libraries that talk to a
// provider, never by the feature that wanted the answer. A feature cannot
// forget to record what it spent if recording is not its job. That is the
// whole design: `generate()` in router.ts is called from about fifty places,
// and asking fifty call sites to remember would guarantee gaps.
//
// Three rules this follows, each learned from something that went wrong:
//
//   1. It never throws and never blocks. A ledger that can fail a paid call is
//      worse than no ledger. Every write is fire-and-forget and every error is
//      swallowed — including "table does not exist", so this ships before the
//      migration is applied rather than after.
//
//   2. Cost is computed here and stored, not derived on read. See pricing.ts.
//
//   3. Failed calls are recorded too. A 500 that arrives after the model has
//      generated output is billed exactly like a 200; a ledger that counts
//      only successes understates the invoice and cannot explain the gap.
// ────────────────────────────────────────────────────────────────────────────

import { db } from "@/lib/db"
import { costOf, type TokenCounts } from "./pricing"
import { currentUsageContext } from "./usage-context"

/** Who a call was for. Optional everywhere — an unattributed row is still
 *  worth having, and "how much of our spend has no owner" is itself a number
 *  worth watching. */
export interface UsageAttribution {
  workspaceId?: string | null
  userId?: string | null
  projectId?: string | null
  ideaId?: string | null
}

export interface UsageEvent extends TokenCounts {
  provider: "anthropic" | "openai"
  /** The exact model id billed. Never a tier name — tiers move, invoices do not. */
  model: string
  /** Dotted, e.g. "idea-validation.draft", "nova.turn", "visuals.screen". */
  purpose: string
  /** For calls billed in something other than tokens. */
  costUsdOverride?: number
  /** "user" when the call ran on the user's own provider key — recorded, but
   *  never charged as model cost. Defaults to the context's, then "platform". */
  keySource?: "platform" | "user"
  ok?: boolean
  errorKind?: string
  latencyMs?: number
  meta?: UsageAttribution
}

/**
 * Record one paid call. Fire-and-forget: returns immediately, writes in the
 * background, and is silent about every failure by design.
 */
export function recordUsage(event: UsageEvent): void {
  // The run's meter counts the call now, before its row is written, so the
  // run can be billed the moment its work ends (lib/credits ledger settle).
  const ctx = currentUsageContext()
  const meter = ctx?.meter
  if (meter && (event.keySource ?? ctx?.keySource ?? "platform") !== "user") {
    try {
      const costUsd = event.costUsdOverride ?? costOf(event.model, event).costUsd
      if (costUsd > 0 && Number.isFinite(costUsd)) meter.costUsd += costUsd
    } catch { /* an unpriceable call is still written below */ }
  }
  const write = writeUsage(event)
  if (meter) {
    meter.pending.add(write)
    void write.finally(() => meter.pending.delete(write))
  }
}

async function writeUsage(event: UsageEvent): Promise<void> {
  try {
    const priced = costOf(event.model, event)
    const costUsd = event.costUsdOverride ?? priced.costUsd

    // Ambient attribution from whatever route or orchestrator opened a
    // context, overridden by anything the call site stated explicitly.
    const ctx = currentUsageContext()
    const meta: UsageAttribution = { ...ctx, ...event.meta }
    // A call that names no purpose is still the run's work: say which.
    const purpose = event.purpose === "unattributed" && ctx?.action
      ? ctx.action
      : ctx?.purposePrefix && !event.purpose.includes(".")
        ? `${ctx.purposePrefix}.${event.purpose}`
        : event.purpose

    await db.aiUsageEvent.create({
      data: {
        provider:         event.provider,
        model:            event.model,
        purpose:          purpose.slice(0, 80),
        inputTokens:      Math.round(event.input ?? 0),
        outputTokens:     Math.round(event.output ?? 0),
        cacheReadTokens:  Math.round(event.cacheRead ?? 0),
        cacheWriteTokens: Math.round(event.cacheWrite ?? 0),
        reasoningTokens:  Math.round(event.reasoning ?? 0),
        costUsd,
        priceVersion:     priced.priceVersion,
        ok:               event.ok ?? true,
        errorKind:        event.errorKind?.slice(0, 120) ?? null,
        latencyMs:        event.latencyMs ?? null,
        runId:            ctx?.runId ?? null,
        action:           ctx?.action?.slice(0, 80) ?? null,
        keySource:        event.keySource ?? ctx?.keySource ?? "platform",
        workspaceId:      meta.workspaceId ?? null,
        userId:           meta.userId ?? null,
        projectId:        meta.projectId ?? null,
        ideaId:           meta.ideaId ?? null,
      },
    })
  } catch {
    // Deliberately silent. The table may not exist yet (the migration is run
    // by the operator, not from here), the row may be malformed, the database
    // may be briefly unreachable — none of which is a reason to disturb a call
    // the user is waiting on. Spend goes unrecorded; the product keeps working.
  }
}

// ── Reading provider usage blocks ───────────────────────────────────────────
//
// The two providers name the same numbers differently, and both bury the
// fields that matter most. Anthropic's cache columns are the only way to show
// that prompt caching works; OpenAI's reasoning tokens are billed as output
// but never appear in `total_tokens` broken out, so a gpt-5.x bill looks
// mysterious until they are counted separately.

/** Normalise an Anthropic `usage` block. */
export function anthropicTokens(usage: any): TokenCounts {
  return {
    input:      usage?.input_tokens ?? 0,
    output:     usage?.output_tokens ?? 0,
    cacheRead:  usage?.cache_read_input_tokens ?? 0,
    cacheWrite: usage?.cache_creation_input_tokens ?? 0,
  }
}

/** Normalise an OpenAI `usage` block. Reasoning tokens are inside
 *  `completion_tokens`, so they are subtracted out rather than double-counted. */
export function openaiTokens(usage: any): TokenCounts {
  const completion = usage?.completion_tokens ?? 0
  const reasoning = usage?.completion_tokens_details?.reasoning_tokens ?? 0
  const cached = usage?.prompt_tokens_details?.cached_tokens ?? 0
  const prompt = usage?.prompt_tokens ?? 0
  return {
    input:     Math.max(prompt - cached, 0),
    cacheRead: cached,
    output:    Math.max(completion - reasoning, 0),
    reasoning,
  }
}

/** Normalise an AI SDK (v6) usage block. There `inputTokens` is the TOTAL —
 *  cache reads and cache writes included — so they are split back out, or a
 *  cached prompt is billed once as input and again as a cache read. Reasoning
 *  sits inside `outputTokens`, as with OpenAI. */
export interface AiSdkUsage {
  inputTokens?: number
  outputTokens?: number
  cachedInputTokens?: number
  reasoningTokens?: number
  inputTokenDetails?: { noCacheTokens?: number; cacheReadTokens?: number; cacheWriteTokens?: number }
  outputTokenDetails?: { textTokens?: number; reasoningTokens?: number }
}

export function aiSdkTokens(usage: AiSdkUsage | null | undefined): TokenCounts {
  const total = usage?.inputTokens ?? 0
  const d = usage?.inputTokenDetails
  const cacheRead = d?.cacheReadTokens ?? usage?.cachedInputTokens ?? 0
  const cacheWrite = d?.cacheWriteTokens ?? 0
  const input = d?.noCacheTokens ?? Math.max(total - cacheRead - cacheWrite, 0)
  const reasoning = usage?.outputTokenDetails?.reasoningTokens ?? usage?.reasoningTokens ?? 0
  return {
    input,
    cacheRead,
    cacheWrite,
    output: Math.max((usage?.outputTokens ?? 0) - reasoning, 0),
    reasoning,
  }
}

// ── Recording a raw provider response ───────────────────────────────────────
//
// For the call sites that talk to a provider directly instead of through
// router.ts. One line after the response is parsed, and the call is in the
// ledger with the same pricing as everything else — including Anthropic's
// web-search server tool, billed per search on top of tokens.

/** Anthropic's web search tool: $10 per 1,000 searches. */
export const WEB_SEARCH_USD = 0.01

export function recordAnthropicResponse(data: unknown, opts: { model: string; purpose: string; latencyMs?: number; keySource?: "platform" | "user" }): void {
  const d = data as { model?: string; usage?: { server_tool_use?: { web_search_requests?: number } } } | null
  const model = d?.model ?? opts.model
  const tokens = anthropicTokens(d?.usage)
  const searches = d?.usage?.server_tool_use?.web_search_requests ?? 0
  recordUsage({
    provider: "anthropic",
    model,
    purpose: opts.purpose,
    ...tokens,
    ...(searches > 0 ? { costUsdOverride: costOf(model, tokens).costUsd + searches * WEB_SEARCH_USD } : {}),
    latencyMs: opts.latencyMs,
    keySource: opts.keySource,
  })
}

export function recordOpenAIResponse(data: unknown, opts: { model: string; purpose: string; latencyMs?: number; keySource?: "platform" | "user" }): void {
  const d = data as { model?: string; usage?: unknown } | null
  recordUsage({ provider: "openai", model: d?.model ?? opts.model, purpose: opts.purpose, ...openaiTokens(d?.usage), latencyMs: opts.latencyMs, keySource: opts.keySource })
}

