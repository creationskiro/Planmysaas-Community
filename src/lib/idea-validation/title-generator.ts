/**
 * Idea title auto-generator — 1-shot Haiku call producing a 4-7 word label.
 * ───────────────────────────────────────────────────────────────────────────
 * Per `docs/idea-validation/10-UNIFIED-ENTRY-FLOW.md`, the Idea directory
 * shows `Idea.title` instead of a truncated `rawInput` substring. This
 * helper produces that title from the raw text using Haiku 4.5 (~1-3s,
 * ~10 input tokens, ~30 output tokens — sub-cent cost).
 *
 * Where it's called:
 *   • `/api/ideas/[id]/run-v2/route.ts` — best-effort fire-and-forget at run
 *     start, so the title is ready by the time the user looks at the
 *     directory after the validation completes.
 *
 * Failure semantics:
 *   • Never throws — returns null on any failure. Caller ignores nulls.
 *   • If the title already exists on the Idea row, callers should skip this
 *     to avoid overwriting a user-edited title.
 *   • Refusal-friendly system prompt — Haiku will return null if rawInput
 *     is hostile / empty / nonsensical rather than fabricating a title.
 */

import { ANTHROPIC_API_VERSION } from "@/lib/ai/router"
import { recordAnthropicResponse } from "@/lib/ai/usage"

const TITLE_MODEL = process.env.ANTHROPIC_HAIKU_MODEL ?? "claude-haiku-4-5-20251001"
const TIMEOUT_MS = 8_000
const MAX_OUTPUT_TOKENS = 80

const SYSTEM_PROMPT = [
  "You produce a 4-7 word title that summarises a SaaS idea description.",
  "RULES:",
  "  · Output ONLY the title text. No quotes, no JSON, no prose, no markdown.",
  "  · 4-7 words. Sentence case (capitalise first word + proper nouns).",
  "  · Concrete > abstract: 'AI tax assistant for Polish accountants' beats 'AI for accountants'.",
  "  · Lead with the WHO or the WHAT, not generic 'A platform that...'.",
  "  · Skip filler: 'Tool', 'App', 'Platform', 'Solution' rarely earn their slot.",
  "  · If the input is empty, nonsensical, or hostile, respond with exactly: NO_TITLE",
].join("\n")

export interface TitleGenResult {
  /** The generated title, or null on failure / NO_TITLE response. */
  title:     string | null
  /** Wall-clock elapsed ms. */
  elapsedMs: number
  /** Set when generation failed. */
  error:     string | null
}

/**
 * Generate a 4-7 word title from raw idea text. Returns null on any failure
 * (caller persists when non-null).
 */
export async function generateIdeaTitle(rawInput: string): Promise<TitleGenResult> {
  const t0 = Date.now()

  if (!rawInput || rawInput.trim().length < 20) {
    return { title: null, elapsedMs: Date.now() - t0, error: "input_too_short" }
  }

  const apiKey = process.env.ANTHROPIC_API_KEY
  if (!apiKey) {
    return { title: null, elapsedMs: Date.now() - t0, error: "api_key_missing" }
  }

  // Trim very long inputs — first 600 chars is enough for a title, saves
  // tokens, prevents the model from getting lost in long intake answers.
  const trimmed = rawInput.length > 600 ? rawInput.slice(0, 600) + "…" : rawInput

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS)

  try {
    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method:  "POST",
      signal:  controller.signal,
      headers: {
        "content-type":      "application/json",
        "x-api-key":         apiKey,
        "anthropic-version": ANTHROPIC_API_VERSION,
      },
      body: JSON.stringify({
        model:       TITLE_MODEL,
        max_tokens:  MAX_OUTPUT_TOKENS,
        temperature: 0.3,
        system:      SYSTEM_PROMPT,
        messages: [{ role: "user", content: `Idea:\n${trimmed}\n\nReturn the title.` }],
      }),
    })

    if (!res.ok) {
      return {
        title:     null,
        elapsedMs: Date.now() - t0,
        error:     `http_${res.status}`,
      }
    }

    const json = await res.json() as {
      content?: Array<{ type?: string; text?: string }>
    }
    recordAnthropicResponse(json, { model: TITLE_MODEL, purpose: "idea-validation.title" })
    const text = (json.content ?? [])
      .map((b) => b?.text ?? "")
      .join("")
      .trim()

    if (!text || text === "NO_TITLE") {
      return { title: null, elapsedMs: Date.now() - t0, error: null }
    }

    // Clean: strip surrounding quotes/asterisks, collapse internal whitespace,
    // cap at 160 chars (DB column limit), enforce 4-7 word target softly.
    const cleaned = text
      .replace(/^["'`*_\s]+|["'`*_\s.]+$/g, "")
      .replace(/\s+/g, " ")
      .slice(0, 160)

    if (!cleaned || cleaned.length < 4) {
      return { title: null, elapsedMs: Date.now() - t0, error: "title_too_short" }
    }

    return { title: cleaned, elapsedMs: Date.now() - t0, error: null }
  } catch (e) {
    const err = e as Error & { name?: string }
    const reason =
      err.name === "AbortError" ? "timeout" : err.message || "unknown_error"
    return { title: null, elapsedMs: Date.now() - t0, error: reason }
  } finally {
    clearTimeout(timer)
  }
}
