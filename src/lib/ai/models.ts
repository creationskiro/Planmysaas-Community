/**
 * Centralized AI model identifiers.
 *
 * Audit Group 9 P0 + Group 7 P1: 28+ callsites across the project routes
 * hardcoded `model: "gpt-5.4"` and `model: "gpt-5.4-mini"` directly. No
 * env override path, no kill-switch, no per-task tuning, and no single
 * place to verify/update if the upstream model name changes.
 *
 * This module is the single source of truth. Every callsite that needs
 * a model id should import the appropriate `MODELS.openai.X` constant
 * (or `MODELS.anthropic.X`) instead of typing the literal string.
 *
 * To change the model used in production: set the corresponding env var
 * (OPENAI_CHAT_MODEL, OPENAI_CHEAP_MODEL, ANTHROPIC_DEEP_MODEL,
 * ANTHROPIC_SONNET_MODEL, ANTHROPIC_HAIKU_MODEL) without
 * touching code. Falls back to the default below if the env var is unset.
 *
 * Note: the literal values below match what the previous hardcoded
 * callsites used. Audit fix #11.2 is a value-preserving codemod — no
 * runtime behavior change. Future tuning of the actual model identifier
 * is a separate decision (and a separate audit fix).
 */

export const MODELS = {
  openai: {
    /** Primary chat model — used for all heavy generation tasks.
     *  gpt-5.4-mini provides production architecture quality at 80% lower cost
     *  and 6x faster latency than gpt-5.4. Override via OPENAI_CHAT_MODEL env. */
    chat:  process.env.OPENAI_CHAT_MODEL  ?? "gpt-5.4-mini",
    /** Cheap/fast model — used for lightweight inference (idea improve,
     *  detect gaps, suggest tags, doc generation, JSON repair). */
    cheap: process.env.OPENAI_CHEAP_MODEL ?? "gpt-5.4-mini",
  },
  anthropic: {
    // Alias of `deep`, kept for the call sites that say "chat". NOTE: modern
    // Claude models reject temperature/top_p + budget_tokens (400) and use
    // adaptive thinking — the router's callAnthropic handles this via
    // isModernClaude.
    //
    // Reads ANTHROPIC_DEEP_MODEL, not ANTHROPIC_CHAT_MODEL. The two used to be
    // the same variable with opposite meanings: this line defaulted it to Opus,
    // while eight other call sites — the idea-validation section model, the v3
    // "sonnet" tier, project chat, growth generate, scrape-platform, the course
    // generator and the Anthropic router's own default — read the SAME variable
    // defaulting it to Sonnet. Setting it to an Opus id to give Nova a better
    // model therefore moved the entire Anthropic surface onto Opus silently.
    //
    // It is not theoretical: IdeaSection.modelUsed records 64 sections run on
    // claude-opus-5 that were designed for Sonnet, costing $179 where Sonnet
    // would have cost $36 — more than half the validation bill, for sections
    // whose own config file says "sonnet — the default; rarely need to set".
    chat: process.env.ANTHROPIC_DEEP_MODEL ?? "claude-sonnet-5",
    /** Nova's "fast" tier — turns that only read and summarise. Sonnet rather
     *  than Haiku: with the system prompt and tool definitions now cached,
     *  input is mostly cache reads, so a weaker model no longer pays for how
     *  much worse its answers were. */
    fast: process.env.ANTHROPIC_FAST_MODEL ?? "claude-sonnet-5",
    /** Everything else Nova does — reasoning, editing, proposing. */
    standard: process.env.ANTHROPIC_STANDARD_MODEL ?? "claude-sonnet-5",
    /** The deep tier: the most capable model any call site may reach for.
     *  Every "this one deserves the best model" site points here instead of
     *  naming a model, so raising or lowering the ceiling is one edit.
     *
     *  It defaults to Sonnet 5, not Opus. Opus is roughly five times Sonnet's
     *  price, so it is opt-in: set ANTHROPIC_DEEP_MODEL to an Opus id and
     *  every deep site moves together, deliberately and visibly. Nothing in
     *  this codebase reaches Opus unless someone sets that variable. */
    deep: process.env.ANTHROPIC_DEEP_MODEL ?? "claude-sonnet-5",
    /** The workhorse: everything that is not verdict-class. Most of the
     *  idea-validation pipeline is meant to run here, and its cost assumptions
     *  are written against Sonnet pricing. Has its own variable so that raising
     *  the Opus tier cannot drag it along. */
    sonnet: process.env.ANTHROPIC_SONNET_MODEL ?? "claude-sonnet-4-6",
    /** Extraction, formatting and synthesis of already-fetched material. */
    haiku: process.env.ANTHROPIC_HAIKU_MODEL ?? "claude-haiku-4-5-20251001",
    /** The builder's Developer, which writes the founder's app (owner's
     *  decision, 2026-10-03: Opus). Its own variable because the founder pays
     *  for it by usage — what it costs us, plus a margin, in credits
     *  (lib/builder/developer/pricing.ts) — so moving it must never ride along
     *  with another tier. */
    builder: process.env.ANTHROPIC_BUILDER_MODEL ?? "claude-opus-5-5",
  },
} as const

export type OpenAIModelKey = keyof typeof MODELS.openai
export type AnthropicModelKey = keyof typeof MODELS.anthropic

/**
 * Modern Claude models (Opus/Sonnet/Fable 5, Opus 4.7/4.8) REJECT a custom
 * `temperature`/`top_p` and `budget_tokens` with a 400, and use adaptive
 * thinking. Classic models (Sonnet/Opus 4.6, Haiku 4.5, older) still accept
 * them. Any code that builds an Anthropic request body must gate those fields
 * on this so switching ANTHROPIC_DEEP_MODEL to an Opus id doesn't 400.
 */
export function isModernClaude(model: string | undefined | null): boolean {
  return /claude-(fable-5|mythos-5|opus-5|sonnet-5|opus-4-7|opus-4-8)/i.test(model ?? "")
}

/**
 * OpenAI reasoning models (gpt-5.x, o-series) reject any `temperature` != 1
 * with a 400. Any code that builds an OpenAI chat request must omit temperature
 * for these. Same class as isModernClaude, for the other provider.
 */
export function isReasoningOpenAI(model: string | undefined | null): boolean {
  return /^(gpt-5|o1|o3|o4)/i.test(model ?? "")
}
