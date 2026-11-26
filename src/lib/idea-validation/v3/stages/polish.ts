/**
 * Stage 5.5: POLISH — final plain-English pass before persist.
 * ───────────────────────────────────────────────────────────────────────────
 * Runs after Critique + (optional) Refine, before Persist. Single Haiku call
 * that does 3 jobs in one shot:
 *
 *   1. TL;DR generation — produces a one-sentence (40-200 char) takeaway in
 *      plain English. Required for every section.
 *
 *   2. "This week" actions — extracts or generates 3 concrete actions the
 *      founder can do this week. Each: verb-led, specific quantity, specific
 *      outcome. Max 25 words per action.
 *
 *   3. Banned-word scan + auto-rewrite — scans the section content for
 *      consultant-jargon (the BANNED_WORDS list from style-guide.ts). If
 *      hits found, rewrites the entire content in plain English.
 *
 * Cost: ~$0.01 per section × 30 sections = $0.30 added per run. Trade-off
 * accepted because:
 *   - Without this stage, the section schemas don't have tldr or thisWeek
 *     fields, so the model's TL;DR instruction has nowhere to go.
 *   - Banned-word filter only matters POST-output (system-prompt rules drift).
 *   - Combining 3 jobs in one Haiku call vs 3 separate calls saves 2/3 of
 *     the overhead tokens.
 *
 * Why Haiku not Sonnet: this is a formatting / extraction / rewrite job,
 * not deep reasoning. Haiku 4.5 handles it well at 5x lower cost.
 *
 * Failure mode: non-fatal. If polish fails or returns garbage, the section
 * ships WITHOUT a TL;DR/actions/jargon-rewrite. UI gracefully handles
 * missing meta (renders just the section body).
 */

import { callLLM, MODELS } from "../llm"
import { BANNED_WORDS, containsBannedWord } from "../style-guide"
import type { ActionItem, PolishInput, PolishOutput, StageMetrics } from "../types"

const POLISH_SYSTEM_PROMPT = `You are polishing a SaaS validation report section for a founder. Three jobs in one call.

JOB 1 — TL;DR
Write a single sentence (40-200 characters) that captures the most important finding for the founder. Use real numbers or names from the content when available. Direct, not hedged.

GOOD: "The market leader owns the accountant market with about $20 million revenue, but two-person practices outside the big cities are an open niche."
BAD:  "The market presents both opportunities and challenges for new entrants."

JOB 2 — THIS WEEK (3 concrete actions)
Extract or write exactly 3 actions the founder can do this week. Each action:
- One sentence. Maximum 25 words.
- Starts with a verb: Talk, Build, DM, Email, Call, Read, Post, Measure, Test, Visit, Write.
- Specific quantity: "5 customers", "10 LinkedIn DMs", "50 in ad spend" (keep the currency the text already uses — never change it).
- Specific outcome: "learn their #1 daily problem", "get 3 trial signups", not "validate the idea".
- Optional 1-sentence "why" if the action's purpose is not obvious.

GOOD: { "text": "DM 10 small-firm Chartered Accountants on LinkedIn this week. Ask what they spend their full day on.", "why": "This finds the 3 most painful problems before you write any code." }
BAD:  { "text": "Engage with potential customers to validate assumptions." }

JOB 3 — JARGON SCAN + REWRITE
Scan the original section content for consultant-jargon. If any of these words/phrases appear, set hadJargon=true AND rewrite the entire content to remove the jargon:

BANNED WORDS: leverage, synergize, synergy, robust, comprehensive, ecosystem, stakeholders, unlock value, best-in-class, going forward, at the end of the day, in today's competitive landscape, paradigm, holistic, scalable solution, cutting-edge, next-generation, world-class, seamless, frictionless, delight, delightful, empower, facilitate, utilize, leveraging, ideate, ideation, bandwidth, circle back, low-hanging fruit, move the needle, north star.

REPLACEMENTS (use these when rewriting):
- leverage → use
- comprehensive → full
- robust → reliable
- ecosystem → group of products
- stakeholders → people who care
- best-in-class → top
- synergize → work together
- facilitate → help
- utilize → use
- empower → help
- holistic → complete
- scalable solution → product that grows with demand
- cutting-edge → new
- seamless → smooth
- paradigm → way of thinking
- unlock value → bring real benefit
- in today's competitive landscape → today
- bandwidth → time
- move the needle → make a real difference
- north star → main goal

When rewriting, KEEP all numbers, company names, and facts exactly the same. Same JSON shape as input. Same length or shorter, never longer.

If no banned words found, set hadJargon=false and leave rewrittenContent out.

VOICE RULES (apply to TL;DR and actions ALWAYS, rewritten content when hadJargon is true):
- One idea per sentence.
- Common English words only.
- Short sentences (12-18 words ideal).
- Numbers paired with meaning, not standalone.
- Direct, friendly. Use "you".
- Time in months ("in 18 months") not vague phrases.

OUTPUT FORMAT (HARD — anything else fails the parse):
Return ONLY a single JSON object. No prose, no markdown fences. Shape:

{
  "tldr": "single sentence, 40-200 chars",
  "thisWeek": [
    { "text": "verb-led action ≤25 words", "why": "optional 1-sentence why" },
    { "text": "...", "why": "..." },
    { "text": "...", "why": "..." }
  ],
  "hadJargon": false,
  "jargonHits": ["leverage", "robust"],
  "rewrittenContent": { ...same shape as input... }    // only when hadJargon is true
}
`

function parsePolishJson(raw: string, originalContent: unknown): PolishOutput | null {
  let text = raw.trim()
  if (text.startsWith("```")) {
    text = text.replace(/^```(?:json)?\s*/, "").replace(/\s*```$/, "").trim()
  }
  const first = text.indexOf("{")
  const last = text.lastIndexOf("}")
  if (first >= 0 && last > first) text = text.slice(first, last + 1)

  try {
    const parsed = JSON.parse(text) as Record<string, unknown>

    // TL;DR — enforce 40-200 char range. If model went out of bounds, clamp.
    let tldr = typeof parsed.tldr === "string" ? parsed.tldr.trim() : ""
    if (tldr.length < 40) {
      // Too short to be useful — return null so the caller knows polish failed.
      return null
    }
    if (tldr.length > 200) tldr = tldr.slice(0, 197) + "..."

    // This week — must be exactly 3 items.
    const thisWeekRaw = Array.isArray(parsed.thisWeek) ? parsed.thisWeek : []
    const thisWeek: ActionItem[] = []
    for (const a of thisWeekRaw) {
      if (typeof a !== "object" || a === null) continue
      const item = a as Record<string, unknown>
      if (typeof item.text !== "string" || item.text.trim().length < 8) continue
      thisWeek.push({
        text: item.text.trim().slice(0, 240),
        why: typeof item.why === "string" && item.why.trim().length > 0
          ? item.why.trim().slice(0, 240)
          : undefined,
      })
      if (thisWeek.length === 3) break
    }
    if (thisWeek.length < 3) {
      // We need exactly 3. Don't synthesise fakes.
      return null
    }

    // Jargon — trust the model's hits, but always do a deterministic re-check
    // ourselves on the ORIGINAL content. If model said no jargon but our
    // scanner found some, escalate to hadJargon=true.
    const modelSaysJargon = parsed.hadJargon === true
    const modelHits = Array.isArray(parsed.jargonHits)
      ? parsed.jargonHits.filter((h): h is string => typeof h === "string")
      : []
    const ourScan = scanContentForJargon(originalContent)
    const hadJargon = modelSaysJargon || ourScan.hit
    const jargonHits = Array.from(new Set([...modelHits, ...ourScan.words]))

    // Rewritten content — only honour if hadJargon AND the model actually
    // provided one. If hadJargon but no rewrite, we'll ship the original
    // and rely on the auto-rewrite fallback (post-process pass).
    let rewrittenContent: unknown | undefined
    if (hadJargon && parsed.rewrittenContent !== undefined && parsed.rewrittenContent !== null) {
      rewrittenContent = parsed.rewrittenContent
    }

    return {
      tldr,
      thisWeek,
      hadJargon,
      jargonHits,
      rewrittenContent,
    }
  } catch {
    return null
  }
}

/**
 * Deterministic scan of a JSON content blob for banned words. Walks every
 * string value in the structure (recursively) and matches case-insensitive
 * against ALL banned words (containsBannedWord only returns the first match
 * per string — we want every offender for the admin log + rewrite hints).
 * Used as a belt-and-braces check on top of the model's own jargon scan.
 */
function scanContentForJargon(content: unknown): { hit: boolean; words: string[] } {
  const hits = new Set<string>()
  function walk(v: unknown): void {
    if (typeof v === "string") {
      const lower = v.toLowerCase()
      for (const banned of BANNED_WORDS) {
        if (lower.includes(banned.toLowerCase())) hits.add(banned)
      }
      return
    }
    if (Array.isArray(v)) {
      for (const item of v) walk(item)
      return
    }
    if (v && typeof v === "object") {
      for (const val of Object.values(v as Record<string, unknown>)) walk(val)
    }
  }
  walk(content)
  return { hit: hits.size > 0, words: [...hits] }
}

export async function runPolishStage(input: PolishInput): Promise<{
  polish: PolishOutput | null
  metrics: StageMetrics
}> {
  const t0 = Date.now()

  const userPrompt = [
    `# Founder idea`,
    input.rawIdea.slice(0, 1_200),
    ``,
    `# Section being polished`,
    `${input.section.key} — ${input.section.label}`,
    ``,
    `# Section content (JSON — same shape you must return if rewriting)`,
    JSON.stringify(input.content, null, 2).slice(0, 10_000),
    ``,
    `Now return the polish JSON. TL;DR, 3 thisWeek actions, jargon scan + rewrite if needed.`,
  ].join("\n")

  try {
    const res = await callLLM({
      systemPrompt: POLISH_SYSTEM_PROMPT,
      userPrompt,
      model: MODELS.haiku,
      maxTokens: 4_000,
      temperature: 0.3,
    })

    const polish = parsePolishJson(res.text, input.content)
    return {
      polish,
      metrics: {
        stage: "polish",
        durationMs: Date.now() - t0,
        inputTokens: res.inputTokens,
        outputTokens: res.outputTokens,
        modelUsed: res.modelUsed,
        ok: polish !== null,
        errorMsg: polish === null ? "Polish JSON missing tldr or thisWeek." : undefined,
      },
    }
  } catch (e) {
    return {
      polish: null,
      metrics: {
        stage: "polish",
        durationMs: Date.now() - t0,
        ok: false,
        errorMsg: (e as Error)?.message ?? "Unknown polish stage error",
      },
    }
  }
}

// Re-export so unit tests can import the deterministic scanner.
export { scanContentForJargon, BANNED_WORDS }
