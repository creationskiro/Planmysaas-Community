// Provider-agnostic AI abstraction layer
// Default: OpenAI (GPT-5.4). Callers can opt into Anthropic per-request.
// Failover: if primary fails, tries the other provider

import { inByoScript, rejectScriptedAnswer, scriptedAnswer } from "./byo-script"
import { maybeAlertOpsCritical } from "@/lib/observability/ops-alert"
import { isModernClaude, isReasoningOpenAI, MODELS } from "@/lib/ai/models"
import { recordUsage, anthropicTokens, openaiTokens, type UsageAttribution } from "./usage"
import { ownAnthropicKey } from "./own-key"

// Single source of truth for the anthropic-version header. Every call site
// must import this instead of hardcoding a date string — previously the
// test endpoint used "2024-10-22" while this router used "2023-06-01",
// which meant ping-test success couldn't guarantee live traffic would
// work (Anthropic deprecates versions + changes response shape across dates).
export const ANTHROPIC_API_VERSION = "2023-06-01"

export type AIProvider = "openai" | "anthropic"

export interface AIGenerateOptions {
  /**
   * What this call is for, dotted: "features.generate", "backlog.plan".
   * Optional so that fifty existing call sites did not have to change at once
   * — but a call without one lands in the ledger as "unattributed", and how
   * much spend has no owner is itself a number worth watching.
   */
  purpose?: string
  /** Who the call is for. Same reasoning as `purpose`. */
  meta?: UsageAttribution
  provider?: AIProvider
  model?: string
  temperature?: number
  maxTokens?: number
  systemPrompt?: string
  userPrompt: string
  /**
   * Files the founder attached, to be read by the model as part of this call.
   *
   * Anthropic takes them as native content blocks — images as `image`, PDFs as
   * `document`, text-like files inlined as text — so an attached spec is read
   * rather than merely referenced. Resolve them with
   * `loadAttachmentsForModel` / `loadProjectAttachments` in @/lib/ai/attachments,
   * which carry the cross-tenant gate; never build this array from ids the
   * client sent without that check.
   *
   * Ignored on the OpenAI path: those callers are JSON-shaping steps, not the
   * reasoning steps a founder attaches a document for.
   */
  attachments?: Array<{ mimeType: string; filename: string; base64: string }>
  /** Enable Claude extended thinking for deeper reasoning (default: false) */
  thinking?: boolean
  /** Token budget for thinking when enabled (default: 10000) */
  thinkingBudget?: number
  /** Force JSON output from OpenAI (response_format: json_object) */
  jsonMode?: boolean
  /** OpenAI reasoning-model effort. gpt-5.x models spend part of
   *  max_completion_tokens on internal reasoning BEFORE emitting output, so a
   *  large structured-JSON generation can silently truncate. Set "minimal"
   *  (or "low") for pure formatting/expansion tasks (route maps, page specs,
   *  design tokens, event flows) to free the token budget for actual output
   *  and cut latency. Omit for genuinely reasoning-heavy work. OpenAI-only. */
  reasoningEffort?: "minimal" | "low" | "medium" | "high"
  /**
   * How long a SINGLE provider call may take before we give up on it.
   *
   * There was no timeout here at all, so every call inherited undici's 300s
   * default and a generation that ran longer threw a bare `TypeError: fetch
   * failed` — no status, no mention of time. A prompt-pack run died that way
   * after 602s (two attempts of 300s) and the recorded reason was the
   * two-word "fetch failed", which is why it took a database query to work out
   * what had happened.
   *
   * Callers doing large high-reasoning generations should raise this, and must
   * keep it inside their route's own maxDuration.
   */
  timeoutMs?: number
  /** Enable Claude's native server-side web_search tool. The model decides
   *  when to call it, runs 1-N searches, and folds the results into its
   *  final text output. Anthropic-only (ignored for OpenAI). */
  webSearch?: boolean
  /** Cap on how many web_search calls Claude can make in this turn.
   *  Defaults to 5 — enough to cover typical competitor research without
   *  blowing cost. */
  webSearchMaxUses?: number
}

export interface AIGenerateResult {
  content: string
  provider: AIProvider
  model: string
  tokensUsed?: number
  /** Claude's thinking output (only when thinking is enabled) */
  thinkingContent?: string
  /**
   * True when the provider stopped because it hit the token budget rather
   * than because it finished (finish_reason=length), even after the router's
   * expansion retries.
   *
   * The router detected this internally and only warned to the console, so a
   * caller receiving half a JSON document had no way to say WHY parsing
   * failed. That is how a prompt-pack failure got reported as "the model's
   * output had no array of items" when the real answer was that the output
   * had been cut off mid-write.
   */
  truncated?: boolean
}

// ── Retry helper for transient errors (502, 503, 429) ──────────────────────
const RETRYABLE_STATUS = new Set([429, 502, 503, 504])
const MAX_RETRIES = 2
const RETRY_DELAY_MS = 3000

async function withRetry<T>(
  fn: () => Promise<T>,
  label: string
): Promise<T> {
  let lastErr: Error | undefined
  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    try {
      return await fn()
    } catch (err: any) {
      // Name a timeout as a timeout. AbortSignal.timeout throws a
      // TimeoutError whose message is the useless "fetch failed" once it
      // reaches a log — the single most expensive two words in this file's
      // history, because it hid a 10-minute generation running out of time
      // behind what looked like a network fault. Retrying it is also
      // pointless: the next attempt gets the same budget and dies the same
      // way, which is exactly how one run burned 602s to fail twice.
      if (err?.name === "TimeoutError" || err?.name === "AbortError") {
        throw new Error(
          `${label} call timed out — the generation took longer than the allotted time. ` +
          `Raise timeoutMs for this generator, or reduce what it is being asked to produce in one call.`,
        )
      }
      lastErr = err
      const status = parseInt(err?.message?.match(/error: (\d{3})/)?.[1] ?? "0")
      // Never retry if provider credits/quota are exhausted — retrying burns time and starves the fallback
      const isQuotaExhausted = /insufficient_quota|credit_balance_exhausted|credit balance is too low/i.test(err?.message ?? "")
      if (!isQuotaExhausted && attempt < MAX_RETRIES && RETRYABLE_STATUS.has(status)) {
        const delay = RETRY_DELAY_MS * (attempt + 1)
        console.warn(`[${label}] Attempt ${attempt + 1} failed (${status}), retrying in ${delay}ms...`)
        await new Promise((r) => setTimeout(r, delay))
        continue
      }
      throw err
    }
  }
  throw lastErr
}

/**
 * Strips markdown code fences from AI responses.
 * Models often return ```json ... ``` even when told not to.
 */
function stripMarkdownFences(raw: string): string {
  return raw
    .replace(/^```(?:json|javascript|typescript|text)?\s*/i, "")
    .replace(/```\s*$/i, "")
    .trim()
}

/**
 * Safely parse JSON from AI output.
 * If first parse fails, asks the model to repair the JSON and retries once.
 */
/**
 * Did this output stop mid-document rather than come out malformed?
 *
 * Counting brackets outside strings is enough to tell the two apart: a
 * complete-but-broken document closes what it opened, an unfinished one does
 * not. Cheap, and it runs only on the path where parsing already failed.
 */
function looksTruncated(text: string): boolean {
  const trimmed = text.trimEnd()
  if (!trimmed) return false

  let depth = 0
  let inString = false
  let escaped = false
  for (const ch of trimmed) {
    if (escaped) { escaped = false; continue }
    if (ch === "\\") { escaped = true; continue }
    if (ch === '"') { inString = !inString; continue }
    if (inString) continue
    if (ch === "{" || ch === "[") depth++
    else if (ch === "}" || ch === "]") depth--
  }
  // Still inside a string, or still inside an object/array, means it stopped
  // before it finished.
  return inString || depth > 0
}

export async function safeParseJSON<T>(
  raw: string,
  repairProvider: AIProvider = "anthropic"
): Promise<T> {
  const cleaned = stripMarkdownFences(raw)
  try {
    return JSON.parse(cleaned) as T
  } catch (firstErr) {
    // An answer written by the founder's own AI (lib/ai/byo-script.ts) goes
    // back to it to fix; nothing here calls a model of ours for it.
    if (inByoScript()) {
      rejectScriptedAnswer(raw, looksTruncated(cleaned)
        ? "the JSON stops before it is finished (unbalanced brackets)"
        : `it is not valid JSON (${firstErr instanceof Error ? firstErr.message : String(firstErr)})`)
    }
    // Is this malformed, or is it simply unfinished?
    //
    // A response that stopped at the token budget is valid JSON right up to
    // where it stops, so it arrives here looking like a formatting problem.
    // Sending it to the repair pass cannot work — the second half was never
    // written, and no model can fix a document by inventing the part that is
    // missing. Worse, the failure then reports itself as "JSON parse failed
    // even after repair attempt", which points at the wrong thing entirely.
    if (looksTruncated(cleaned)) {
      throw new Error(
        `Model output stopped before the JSON was finished (${cleaned.length} chars, unbalanced brackets). ` +
        `This is a token-budget problem, not a formatting one — raise maxTokens for this call or split the generation. ` +
        `Output ended: …${cleaned.slice(-160)}`,
      )
    }

    // Work on the founder's own key never calls a model of ours, not even
    // for a repair (lib/ai/own-key.ts); the caller's retry covers it.
    if (ownAnthropicKey()) throw firstErr

    // Genuinely malformed but complete — a trailing comma, a smart quote, an
    // unescaped newline. That a model can fix.
    console.warn("[safeParseJSON] Initial parse failed, attempting repair...")
    const repairFn = repairProvider === "anthropic" ? callAnthropic : callOpenAI
    const repaired = await repairFn({
      model: repairProvider === "anthropic" ? "claude-haiku-4-5-20251001" : "gpt-5.4-mini",
      temperature: 0,
      // The repair used to see 6000 chars and be allowed 2000 tokens back, so
      // on any sizeable document it truncated the input, truncated the output,
      // and reported the result as a repair failure. Both limits now fit what
      // the generators actually produce.
      maxTokens: 16000,
      userPrompt: `The following text is invalid JSON. Fix ALL syntax errors and return ONLY the corrected valid JSON — no explanation, no markdown fences, no extra text:\n\n${cleaned.slice(0, 60000)}`,
    })
    const repairedCleaned = stripMarkdownFences(repaired.content)
    try {
      return JSON.parse(repairedCleaned) as T
    } catch {
      const why = firstErr instanceof Error ? firstErr.message : String(firstErr)
      throw new Error(
        `JSON parse failed even after repair. Original error: ${why}. ` +
        `Repair output ended: …${repairedCleaned.slice(-160)}`,
      )
    }
  }
}

// Hard ceiling for the auto-expand-on-truncation loop. gpt-5.4 reasoning
// models accept large completion budgets (reasoning tokens count toward it);
// this bounds cost/latency while giving quality reasoning + full output room.
const OPENAI_MAX_COMPLETION_CAP = 64000
/** Ceiling for the Anthropic auto-expand loop. Bounds cost and latency while
 *  leaving room for the largest structured generations (research, blueprints)
 *  to finish in one piece. */
const ANTHROPIC_MAX_TOKENS_CAP = 32000
/**
 * Overall budget for one generate() on Anthropic, shared by the first attempt
 * and any auto-expand retries.
 *
 * There was no timeout on the Anthropic fetch at all — `timeoutMs` was
 * documented on GenerateParams and only ever wired on the OpenAI path, so an
 * Anthropic call inherited undici's 300s default. A route with
 * `maxDuration = 90` was therefore killed while its generation was still
 * running; the run row stayed "running" and the stale-run reaper later marked
 * it "Timed out — generation took too long", which named the symptom and hid
 * the cause.
 */
const ANTHROPIC_DEFAULT_TIMEOUT_MS = 240_000
/** Default per-call ceiling. Matches undici's old implicit 300s so nothing
 *  that worked before changes behaviour; large generations opt into more. */
const OPENAI_DEFAULT_TIMEOUT_MS = 300_000

async function callOpenAI(opts: AIGenerateOptions): Promise<AIGenerateResult> {
  const model = opts.model ?? (process.env.OPENAI_CHAT_MODEL ?? MODELS.openai.chat)

  // gpt-5.x / o-series are REASONING models — the API rejects any temperature
  // other than the default (1) with a 400 "unsupported_value". Passing 0.2/0.3
  // (as every generator does) was silently 400-ing EVERY generation on these
  // models. Omit temperature for them; send it only for classic models.
  const isReasoningModel = isReasoningOpenAI(model)

  // One raw call at a given completion budget. Returns whether it truncated so
  // the caller can decide to retry bigger.
  const callAt = async (maxCompletion: number) => {
    const startedAt = Date.now()
    const res = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      // Explicit, and named when it fires. Without this the call inherits
      // undici's 300s default and a long reasoning pass fails as "fetch
      // failed" with nothing to say it ran out of time.
      signal: AbortSignal.timeout(opts.timeoutMs ?? OPENAI_DEFAULT_TIMEOUT_MS),
      headers: {
        Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model,
        ...(isReasoningModel ? {} : { temperature: opts.temperature ?? 0.7 }),
        max_completion_tokens: maxCompletion,
        ...(opts.reasoningEffort ? { reasoning_effort: opts.reasoningEffort } : {}),
        ...(opts.jsonMode ? { response_format: { type: "json_object" } } : {}),
        messages: [
          ...(opts.systemPrompt
            ? [{ role: "system", content: opts.systemPrompt }]
            : []),
          { role: "user", content: opts.userPrompt },
        ],
      }),
    })

    if (!res.ok) {
      const errText = await res.text()
      throw new Error(`OpenAI API error: ${res.status} ${errText.slice(0, 300)}`)
    }

    const data = await res.json()
    // Ledger write at the boundary — see lib/ai/usage.ts on why it lives here
    // and not in the fifty features that call generate().
    recordUsage({
      provider: "openai",
      model,
      purpose: opts.purpose ?? "unattributed",
      ...openaiTokens(data.usage),
      latencyMs: Date.now() - startedAt,
      meta: opts.meta,
    })
    return {
      content: data.choices?.[0]?.message?.content ?? "",
      truncated: data.choices?.[0]?.finish_reason === "length",
      tokensUsed: data.usage?.total_tokens as number | undefined,
    }
  }

  // Quality-first reliability: keep the caller's (full) reasoning, but if the
  // model hits the budget mid-output (finish_reason=length → partial JSON),
  // AUTO-RETRY with a larger budget instead of shipping a truncated result.
  // We'd rather spend more tokens/time than hand back a broken pack — cost is
  // acceptable, a truncated blueprint is not.
  // One wall-clock budget across the first attempt and both expands, for the
  // same reason as the Anthropic path: three independent 300s attempts is 15
  // minutes, which outlives every route that calls this.
  const startedAll = Date.now()
  const totalBudgetMs = opts.timeoutMs ?? OPENAI_DEFAULT_TIMEOUT_MS
  const remainingMs = () => totalBudgetMs - (Date.now() - startedAll)

  let budget = Math.max(opts.maxTokens ?? 4000, 1)
  let result = await withRetry(() => callAt(budget), "OpenAI")

  let expandAttempts = 0
  while (
    result.truncated &&
    budget < OPENAI_MAX_COMPLETION_CAP &&
    expandAttempts < 2 &&
    remainingMs() > 30_000
  ) {
    const bigger = Math.min(OPENAI_MAX_COMPLETION_CAP, Math.ceil(budget * 1.8))
    console.warn(`[router] OpenAI truncated at ${budget} (model=${model}) — auto-retrying at ${bigger}, ${Math.round(remainingMs() / 1000)}s left.`)
    budget = bigger
    expandAttempts++
    result = await withRetry(() => callAt(budget), "OpenAI")
  }
  if (result.truncated) {
    console.warn(`[router] OpenAI still truncated at cap ${budget} (model=${model}) — output may be partial. Consider splitting the generation.`)
  }

  return {
    content: stripMarkdownFences(result.content),
    provider: "openai" as const,
    model,
    tokensUsed: result.tokensUsed,
    truncated: result.truncated,
  }
}

async function callAnthropic(
  opts: AIGenerateOptions
): Promise<AIGenerateResult> {
  const model = opts.model ?? (process.env.ANTHROPIC_SONNET_MODEL ?? "claude-sonnet-4-6")
  const useThinking = opts.thinking ?? false

  // Modern Claude (Opus/Sonnet/Fable 5, Opus 4.7/4.8) REJECT temperature/top_p
  // and budget_tokens with a 400, and use adaptive thinking (see isModernClaude).
  const modernClaude = isModernClaude(model)

  // Attachments turn the user turn from a string into content blocks. The text
  // goes first so the instructions are read before the material they are about.
  //
  // Bytes, not URLs. The provider used to fetch each file from a public R2
  // URL, which is why that bucket had to be world-readable — an unguessable
  // path was all that protected a founder's spec. Sending the bytes inline
  // costs a third more request size and lets the bucket stay private.
  const attached = opts.attachments ?? []
  const userContent = (text: string): unknown => {
    if (attached.length === 0) return text
    const blocks: Record<string, unknown>[] = [{ type: "text", text }]
    for (const f of attached) {
      const source = { type: "base64", media_type: f.mimeType, data: f.base64 }
      if (f.mimeType.startsWith("image/")) {
        blocks.push({ type: "image", source })
      } else if (f.mimeType === "application/pdf") {
        blocks.push({ type: "document", source })
      }
      // Text-like files are inlined into the prompt by the caller.
    }
    return blocks
  }

  const callAt = async (maxTokens: number, budgetMs: number) => {
    const startedAt = Date.now()
    const body: Record<string, unknown> = {
      model,
      max_tokens: maxTokens,
      messages: [{ role: "user", content: userContent(opts.userPrompt) }],
    }

    if (useThinking) {
      if (modernClaude) {
        // Adaptive thinking — temperature + budget_tokens are 400s here.
        body.thinking = { type: "adaptive" }
      } else {
        body.temperature = 1 // required by classic models when thinking is enabled
        body.thinking = { type: "enabled", budget_tokens: opts.thinkingBudget ?? 10000 }
      }
      // System prompt goes into messages as first user context when thinking is on
      if (opts.systemPrompt) {
        body.messages = [
          { role: "user", content: userContent(`${opts.systemPrompt}\n\n---\n\n${opts.userPrompt}`) },
        ]
      }
    } else {
      // Only classic models accept a custom temperature; modern ones 400 on it.
      if (!modernClaude) body.temperature = opts.temperature ?? 0.7
      body.system = opts.systemPrompt
    }

    // Claude native server-side web_search tool. Free to enable — only
    // billed against our Anthropic plan's token + tool-use bucket. The
    // model autonomously decides when to call it (typically for factual,
    // real-time, or competitor-lookup queries). Results land back in the
    // same `content` array as `web_search_tool_result` blocks we ignore
    // for text extraction; Claude synthesises them into its final text.
    if (opts.webSearch) {
      body.tools = [
        {
          // Newer dynamic-filtering variant on modern models; basic on classic.
          type: modernClaude ? "web_search_20260209" : "web_search_20250305",
          name: "web_search",
          max_uses: opts.webSearchMaxUses ?? 5,
        },
      ]
    }

    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "x-api-key": process.env.ANTHROPIC_API_KEY!,
        "anthropic-version": ANTHROPIC_API_VERSION,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(budgetMs),
    })

    if (!res.ok) {
      const errText = await res.text()
      throw new Error(`Anthropic API error: ${res.status} ${errText.slice(0, 300)}`)
    }

    const data = await res.json()

    // Extract thinking and text content blocks
    let content = ""
    let thinkingContent = ""
    for (const block of data.content ?? []) {
      if (block.type === "thinking") {
        thinkingContent += block.thinking
      } else if (block.type === "text") {
        content += block.text
      }
    }

    recordUsage({
      provider: "anthropic",
      model,
      purpose: opts.purpose ?? "unattributed",
      ...anthropicTokens(data.usage),
      latencyMs: Date.now() - startedAt,
      meta: opts.meta,
    })
    return {
      content: stripMarkdownFences(content),
      provider: "anthropic" as const,
      model,
      tokensUsed:
        (data.usage?.input_tokens ?? 0) + (data.usage?.output_tokens ?? 0),
      // The model stopped because it ran out of budget, not because it was
      // finished. Callers parsing JSON get a string that ends mid-token.
      truncated: data.stop_reason === "max_tokens",
      ...(thinkingContent ? { thinkingContent } : {}),
    }
  }

  // Same reliability contract the OpenAI path already had, and the lack of it
  // here is why a large structured generation failed as "JSON parse failed
  // even after repair attempt".
  //
  // A response cut off at max_tokens is valid JSON right up to the point it
  // stops, so it reaches safeParseJSON looking like a formatting problem. The
  // repair pass then asks a model to fix a document whose second half was
  // never written — it cannot, and the real cause (the budget) never appears
  // in the error. Retrying with more room fixes the actual problem.
  // The expand retries share ONE wall-clock budget with the first attempt,
  // rather than each getting a fresh one. Three independent 240s attempts
  // would be 12 minutes, which no route's maxDuration allows — the retry that
  // exists to avoid a truncated result would instead guarantee a killed
  // request.
  const startedAll = Date.now()
  const totalBudgetMs = opts.timeoutMs ?? ANTHROPIC_DEFAULT_TIMEOUT_MS
  const remainingMs = () => totalBudgetMs - (Date.now() - startedAll)

  let budget = Math.max(opts.maxTokens ?? 16000, 1)
  // The first attempt gets the whole budget. A Math.max floor here silently
  // ignored any timeout below the floor, which is the opposite of what a
  // caller passing a small budget is asking for — the retries below are
  // already guarded by the 30s check.
  let result = await withRetry(() => callAt(budget, totalBudgetMs), "Anthropic")

  let expandAttempts = 0
  while (
    result.truncated &&
    budget < ANTHROPIC_MAX_TOKENS_CAP &&
    expandAttempts < 2 &&
    // Only expand if there is real time left. A retry started with seconds on
    // the clock just burns tokens and fails anyway.
    remainingMs() > 30_000
  ) {
    const bigger = Math.min(ANTHROPIC_MAX_TOKENS_CAP, Math.ceil(budget * 1.8))
    console.warn(`[router] Anthropic truncated at ${budget} (model=${model}) — auto-retrying at ${bigger}, ${Math.round(remainingMs() / 1000)}s left.`)
    budget = bigger
    expandAttempts++
    result = await withRetry(() => callAt(budget, remainingMs()), "Anthropic")
  }
  if (result.truncated) {
    console.warn(`[router] Anthropic still truncated at ${budget} (model=${model}) — output is partial. Raise maxTokens or split the generation.`)
  }

  return result
}

export async function generate(
  opts: AIGenerateOptions
): Promise<AIGenerateResult> {
  // Default: OpenAI for all routes. Callers can explicitly set "anthropic".
  const provider =
    opts.provider ?? "openai"

  // Replay mode: the founder's own AI answers this call (lib/ai/byo-script.ts).
  const scripted = scriptedAnswer(opts)
  if (scripted != null) return { content: scripted, provider, model: "byo" }

  // `timeoutMs` is the budget for THIS CALL, not for each provider that gets a
  // turn at it. The failover used to be handed the same figure untouched, so a
  // caller asking for 200s inside a 300s route could spend 200s on the primary
  // and 200s more on the fallback — and be killed by the platform at 300s with
  // the run row still "running", which is the failure this whole timeout pass
  // set out to remove. The fallback now gets whatever is left.
  const startedAt = Date.now()
  const totalBudgetMs = opts.timeoutMs
  const remainingMs = () =>
    totalBudgetMs === undefined ? undefined : totalBudgetMs - (Date.now() - startedAt)

  try {
    switch (provider) {
      case "openai":
        return await callOpenAI(opts)
      case "anthropic":
      default:
        return await callAnthropic(opts)
    }
  } catch (err) {
    // Failover: if primary fails, try the other provider
    const fallback: AIProvider =
      provider === "anthropic" ? "openai" : "anthropic"
    console.warn(
      `[AI Router] Provider ${provider} failed, falling back to ${fallback}:`,
      err
    )
    try {
      // CRITICAL: drop the primary provider's model on failover. opts.model is
      // provider-specific (e.g. blueprint sends "gpt-5.4"); passing it to the
      // OTHER provider makes the fallback fail on "unknown model" — so a real
      // OpenAI outage never recovered via Anthropic (and vice-versa). Undefined
      // lets each provider use its own default (gpt-5.4 / claude-sonnet-4-6).
      const left = remainingMs()
      if (left !== undefined && left < 20_000) {
        // Not enough time for the fallback to produce anything. Starting it
        // guarantees a second failure and eats the margin the route needs for
        // the work that follows the generation.
        console.warn(
          `[AI Router] Skipping ${fallback} fallback — only ${Math.round(left / 1000)}s of the call budget left.`,
        )
        throw err
      }
      const fallbackOpts = { ...opts, model: undefined, ...(left !== undefined ? { timeoutMs: left } : {}) }
      return fallback === "openai"
        ? await callOpenAI(fallbackOpts)
        : await callAnthropic(fallbackOpts)
    } catch (fallbackErr) {
      console.error(
        `[AI Router] Fallback ${fallback} also failed:`,
        fallbackErr
      )
      // Both providers failed — a genuine platform-wide incident (out of
      // credits / revoked key / overload). Alert the admin (deduped,
      // fire-and-forget). Covers blueprint generation, Nova, outreach, etc.
      void maybeAlertOpsCritical(
        "ai-router",
        `${(err as Error)?.message ?? String(err)} | fallback: ${(fallbackErr as Error)?.message ?? String(fallbackErr)}`,
      )
      throw err // throw original error
    }
  }
}
