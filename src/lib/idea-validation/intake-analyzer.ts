/**
 * Smart intake analyzer
 * ───────────────────────────────────────────────────────────────────────────
 * Reads the founder's idea text + any partial intake answers and decides
 * which (if any) of the 5 follow-up questions are STILL missing critical
 * context. The goal is ChatGPT-style intake: AI infers what it can; we
 * only ask when an answer is genuinely unclear.
 *
 * Design rules:
 *   • If the idea text already names the target user ("for kids", "for
 *     freelance designers", "B2B SaaS for HR teams") → don't ask step 1.
 *   • If the idea names geography ("for India", "US-only", "for SEA SMBs")
 *     → don't ask step 2.
 *   • Founder advantage: we never INFER this, but if user already filled it
 *     in we obviously skip. If empty, mark as "optional but nice to have".
 *   • Budget + timeline: never inferable. Always optional.
 *   • Competitor watch: never inferable. Always optional.
 *
 * Output: a list of "must ask" + "optional" follow-up step keys. UI only
 * surfaces "must ask" by default with a "skip" link; "optional" surfaces
 * collapsed under "Add more context (optional)".
 *
 * Cost: ~500 tokens via Haiku → < $0.001 per analysis. Negligible.
 */

import { z } from "zod"
import { ANTHROPIC_API_VERSION } from "@/lib/ai/router"
import { recordAnthropicResponse } from "@/lib/ai/usage"
import { type IntakeAnswers, INTAKE_STEP_KEYS, type IntakeStepKey } from "./types"

const ANALYZER_MODEL = process.env.ANTHROPIC_HAIKU_MODEL ?? "claude-haiku-4-5-20251001"

const analyzerSchema = z.object({
  // What AI inferred from the idea text directly.
  inferred: z.object({
    targetUserType: z.enum(["B2B", "B2C", "B2B2C"]).nullable(),
    targetUserRole: z.string().nullable(),
    targetUserIndustry: z.string().nullable(),
    geography: z.enum([
      "global", "india", "us", "eu", "sea", "latam", "africa", "custom",
    ]).nullable(),
    geographyCustom: z.string().nullable(),
    competitorMentioned: z.string().nullable(),
  }),
  // Brief 1-line summary of the idea so the UI can show a confirmation
  // banner ("Got it — you're building X for Y in Z").
  ideaRecap: z.string(),
  // Step keys the AI thinks are MUST-ASK because the idea text doesn't
  // disambiguate them. Comes from the controlled INTAKE_STEP_KEYS list.
  // Order matters — UI asks in this order.
  mustAsk: z.array(z.enum(INTAKE_STEP_KEYS)),
  // Step keys that are NICE-to-have (founder-advantage, budget, timeline,
  // competitor) — surfaced collapsed under "Add more context (optional)".
  niceToHave: z.array(z.enum(INTAKE_STEP_KEYS)),
})

export type IntakeAnalysis = z.infer<typeof analyzerSchema>

/**
 * Run the analyzer. If the API call fails for any reason (Anthropic down,
 * key missing, parse fail), we DON'T block the user — we fall back to
 * "ask all 5 questions" which is the conservative safe default.
 */
export async function analyzeIntake(
  rawInput: string,
  existingAnswers: IntakeAnswers,
): Promise<IntakeAnalysis> {
  // If user already provided some answers (e.g., they re-entered intake),
  // those steps are already "answered" — only ask what's missing.
  const alreadyAnswered = whichStepsAreAnswered(existingAnswers)

  const apiKey = process.env.ANTHROPIC_API_KEY
  if (!apiKey) return fallbackAnalysis(alreadyAnswered)

  const systemPrompt = [
    "You are an intake analyzer for a SaaS validation tool. Read the founder's idea and decide which (if any) clarifying questions need to be asked before generating the validation report.",
    "",
    "RULES:",
    "1. Be ChatGPT-smart — if the idea text says 'for kids' you DON'T need to ask target user. If it says 'B2B SaaS for HR teams in the US', you DON'T need to ask user, role, industry, or geography.",
    "2. Only mark a step as MUST-ASK if the idea text genuinely does NOT communicate that piece of info AND it's critical for the report.",
    "3. CRITICAL pieces (must-ask if missing): target user type (B2B vs B2C vs B2B2C), industry/role of target user, primary geography.",
    "4. NEVER-INFERABLE pieces (always 'niceToHave', never 'mustAsk'): founder advantage, budget, timeline, specific competitor watch.",
    "5. ideaRecap: a single sentence rephrasing the idea, max 30 words. Use 'You're building...' format.",
    "6. Output strict JSON matching the schema. No prose. No fences.",
  ].join("\n")

  const userPrompt = [
    `Idea (founder's words):\n${rawInput}`,
    "",
    `Already-answered intake steps (don't include these in mustAsk OR niceToHave): ${alreadyAnswered.length === 0 ? "(none)" : alreadyAnswered.join(", ")}`,
    "",
    "STEP_KEYS legend:",
    `- targetUser: who the product is for (type + role + industry)`,
    `- geography: primary market`,
    `- founderAdvantage: founder-market fit signal`,
    `- budgetTimeline: budget + launch timeline`,
    `- competitorWatch: a specific competitor the founder is worried about`,
    "",
    "Return JSON:",
    `{
      "inferred": {
        "targetUserType": "B2B" | "B2C" | "B2B2C" | null,
        "targetUserRole": "..." | null,
        "targetUserIndustry": "..." | null,
        "geography": "global" | "india" | "us" | "eu" | "sea" | "latam" | "africa" | "custom" | null,
        "geographyCustom": "..." | null,
        "competitorMentioned": "..." | null
      },
      "ideaRecap": "You're building...",
      "mustAsk": ["targetUser", ...],   // can be []
      "niceToHave": ["founderAdvantage", "budgetTimeline", "competitorWatch"]
    }`,
  ].join("\n")

  try {
    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "x-api-key": apiKey,
        "anthropic-version": ANTHROPIC_API_VERSION,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: ANALYZER_MODEL,
        max_tokens: 800,
        temperature: 0.2,
        system: systemPrompt,
        messages: [{ role: "user", content: userPrompt }],
      }),
      signal: AbortSignal.timeout(15_000),
    })

    if (!res.ok) {
      console.warn("[intake-analyzer] Anthropic non-OK:", res.status)
      return fallbackAnalysis(alreadyAnswered)
    }

    const data = await res.json()
    recordAnthropicResponse(data, { model: ANALYZER_MODEL, purpose: "idea-validation.intake" })
    let text = ""
    for (const block of data.content ?? []) {
      if (block.type === "text") text += block.text
    }
    text = text.replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/i, "").trim()

    const json = JSON.parse(text)
    const parsed = analyzerSchema.safeParse(json)
    if (!parsed.success) {
      console.warn("[intake-analyzer] schema parse failed:", parsed.error.issues[0]?.message)
      return fallbackAnalysis(alreadyAnswered)
    }

    // Strip already-answered from both lists (defence-in-depth — model may
    // still surface them despite the prompt).
    return {
      ...parsed.data,
      mustAsk: parsed.data.mustAsk.filter((k) => !alreadyAnswered.includes(k)),
      niceToHave: parsed.data.niceToHave.filter((k) => !alreadyAnswered.includes(k)),
    }
  } catch (e) {
    console.warn("[intake-analyzer] crashed:", (e as Error)?.message)
    return fallbackAnalysis(alreadyAnswered)
  }
}

/**
 * Check which intake steps the user has already answered. Step keys mirror
 * IntakeAnswers shape from src/lib/idea-validation/intake.ts.
 */
function whichStepsAreAnswered(answers: IntakeAnswers): IntakeStepKey[] {
  const out: IntakeStepKey[] = []
  if (answers.targetUser?.type) out.push("targetUser")
  if (answers.geography) out.push("geography")
  if (answers.founderAdvantage?.trim()) out.push("founderAdvantage")
  if (answers.budget || answers.timeline) out.push("budgetTimeline")
  if (answers.competitorWatch?.trim()) out.push("competitorWatch")
  return out
}

/**
 * Conservative fallback — when the analyzer can't run, surface ALL critical
 * questions the user hasn't answered yet. Keeps the system functional even
 * when Anthropic is down or misconfigured.
 */
function fallbackAnalysis(alreadyAnswered: IntakeStepKey[]): IntakeAnalysis {
  const ALL_CRITICAL: IntakeStepKey[] = ["targetUser", "geography"]
  const NICE: IntakeStepKey[] = ["founderAdvantage", "budgetTimeline", "competitorWatch"]
  return {
    inferred: {
      targetUserType: null,
      targetUserRole: null,
      targetUserIndustry: null,
      geography: null,
      geographyCustom: null,
      competitorMentioned: null,
    },
    ideaRecap: "",
    mustAsk: ALL_CRITICAL.filter((k) => !alreadyAnswered.includes(k)),
    niceToHave: NICE.filter((k) => !alreadyAnswered.includes(k)),
  }
}
