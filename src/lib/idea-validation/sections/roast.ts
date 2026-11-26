/**
 * Cross-cutting — Roast (Full Report only)
 * ───────────────────────────────────────────────────────────────────────────
 * The brutal-but-kind honest assessment a real friend would write at 11pm
 * after looking at all your validation findings together. Not a critique
 * essay — punchy, specific, called-out-by-name.
 *
 * Why a separate section from quick-verdict:
 *   • Verdict is a categorical decision aid (BUILD_NOW / etc.) — must stay
 *     terse + structured for the top card.
 *   • Roast is a longer-form HONEST narrative the founder can read once
 *     and remember. Voice matters; structure doesn't.
 *
 * Tone calibration (intentionally tight):
 *   • Brutal = points out specific, evidence-backed weaknesses by name
 *   • Kind   = doesn't insult the founder personally; doesn't catastrophise
 *   • Both   = the kind of feedback a senior peer gives, not a coach selling
 *              encouragement nor an internet stranger flexing
 *
 * Distribution intent: every Full Report includes a roast even when verdict
 * is BUILD_NOW. The role of the roast is to find the 2-3 things they're
 * underweighting so they walk into the build with eyes open.
 *
 * Output also lifts the `text` field up to Idea.roastText (DB column) so
 * the report header card can show it without re-fetching the section.
 */

import { z } from "zod"
import type { SectionDef } from "./types"
import { parseAiJson } from "./parse-json"
import { tolerantParse } from "./tolerant-parse"
import { compressUpstream } from "./upstream-digest"

export const roastSchema = z.object({
  /** 4-7 sentence honest narrative. The headline output. */
  text: z.string().min(80).max(8000),
  /** Top 3-5 punches — specific, evidence-cited weaknesses. */
  brutalPoints: z.array(z.object({
    point: z.string().min(0).max(8000),
    /** Which validation section this stems from (problem-validation, etc.) */
    citedSection: z.string().nullable().default(null),
    /** Severity hint for the UI's color treatment. */
    severity: z.enum(["minor", "moderate", "major"]).catch("moderate"),
  })).min(2).max(6),
  /**
   * The same content reframed kindly — not softer, just empathetic. Some
   * founders need the brutal first; others reach for kindAlternative when
   * they're ready to act. UI exposes a toggle.
   */
  kindAlternative: z.string().min(80).max(8000),
  /** One sentence that captures the roast's core thesis (used in card preview). */
  oneLineThesis: z.string().min(15).max(8000),
})

export type RoastContent = z.infer<typeof roastSchema>

export const roastDef: SectionDef = {
  key: "roast",
  label: "Honest roast",
  phase: 5,
  // Full Report only — paid tier deliverable.
  tiers: ["full"],
  dependencies: [
    "problem-validation",
    "tam-sam-som",
    "competitive-landscape",
    "legal-regulatory",
    "quick-verdict",
  ],
  maxBudgetTokens: 12_000,

  buildPrompt(ctx) {
    return {
      systemPrompt: [
        "You write the 'honest roast' of a SaaS idea after a senior peer reviews the validation findings.",
        "",
        "VOICE — get this exactly right or the section fails:",
        "  · Brutal in CONTENT (specific, evidence-cited, points out the thing the founder is underweighting).",
        "  · Kind in TONE (you're a friend at 11pm, not an internet stranger flexing).",
        "  · NEVER attack the founder personally ('you don't understand', 'you're naive').",
        "  · ALWAYS attack the IDEA as it stands ('this segment buys, but they buy from incumbents — your moat is stated but not evidenced').",
        "  · No coach-speak ('this is your hero journey'). No catastrophising ('this will fail').",
        "  · Real-friend energy: blunt, specific, and ends with what they should do about it.",
        "",
        "CONTENT — what the roast must do:",
        "  · Find 2-3 things the validation showed but the founder will GLOSS OVER.",
        "  · Cite specific section findings by name ('competitive-landscape shows X has 4M ARR doing this').",
        "  · Call out the part where the data is THIN, not just where it's NEGATIVE.",
        "  · Save them from the most expensive mistake (usually: building before talking to N customers).",
        "",
        "STRUCTURE:",
        "  · text: 4-7 sentences flowing prose. No bullet points inside this field.",
        "  · brutalPoints: 3-5 punches, each <40 words, each citing a section.",
        "  · kindAlternative: same content, reframed for a founder who needs gentler delivery.",
        "  · oneLineThesis: the single sentence you'd whiteboard if they only read one line.",
        "",
        "OUTPUT FORMAT (HARD RULES):",
        "  · Return ONLY a single JSON object. No prose before/after. No markdown fences.",
        "  · severity must be one of: minor | moderate | major.",
        "  · Use \\n for line breaks inside text fields if you really need them — but prefer one paragraph.",
      ].join("\n"),

      userPrompt: [
        "Idea (founder's own words):",
        ctx.rawInput,
        "",
        "Intake answers:",
        JSON.stringify(ctx.intake, null, 2),
        "",
        "═══ Section findings (your roast must cite these by name) ═══",
        "",
        "── problem-validation ──",
        compressUpstream("problem-validation", ctx.upstream["problem-validation"]),
        "",
        "── tam-sam-som ──",
        compressUpstream("tam-sam-som", ctx.upstream["tam-sam-som"]),
        "",
        "── competitive-landscape ──",
        compressUpstream("competitive-landscape", ctx.upstream["competitive-landscape"]),
        "",
        "── legal-regulatory ──",
        compressUpstream("legal-regulatory", ctx.upstream["legal-regulatory"]),
        "",
        "── quick-verdict ──",
        compressUpstream("quick-verdict", ctx.upstream["quick-verdict"]),
        "",
        "Now write the roast. JSON only:",
        "{",
        '  "text": "4-7 sentence honest roast in flowing prose",',
        '  "brutalPoints": [',
        '    { "point": "<40 word specific punch", "citedSection": "competitive-landscape", "severity": "major" }',
        "  ],",
        '  "kindAlternative": "same content reframed empathetically",',
        '  "oneLineThesis": "the one-line takeaway"',
        "}",
      ].join("\n"),

      webSearch:  false, // pure synthesis
      maxTokens:  3_500,
      temperature: 0.65, // warmer for voice
    }
  },

  parse(rawResponse) {
    const json = parseAiJson(rawResponse)
    let parsed: { data: typeof roastSchema._output; warnings: string[] }
    try {
      parsed = tolerantParse(roastSchema, json)
    } catch (e) {
      throw new Error(`roast ${(e as Error).message}`)
    }
    return { content: parsed.data, rawText: parsed.data.text }
  },
}

function upstreamBlock(content: unknown): string {
  if (!content) return "(not available)"
  const str = JSON.stringify(content, null, 2)
  return str.length > 3_500 ? str.slice(0, 3_500) + "\n…(truncated)" : str
}
