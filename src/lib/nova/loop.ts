/**
 * Nova agent loop (spec §3, §22, §25).
 *
 * Wraps Vercel AI SDK v6 `streamText` with our:
 *   - Tool registry (src/lib/nova/tools/) — already filtered by permission
 *   - prepareStep mutator (§3.0)  — model routing + context compaction
 *   - stopWhen predicates (§25)   — step count + cost cap
 *   - onStepFinish hook            — persist NovaTurn rows
 *   - onFinish hook                — credit charge (placeholder for #4.x)
 *
 * This file is the ONLY place `streamText` should be imported. Routes call
 * `runNovaLoop()` and consume the returned stream.
 *
 * Non-negotiables (src/lib/nova/README.md):
 *   - all model calls go through src/lib/ai/router.ts ... EXCEPT this one.
 *     The router is a custom wrapper for legacy generators; the AI SDK's
 *     `streamText` is the new standard for tool-using turns. Provider
 *     creds (ANTHROPIC_API_KEY, OPENAI_API_KEY) come from env, same as
 *     the router uses.
 *   - tools never throw — the adapter converts errors to tagged values.
 *   - persistence happens in the onStepFinish/onFinish hooks (added next).
 */

import { streamText, stepCountIs, type ModelMessage, type LanguageModel } from "ai"
import { anthropic, createAnthropic } from "@ai-sdk/anthropic"
import { MODELS } from "@/lib/ai/models"

import { getToolsForContext } from "./tools/registry"
import { toolsForAISDK } from "./tools/adapter"
import { selectTools } from "./tools/select"
import { buildCapabilityIndex } from "./tools/catalogue"
import "./tools"  // side-effect: register all tools
import type { ToolContext, HITLMode } from "./tools/types"
import { persistTurn, bumpSessionTotals } from "./persistence"
import { aiSdkTokens, recordUsage } from "@/lib/ai/usage"
import { billRunQuietly } from "@/lib/credits/ledger"
import { costOf } from "@/lib/ai/pricing"

// ─── Tier → model resolution (§28.2 v3.4 — heuristic only, no LLM call) ──

export type Tier = "fast" | "standard" | "premium"

/**
 * Heuristic tier classifier (§34.4). No LLM call — keyword scan over the
 * latest user message + tool intent. Avoids the cost of "tier-selector"
 * agents.
 */
export function classifyTier(input: {
  userMessage: string
  toolsToUse?: readonly string[]
}): Tier {
  const msg = input.userMessage.toLowerCase()
  const toolsToUse = input.toolsToUse ?? []

  // Fast is for turns that only read, never for short ones. Length was the
  // original test and it is a bad proxy for difficulty: "a project kya hai" is
  // eighteen characters and needs the whole project in mind to answer well. It
  // went to Haiku, and the answer read like it.
  if (toolsToUse.length > 0 && toolsToUse.every(t => t.endsWith(".read"))) return "fast"

  // Premium: explicit deep-work keywords or generative tools selected
  if (/\b(deeply|comprehensive|critique|architect|debate|trade.?off|pivot|strategy)\b/.test(msg)) return "premium"
  if (toolsToUse.some(t => t === "agent.spawn" || t.includes(".regenerate"))) return "premium"

  return "standard"
}

/**
 * Resolve the LanguageModel instance for a tier. We use the existing
 * MODELS registry (src/lib/ai/models.ts) so the env-overridable model IDs
 * are honored — single source of truth for the actual model strings.
 *
 * P3.3 — when `apiKey` is supplied (BYOK / ACP), we build a per-call
 * Anthropic provider with that key instead of using the default one
 * (which reads ANTHROPIC_API_KEY from env).
 */
export function modelForTier(tier: Tier, apiKey?: string): LanguageModel {
  const provider = apiKey ? createAnthropic({ apiKey }) : anthropic
  switch (tier) {
    case "fast":
      // Cheapest + fastest for short turns and pure-read tool calls.
      return provider(MODELS.anthropic.fast)
    case "premium":
      // Deep analytical / generative work.
      return provider(MODELS.anthropic.chat)
    case "standard":
    default:
      // The bulk of conversational turns. Kept on Anthropic so tool use
      // behaves consistently across tiers.
      return provider(MODELS.anthropic.standard)
  }
}

// ─── HITL → max-step mapping ──────────────────────────────────────────

/**
 * How many tool-use steps the loop is allowed to take before forcing a
 * stop. Tighter modes get fewer steps so the user retains control.
 */
function maxStepsForHITL(hitl: HITLMode): number {
  switch (hitl) {
    case "step-by-step": return 1   // one tool, then stop for user
    case "checkpoint":   return 4
    case "co-pilot":     return 4
    case "gate-only":    return 8
    case "smart-auto":   return 10
    case "full-auto":    return 20
    case "custom":       return 10  // custom defaults to standard
    default:             return 10
  }
}

// ─── Loop input + output ──────────────────────────────────────────────

export interface RunNovaLoopArgs {
  /** Per-call context (verified by the route). */
  ctx: ToolContext

  /** Prior conversation turns (will be replayed to the model). */
  history: ModelMessage[]

  /** Latest user message (appended to history before the model call). */
  userMessage: string

  /**
   * Optional file attachments for multimodal turns. Each entry is a
   * pre-validated NovaFile pulled from the DB by the route handler — the
   * loop trusts the caller has already verified ownership + expiry +
   * MIME safety. We attach them as content parts on the user message
   * so Claude vision/PDF/text parsing kicks in.
   */
  attachments?: Array<{
    mimeType: string
    /**
     * Base64 of the file's bytes, read server-side by the route handler.
     *
     * This used to be a public blob URL for the provider to fetch, which is
     * why the R2 bucket had to be world-readable — an unguessable path was
     * the only thing protecting a founder's private file. Inline bytes cost a
     * third more payload and let the bucket stay private.
     */
    base64:   string
    /** Display name for the model's context (and audit logs). */
    filename: string
  }>

  /** Pre-built system prompt (founder context + memory injected upstream). */
  systemPrompt: string

  /**
   * Override tier classification. If unset, classifyTier() picks one based
   * on message + tool intent.
   */
  tier?: Tier

  /**
   * Optional abort signal (for client-disconnect cancellation in streaming
   * routes). Wired through to streamText's `abortSignal`.
   */
  signal?: AbortSignal

  /**
   * Pre-resolved tool list. When provided, REPLACES the sync registry
   * lookup — caller is responsible for filtering by ctx. Used by routes
   * that need to merge external MCP tools (P3.1) before the loop starts.
   */
  extraTools?: import("./tools/types").AnyNovaTool[]

  /**
   * Optional per-call Anthropic API key (P3.3 BYOK / ACP). When set,
   * the loop uses a fresh Anthropic provider scoped to this key instead
   * of the platform default. Resolved upstream via resolveAnthropicAuth().
   */
  anthropicApiKey?: string
}

/**
 * Spin up a streaming agent turn. Returns the AI SDK stream object — caller
 * is responsible for piping it to a Response.
 */
export function runNovaLoop(args: RunNovaLoopArgs) {
  const { ctx, history, userMessage, systemPrompt, signal, attachments } = args

  // Build the user turn — multimodal when attachments are present, plain
  // string otherwise. AI SDK accepts `content: string | Array<Part>` for
  // user role. Image/PDF parts use the file URL directly; text-like
  // attachments are inlined as text blocks (Claude reads them as such).
  // Use a cast for the multimodal branch — UserContent's exact union is
  // narrower than the AI SDK's superset, but the parts we build are valid
  // members of it.
  const messages: ModelMessage[] = [...history]

  if (!attachments || attachments.length === 0) {
    // Cast to ModelMessage — AI SDK's ModelMessage union doesn't narrow
    // content by role at the call-site, so a plain-string content here
    // gets typed as the broader union and rejected. Same cast we already
    // use on the multimodal branch below.
    messages.push({ role: "user", content: userMessage } as ModelMessage)
  } else {
    const parts: Array<
      | { type: "text"; text: string }
      | { type: "image"; image: string }
      | { type: "file"; data: string; mediaType: string; filename?: string }
    > = []
    if (userMessage && userMessage.trim()) {
      parts.push({ type: "text", text: userMessage })
    }
    for (const att of attachments) {
      if (!att.base64) continue
      if (att.mimeType.startsWith("image/")) {
        parts.push({ type: "image", image: att.base64 })
      } else {
        // PDF + text-like — file part. The AI SDK passes these as native
        // content blocks to providers that support them (Anthropic PDFs);
        // for text the model reads them as plain content.
        parts.push({ type: "file", data: att.base64, mediaType: att.mimeType, filename: att.filename })
      }
    }
    if (parts.length === 0) {
      messages.push({ role: "user", content: userMessage } as ModelMessage)
    } else {
      // Cast to ModelMessage — our parts are a structural subset of
      // UserContent (TextPart | ImagePart | FilePart). TS can't infer
      // the narrowing through our local union literal so we assert here.
      messages.push({ role: "user", content: parts } as ModelMessage)
    }
  }

  // Pull the tool subset for this context (mode + capabilities filtered).
  // When extraTools is supplied (P3.1 — external MCP merge), use it as-is;
  // the caller has already done the registry+capability filtering.
  const availableTools = args.extraTools ?? getToolsForContext(ctx)

  // Triage before the turn: carry the tools this message could plausibly need,
  // not all 41. Their definitions were ~70% of a turn's input tokens, and most
  // of them are irrelevant to any given question. Rules, not a model call — a
  // router that costs an LLM call to avoid an LLM call saves nothing.
  const selection = selectTools({ available: availableTools, userMessage })
  const novaTools = selection.tools
  const tools = toolsForAISDK(novaTools, ctx)

  if (selection.droppedCount > 0) {
    console.log(
      `[nova.tools] ${novaTools.length}/${availableTools.length} carried ` +
      `(groups: ${selection.groups.join(",")})`,
    )
  }

  // Nova is told about every capability it has, whether or not the definition
  // is loaded this turn. Without this, a tool triage left out is a tool it
  // believes it does not have — which is how it came to tell a founder it had
  // no access to their own project list.
  const capabilityIndex = buildCapabilityIndex({ all: availableTools, loaded: novaTools })

  // Tier resolution — explicit override beats heuristic.
  const toolNames = novaTools.map(t => t.name)
  const tier = args.tier ?? classifyTier({ userMessage, toolsToUse: toolNames })
  const model = modelForTier(tier, args.anthropicApiKey)

  const maxSteps = maxStepsForHITL(ctx.hitlMode)

  // Resolve the model identifier string for persistence (separate from
  // the LanguageModel instance used by streamText). Best-effort — empty
  // if we can't introspect.
  const modelLabel = (model as { modelId?: string }).modelId ?? `tier:${tier}`

  // ── Persist the user turn BEFORE the model runs (so we have the row
  //    even if the model fails). ───────────────────────────────────────
  if (ctx.sessionId) {
    void persistTurn({
      sessionId: ctx.sessionId,
      role:      "user",
      content:   { text: userMessage },
    })
  }

  // The actual loop. stopWhen is an OR of predicates — first match terminates.
  // The system prompt and the tool definitions are byte-identical on every
  // turn of a session — together roughly 12k tokens of the ~14k a simple
  // question was costing — and they were being re-sent, and re-billed, each
  // time. Marking the system message as a cache breakpoint tells Anthropic to
  // reuse that prefix instead: a cache read is a fraction of the price of the
  // same tokens sent fresh.
  //
  // It goes on a system MESSAGE rather than the `system` option because that
  // is the only shape that can carry providerOptions.
  // Two system blocks, and the order matters. The first is identical on every
  // turn of a session and carries the cache breakpoint. The capability index
  // changes with whichever tools were triaged in, so it goes AFTER the
  // breakpoint — folded into the cached block it would change the prefix on
  // every turn and the cache would never hit at all.
  const cachedMessages = [
    {
      role: "system" as const,
      content: systemPrompt,
      providerOptions: { anthropic: { cacheControl: { type: "ephemeral" as const } } },
    },
    ...(capabilityIndex ? [{ role: "system" as const, content: capabilityIndex }] : []),
    ...messages,
  ]

  return streamText({
    model,
    messages: cachedMessages as never,
    tools,
    stopWhen: stepCountIs(maxSteps),
    abortSignal: signal,

    // Per-step persistence — captures both the assistant text AND any
    // tool calls/results in the turn. Best-effort; never throws.
    onStepFinish: async (step) => {
      if (!ctx.sessionId) return
      void persistTurn({
        sessionId: ctx.sessionId,
        role:      "assistant",
        content: {
          text:        step.text,
          toolCalls:   step.toolCalls   as unknown[] | undefined,
          toolResults: step.toolResults as unknown[] | undefined,
        },
        tokensIn:  step.usage?.inputTokens,
        tokensOut: step.usage?.outputTokens,
        modelUsed: modelLabel,
      })

      // One ledger row per model call. A step IS a call — the loop takes
      // several per turn once tools are involved, and recording only the
      // final one would undercount a tool-heavy turn by most of its cost.
      // The AI SDK's inputTokens already includes cached tokens — aiSdkTokens
      // splits them out so a cached prompt is not billed twice, and keeps the
      // cache columns that prove the prompt caching wired into this loop works.
      recordUsage({
        provider: "anthropic",
        model:    step.response?.modelId ?? modelLabel,
        purpose:  "nova.turn",
        ...aiSdkTokens(step.usage),
        // Only this call runs on a founder's own key; the rest of the turn —
        // sub-agents, compaction, memory embeddings — stays on ours.
        keySource: args.anthropicApiKey ? "user" : "platform",
        meta: { workspaceId: ctx.workspaceId, userId: ctx.userId, projectId: ctx.projectId },
      })
    },

    // End-of-turn aggregation — bump the session totals so /cost is accurate.
    onFinish: async (final) => {
      // Metered credits: a finished turn is billed — its model calls on our
      // key, its sub-agents, its embeddings (a no-op on fixed credits).
      if (ctx.workspaceId) {
        void billRunQuietly({ workspaceId: ctx.workspaceId, action: "nova.chat", userId: ctx.userId, projectId: ctx.projectId ?? null })
      }
      if (!ctx.sessionId) return
      // totalUsage, not usage: `usage` is only the last step of the turn.
      const tokens = (final.totalUsage?.inputTokens ?? 0) + (final.totalUsage?.outputTokens ?? 0)
      // Session totals now carry a real figure. `addCostUsd: 0` sat here for
      // months with a note saying it would be populated "when credit ledger
      // integration lands" — which is why /cost reported $0.00 on every
      // session while the price book existed one import away.
      void bumpSessionTotals({
        sessionId:  ctx.sessionId,
        addTokens:  tokens,
        addCostUsd: costOf(modelLabel, aiSdkTokens(final.totalUsage)).costUsd,
      })
    },
  })
}

// ─── Re-exports (lets routes import everything from one place) ────────

export type { ToolContext } from "./tools/types"
export { getToolsForContext, listTools } from "./tools/registry"

