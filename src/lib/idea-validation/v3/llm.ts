/**
 * V3 LLM Helper
 * ───────────────────────────────────────────────────────────────────────────
 * Thin wrapper around the Anthropic Messages API used by every V3 stage.
 * Separated from the existing router/generator because V3 needs:
 *   - Separate input/output token returns for cost attribution per stage.
 *   - Prompt-cache markers on the upstream context block.
 *   - Per-call timeout that scales with thinking + web_search budgets.
 *   - Retry-with-backoff on transient 429/5xx (same policy as V2 generator).
 *
 * NOT a duplicate of `src/lib/ai/router.ts` — that one is the project-wide
 * router used by Nova, Sabha, etc. This one is V3-specific so we can iterate
 * without touching other systems.
 */

import { ANTHROPIC_API_VERSION } from "@/lib/ai/router"
import { isModernClaude, isReasoningOpenAI } from "@/lib/ai/models"
import { maybeAlertOpsCritical } from "@/lib/observability/ops-alert"
import { MODELS as REGISTRY } from "@/lib/ai/models"
import { recordUsage, type UsageAttribution } from "@/lib/ai/usage"
import { ownAnthropicKey } from "@/lib/ai/own-key"

export interface LLMCallArgs {
  systemPrompt: string
  userPrompt: string
  model: string
  maxTokens?: number
  temperature?: number
  webSearch?: boolean
  webSearchMaxUses?: number
  thinking?: { type: "adaptive" } | null
  /**
   * Optional cache-eligible block. When provided, this is sent as the FIRST
   * content block of the user message with `cache_control: { type: "ephemeral" }`.
   * Use for upstream-context that repeats across many late-section calls.
   */
  cacheableContext?: string
  /**
   * Files the founder attached to the idea, as native Anthropic content
   * blocks. Images and PDFs are read directly; text-like files are inlined
   * into `userPrompt` by the caller, since there is no URL block for them.
   *
   * Resolved ONCE per validation run by the orchestrator, not per section:
   * thirty sections each re-querying and re-fetching the same documents would
   * pay thirty times for one answer.
   */
  attachments?: Array<{ mimeType: string; filename: string; base64: string }>
  /** Stage name, for the cache log line — and the ledger's `purpose`. */
  label?: string
  /** Who this call is for, so the spend has an owner in the ledger. */
  meta?: UsageAttribution
  timeoutMs?: number
}

export interface LLMCallResult {
  text: string
  inputTokens: number
  outputTokens: number
  cacheReadInputTokens: number
  cacheCreationInputTokens: number
  modelUsed: string
}

/** Default 120s, web_search padded, thinking padded — same policy as V2. */
function pickTimeoutMs(args: LLMCallArgs): number {
  if (args.timeoutMs) return args.timeoutMs
  const base = 120_000
  const thinkingPad = args.thinking ? 180_000 : 0
  const websearchPad = args.webSearch ? (args.webSearchMaxUses ?? 5) * 35_000 + 60_000 : 0
  return Math.max(base + thinkingPad, websearchPad + thinkingPad)
}

const TRANSIENT_RETRY_DELAYS_MS = [1_000, 3_000, 7_000]

export async function callLLM(args: LLMCallArgs): Promise<LLMCallResult> {
  // A run on the founder's own key (lib/ai/own-key.ts) calls on theirs, is
  // never metered as ours, and never falls back to our OpenAI key.
  const userKey = ownAnthropicKey()
  const apiKey = userKey ?? process.env.ANTHROPIC_API_KEY
  if (!apiKey) {
    throw new Error("ANTHROPIC_API_KEY missing — V3 cannot generate.")
  }

  // Build the user message content. If cacheableContext is set, send it as a
  // separate cache-eligible block. Otherwise inline into a single text block.
  const userContent: unknown[] = []
  if (args.cacheableContext && args.cacheableContext.trim().length > 0) {
    userContent.push({
      type: "text",
      text: args.cacheableContext,
      cache_control: { type: "ephemeral" },
    })
  }
  userContent.push({ type: "text", text: args.userPrompt })

  // Attachments last, after the instructions that tell the model what to do
  // with them. Placed outside the cacheable block on purpose: the cached
  // prefix must stay byte-identical across sections, and these are per-run.
  for (const f of args.attachments ?? []) {
    const source = { type: "base64", media_type: f.mimeType, data: f.base64 }
    if (f.mimeType.startsWith("image/")) {
      userContent.push({ type: "image", source })
    } else if (f.mimeType === "application/pdf") {
      userContent.push({ type: "document", source })
    }
    // Text-like files are already inlined in userPrompt by the caller.
  }

  const baseMaxTokens = args.maxTokens ?? 8_000
  const effectiveMaxTokens = args.thinking
    ? Math.max(baseMaxTokens + 16_000, 24_000)
    : baseMaxTokens

  // Modern Claude (Opus/Sonnet/Fable 5, Opus 4.7/4.8) rejects temperature (400)
  // and uses adaptive thinking; classic models still accept temperature.
  const modern = isModernClaude(args.model)

  const body: Record<string, unknown> = {
    model: args.model,
    max_tokens: effectiveMaxTokens,
    system: args.systemPrompt,
    messages: [{ role: "user", content: userContent }],
  }
  // Only classic models take a custom temperature; modern ones 400 on it.
  if (!modern) body.temperature = args.thinking ? 1 : (args.temperature ?? 0.4)
  if (args.thinking) {
    // Adaptive thinking + high effort. Old { type: "enabled", budget_tokens }
    // is rejected by these models.
    body.thinking = args.thinking
    body.output_config = { effort: "high" }
  }
  if (args.webSearch && !args.thinking) {
    body.tools = [
      {
        type: modern ? "web_search_20260209" : "web_search_20250305",
        name: "web_search",
        max_uses: args.webSearchMaxUses ?? 5,
      },
    ]
  }

  const controller = new AbortController()
  const timeoutMs = pickTimeoutMs(args)
  const timer = setTimeout(() => controller.abort(), timeoutMs)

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
      lastErrText = await res.text().catch(() => "")
      const delay = TRANSIENT_RETRY_DELAYS_MS[attempt]
      console.warn(
        `[v3-llm] Anthropic ${res.status} (attempt ${attempt + 1}/${TRANSIENT_RETRY_DELAYS_MS.length + 1}) — retrying in ${delay}ms`,
      )
      await new Promise((r) => setTimeout(r, delay))
    }
  } finally {
    clearTimeout(timer)
  }

  if (!res.ok) {
    const errText = lastErrText || (await res.text().catch(() => ""))
    // Anthropic failed after retries (credits / outage / hard rate-limit).
    // 1. Alert the admin so they can top up Anthropic (deduped, fire-and-forget)
    //    even though we're about to recover — otherwise a depleted Anthropic
    //    account silently rides on OpenAI + degraded quality forever.
    // 2. Fail OVER to OpenAI so validation SURVIVES the incident instead of
    //    dying. The founder's Claude-first preference still holds on the happy
    //    path; this only fires when Anthropic itself is down.
    // The founder's own key refusing (no credit, revoked) is theirs to fix,
    // not a platform incident, and has no fallback on our bill.
    if (userKey) throw new Error(`Your Anthropic key: ${res.status} ${errText.slice(0, 180)}`)
    void maybeAlertOpsCritical("idea-validation (v3 llm)", `Anthropic ${res.status}: ${errText.slice(0, 200)}`)
    try {
      return await callOpenAIFallback(args, `Anthropic ${res.status}`)
    } catch (fallbackErr) {
      throw new Error(
        `Anthropic ${res.status}: ${errText.slice(0, 180)} | OpenAI fallback failed: ${(fallbackErr as Error)?.message ?? "unknown"}`,
      )
    }
  }

  const data = await res.json()
  let text = ""
  for (const block of data.content ?? []) {
    if (block.type === "text") text += block.text
  }

  const result: LLMCallResult = {
    text,
    inputTokens: data.usage?.input_tokens ?? 0,
    outputTokens: data.usage?.output_tokens ?? 0,
    cacheReadInputTokens: data.usage?.cache_read_input_tokens ?? 0,
    cacheCreationInputTokens: data.usage?.cache_creation_input_tokens ?? 0,
    modelUsed: data.model ?? args.model,
  }

  recordUsage({
    provider: "anthropic",
    model: result.modelUsed,
    purpose: `idea-validation.${args.label ?? "call"}`,
    input:      result.inputTokens,
    output:     result.outputTokens,
    cacheRead:  result.cacheReadInputTokens,
    cacheWrite: result.cacheCreationInputTokens,
    meta: args.meta,
    keySource: userKey ? "user" : "platform",
  })

  // Cache hits were measured, returned by the API, and then dropped on the
  // floor — which is how the whole pipeline ran for months with caching wired
  // into one call out of seven and nobody able to see it. One line per call is
  // enough to tell, from the logs, whether a prompt cache is doing anything.
  if (args.cacheableContext) {
    console.log(
      `[v3.llm] ${args.label ?? "call"} in=${result.inputTokens} out=${result.outputTokens} ` +
      `cacheRead=${result.cacheReadInputTokens} cacheWrite=${result.cacheCreationInputTokens}`,
    )
  }

  return result
}

/**
 * OpenAI fallback for callLLM — fires ONLY when Anthropic fails (credits /
 * outage). Plain chat completion: no cache_control / web_search / thinking
 * (those are Anthropic-only, so a fallback section runs without live search).
 * Returns the same LLMCallResult shape so every V3 stage is unaffected.
 */
async function callOpenAIFallback(args: LLMCallArgs, reason: string): Promise<LLMCallResult> {
  const apiKey = process.env.OPENAI_API_KEY
  if (!apiKey) throw new Error("OPENAI_API_KEY missing — no fallback provider")
  const model = process.env.OPENAI_CHAT_MODEL ?? REGISTRY.openai.chat
  // eslint-disable-next-line no-console
  console.warn(`[v3-llm] ${reason} — falling back to OpenAI (${model})`)

  const userText = [args.cacheableContext, args.userPrompt].filter(Boolean).join("\n\n")
  // gpt-5.x is a reasoning model — reasoning tokens share the completion budget,
  // so give a generous ceiling to avoid truncating a big section.
  const maxCompletionTokens = Math.max(args.maxTokens ?? 8_000, 12_000)

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), pickTimeoutMs(args))
  try {
    const res = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model,
        // gpt-5.x reasoning models reject a custom temperature (400) — omit it.
        ...(isReasoningOpenAI(model) ? {} : { temperature: args.temperature ?? 0.4 }),
        max_completion_tokens: maxCompletionTokens,
        messages: [
          ...(args.systemPrompt ? [{ role: "system", content: args.systemPrompt }] : []),
          { role: "user", content: userText },
        ],
      }),
      signal: controller.signal,
    })
    if (!res.ok) {
      const t = await res.text().catch(() => "")
      throw new Error(`OpenAI ${res.status}: ${t.slice(0, 200)}`)
    }
    const data = await res.json()
    const text = data.choices?.[0]?.message?.content ?? ""
    const out: LLMCallResult = {
      text,
      inputTokens: data.usage?.prompt_tokens ?? 0,
      outputTokens: data.usage?.completion_tokens ?? 0,
      cacheReadInputTokens: 0,
      cacheCreationInputTokens: 0,
      modelUsed: data.model ?? model,
    }
    recordUsage({
      provider: "openai",
      model: out.modelUsed,
      purpose: `idea-validation.${args.label ?? "call"}.fallback`,
      input:  out.inputTokens,
      output: out.outputTokens,
      meta: args.meta,
    })
    return out
  } finally {
    clearTimeout(timer)
  }
}

// ── Model + pricing helpers ────────────────────────────────────────────

/**
 * The tags this pipeline uses, resolved from the one registry in
 * src/lib/ai/models.ts.
 *
 * This used to be a second `MODELS` const with its own env reads and its own
 * literals — a registry shadowing the registry. Two sources of truth for the
 * same question is how "set the model once" became "set it in nine places and
 * hope", and how an Opus id ended up on sections that were costed as Sonnet.
 *
 * "opus" is kept as the TAG because that is what SECTION_MODEL_OVERRIDES and
 * the help pages call the top tier, but it resolves to the registry's deep
 * tier — Sonnet 5 unless ANTHROPIC_DEEP_MODEL says otherwise.
 */
export const MODELS = {
  haiku:  REGISTRY.anthropic.haiku,
  sonnet: REGISTRY.anthropic.sonnet,
  opus:   REGISTRY.anthropic.deep,
} as const

export type ModelTag = keyof typeof MODELS

/** Resolve a tag like "opus" to the actual model id. */
export function resolveModel(tag: ModelTag): string {
  return MODELS[tag]
}

/**
 * Token-cost table per million tokens. Used by the orchestrator to compute
 * per-section + per-run cost for admin visibility + the report blob.
 *
 * Cache hits are billed at ~0.1x of input rate (Anthropic prompt cache pricing).
 */
const PRICES_PER_MILLION = {
  "claude-haiku-4-5-20251001": { input: 0.80, output: 4.00 },
  "claude-sonnet-4-6":         { input: 3.00, output: 15.00 },
  "claude-opus-4-7":           { input: 15.00, output: 75.00 },
} as const

export function costForCall(args: {
  modelUsed: string
  inputTokens: number
  outputTokens: number
  cacheReadInputTokens: number
  cacheCreationInputTokens: number
}): number {
  // Match by prefix in case Anthropic returns a versioned model id.
  const key = (Object.keys(PRICES_PER_MILLION) as (keyof typeof PRICES_PER_MILLION)[])
    .find((k) => args.modelUsed.startsWith(k))
  if (!key) return 0
  const p = PRICES_PER_MILLION[key]
  const inputCost = (args.inputTokens / 1_000_000) * p.input
  const outputCost = (args.outputTokens / 1_000_000) * p.output
  const cacheReadCost = (args.cacheReadInputTokens / 1_000_000) * (p.input * 0.1)
  const cacheCreateCost = (args.cacheCreationInputTokens / 1_000_000) * (p.input * 1.25)
  return inputCost + outputCost + cacheReadCost + cacheCreateCost
}
