// ────────────────────────────────────────────────────────────────────────────
// What a model call costs, versioned.
//
// One price book for the whole application. It is versioned because a cost
// recorded in March must keep saying what March cost: if prices are looked up
// at read time, every historical figure silently rewrites itself the day a
// price card changes, and nothing reconciles against an invoice ever again.
// So `costOf()` returns the version alongside the money, and the caller stores
// both.
//
// This replaces the two constants that used to live in idea-validation/cost.ts
// — $3 and $15 per MTok, applied to every model whatever it was. Those are
// Sonnet's prices. While 64 idea sections ran on Opus, costing about $179, the
// app reported them as $36, which is how a five-fold overspend stayed invisible
// for three weeks.
//
// Prices are USD per 1M tokens, from the public price cards. Keep them current.
// ────────────────────────────────────────────────────────────────────────────

/** Bump whenever a price below changes. Stored on every row written under it. */
export const PRICE_VERSION = "2026-10-03"

export interface ModelPrice {
  input: number
  output: number
  /** Anthropic prompt-cache read — about a tenth of input. Without this column
   *  the caching added to Nova and the v3 pipeline cannot be proven to work. */
  cacheRead?: number
  /** Cache write — about 1.25x input, paid once to populate the cache. */
  cacheWrite?: number
}

/**
 * Keyed by model id, matched by longest prefix so dated snapshots
 * ("gpt-5.4-2026-03-05", "claude-haiku-4-5-20251001") price correctly without
 * a row each.
 */
const PRICES: Record<string, ModelPrice> = {
  // ── Anthropic ── checked 2026-10-03 against
  // https://platform.claude.com/docs/en/about-claude/pricing (cacheWrite is
  // the 5-minute write, the only TTL this app uses). Until then every Opus
  // from 4.5 on was booked at the retired Opus 4.1 price — three times too
  // high — and Sonnet 5 at $3/$15 instead of $2/$10. The builder's Developer
  // charges credits from these figures, so they must be the real ones.
  "claude-fable-5-1": { input: 10,   output: 50,  cacheRead: 0.25,  cacheWrite: 12.5 },
  "claude-fable-5":   { input: 10,   output: 50,  cacheRead: 1,     cacheWrite: 12.5 },
  "claude-opus-5-5":  { input: 4,    output: 20,  cacheRead: 0.2,   cacheWrite: 5 },
  "claude-opus-5":    { input: 5,    output: 25,  cacheRead: 0.5,   cacheWrite: 6.25 },
  "claude-opus-4-8":  { input: 5,    output: 25,  cacheRead: 0.5,   cacheWrite: 6.25 },
  "claude-opus-4-7":  { input: 5,    output: 25,  cacheRead: 0.5,   cacheWrite: 6.25 },
  "claude-opus-4-6":  { input: 5,    output: 25,  cacheRead: 0.5,   cacheWrite: 6.25 },
  "claude-opus-4-5":  { input: 5,    output: 25,  cacheRead: 0.5,   cacheWrite: 6.25 },
  "claude-opus-4-1":  { input: 15,   output: 75,  cacheRead: 1.5,   cacheWrite: 18.75 },
  "claude-sonnet-5-5":{ input: 2,    output: 10,  cacheRead: 0.2,   cacheWrite: 2.5 },
  "claude-sonnet-5":  { input: 2,    output: 10,  cacheRead: 0.2,   cacheWrite: 2.5 },
  "claude-sonnet-4-6":{ input: 3,    output: 15,  cacheRead: 0.3,   cacheWrite: 3.75 },
  "claude-sonnet-4-5":{ input: 3,    output: 15,  cacheRead: 0.3,   cacheWrite: 3.75 },
  "claude-haiku-4-5": { input: 1,    output: 5,   cacheRead: 0.1,   cacheWrite: 1.25 },

  // ── OpenAI text ──
  "gpt-5.4-mini":     { input: 0.25, output: 2,   cacheRead: 0.025 },
  "gpt-5.4-nano":     { input: 0.05, output: 0.4, cacheRead: 0.005 },
  "gpt-5.4":          { input: 1.25, output: 10,  cacheRead: 0.125 },
  "gpt-4o-mini":      { input: 0.15, output: 0.6, cacheRead: 0.075 },
  "gpt-4o":           { input: 2.5,  output: 10,  cacheRead: 1.25 },

  // ── OpenAI images ──
  // Billed in image tokens, same shape as text — the images API returns
  // input_tokens / output_tokens in its usage block.
  "gpt-image-2.5":    { input: 8,    output: 30 },

  // ── OpenAI embeddings ──
  "text-embedding-3-small": { input: 0.02, output: 0 },
  "text-embedding-3-large": { input: 0.13, output: 0 },
}

/** Unknown models price at the top tier. A model nobody has priced should show
 *  up as too expensive and get noticed, not as free and get ignored. */
const FALLBACK: ModelPrice = { input: 15, output: 75, cacheRead: 1.5, cacheWrite: 18.75 }

export function priceFor(model: string | null | undefined): ModelPrice {
  if (!model) return FALLBACK
  if (PRICES[model]) return PRICES[model]
  let best: { key: string; price: ModelPrice } | null = null
  for (const [key, price] of Object.entries(PRICES)) {
    if (model.startsWith(key) && (!best || key.length > best.key.length)) best = { key, price }
  }
  return best?.price ?? FALLBACK
}

/** True when this model id is in the book — a row priced by the fallback is
 *  worth surfacing on the dashboard rather than trusting. */
export function isPriced(model: string | null | undefined): boolean {
  if (!model) return false
  if (PRICES[model]) return true
  return Object.keys(PRICES).some(key => model.startsWith(key))
}

export interface TokenCounts {
  input?: number
  output?: number
  cacheRead?: number
  cacheWrite?: number
  /** Billed as output by both providers; counted here so the dashboard can
   *  show how much of the bill is reasoning nobody reads. */
  reasoning?: number
}

/** Dollars for one call, plus the price version that produced the figure. */
export function costOf(model: string | null | undefined, t: TokenCounts): { costUsd: number; priceVersion: string } {
  const p = priceFor(model)
  const perM = (n: number | undefined, rate: number) => ((n ?? 0) / 1_000_000) * rate
  const costUsd =
    perM(t.input, p.input) +
    perM(t.output, p.output) +
    perM(t.reasoning, p.output) +
    perM(t.cacheRead, p.cacheRead ?? p.input) +
    perM(t.cacheWrite, p.cacheWrite ?? p.input)
  return { costUsd, priceVersion: PRICE_VERSION }
}
