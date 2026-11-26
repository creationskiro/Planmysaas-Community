// ────────────────────────────────────────────────────────────────────────────
// What the model thinks the idea is — written down, shown, and corrected
// BEFORE anything is generated from it.
//
// Thirty sections descend from one reading of the founder's words. If that
// reading is wrong, every section is confidently wrong in the same direction:
// the market is sized for the wrong buyer, the competitors are the wrong
// competitors, the pricing answers a question nobody asked. The founder finds
// out at the verdict, having paid for all of it, and the failure is invisible
// because each section is internally consistent with the same mistake.
//
// The fix is not a better prompt. It is showing the founder the reading before
// spending on it. Two of these fields exist purely to make a wrong reading
// visible: `assumptions` says what the model filled in that the founder never
// said, and `unclear` says what it could not resolve. A founder skims a
// flattering summary and nods; they stop at "I assumed you're selling to
// procurement teams" when they are selling to engineers.
// ────────────────────────────────────────────────────────────────────────────

import { z } from "zod"
import { generate, safeParseJSON } from "@/lib/ai/router"
import { MODELS } from "@/lib/ai/models"
import type { ModelAttachment } from "@/lib/ai/attachments"
import { prepareAttachments } from "@/lib/ai/attachments"

/**
 * A last-resort guard, not a word limit.
 *
 * These started as tight `.max()` checks and were wrong twice over. They threw
 * the whole reading away when a single field ran long — a founder attached a
 * 27-page PDF, the model had more to say about it than 400 characters, and the
 * entire generation was discarded after it had been paid for. And the premise
 * was wrong anyway: the point of this step is that the model says everything it
 * understood, so cutting it defeats the step.
 *
 * The ceilings below sit far above anything a sane response produces — a
 * thorough reading of a 27-page spec lands around 3k characters in total, and
 * one field alone would have to run to four thousand to touch these. They exist
 * only so a runaway response cannot put a megabyte into a prompt that is
 * prepended to every downstream generation. In normal use nothing is trimmed.
 *
 * Applied on the way IN, so a reading already stored stays readable — otherwise
 * a rejection on read comes back as "there is no reading to confirm".
 */
const capped = (max: number) =>
  z.preprocess(
    v => (typeof v === "string" && v.length > max ? v.slice(0, max - 1).trimEnd() + "…" : v),
    z.string().max(max),
  )

/** Same, for the list fields. Again a ceiling, not a target. */
const cappedList = (maxItems: number, maxChars: number) =>
  z.preprocess(
    v => Array.isArray(v) ? v.slice(0, maxItems) : v,
    z.array(capped(maxChars)).max(maxItems),
  )

export const understandingSchema = z.object({
  /** One sentence a stranger could repeat back accurately. */
  oneLine: capped(1_000),
  /** The problem, as the model understood it — not as marketing copy. */
  problem: capped(4_000),
  /** Who this is for, specifically enough to go looking for them. */
  who: capped(2_000),
  /** The job it does for that person. */
  job: capped(3_000),
  /** How it actually works, mechanically. */
  how: capped(4_000),
  /** How it is meant to make money. */
  businessModel: capped(2_000).nullable(),
  inScope: cappedList(30, 600),
  outOfScope: cappedList(30, 600),
  /** Constraints the founder stated — budget, stack, market, timeline. */
  constraints: cappedList(30, 600),
  /** Filled in by the model, NOT said by the founder. The highest-value field. */
  assumptions: cappedList(30, 800),
  /** Still ambiguous after reading everything. */
  unclear: cappedList(30, 800),
  /** What each attached file contributed, so a misread file is visible too. */
  fromFiles: z.preprocess(
    v => Array.isArray(v) ? v.slice(0, 25) : v,
    z.array(z.object({
      filename: capped(300),
      // 400 was too tight the first time a founder attached a 27-page PDF.
      // A file is the one thing the founder most needs to see read back in
      // full, so this is the most generous field here.
      tookAway: capped(4_000),
    })).max(25),
  ),
})

export type IdeaUnderstanding = z.infer<typeof understandingSchema>

const SYSTEM = [
  "You are reading a founder's product idea before a thirty-section validation runs on it.",
  "Your only job here is to state what you understood, so they can correct you before anything is built on it.",
  "",
  "This is not a summary and not a pitch. Do not improve the idea, do not add ambition it does not have,",
  "and do not smooth over a gap — a gap you paper over here becomes thirty sections of confident nonsense.",
  "",
  "Two fields decide whether this is useful:",
  "  assumptions — everything you filled in that the founder did NOT say. Be specific and be honest.",
  "                'Assumed B2B SaaS' is useful. 'Assumed standard approach' is not.",
  "  unclear     — what you still cannot resolve after reading everything, including the files.",
  "Both may be empty ONLY if the idea genuinely left nothing to assume, which is rare.",
  "",
  "Write in the founder's own vocabulary. If they said 'aspirants', do not write 'end users'.",
  "Say everything you understood. There is no length prize for being brief here — if an",
  "attached document told you ten things, say ten. A later step reads this instead of",
  "re-reading the document, so anything you leave out is lost to everything downstream.",
  "Every field is plain prose or plain list items — no markdown, no bullets inside a string.",
  "Return JSON only.",
].join("\n")

function intakeBlock(intake: Record<string, unknown> | null | undefined): string {
  if (!intake) return ""
  const rows = Object.entries(intake)
    .filter(([k, v]) =>
      k !== "attachmentIds" &&
      v !== null && v !== undefined && v !== "" &&
      !(Array.isArray(v) && v.length === 0))
    .map(([k, v]) => `  ${k}: ${Array.isArray(v) ? v.join(", ") : String(v)}`)
  return rows.length ? `\nWhat they answered during intake:\n${rows.join("\n")}\n` : ""
}

export interface UnderstandingInput {
  rawInput: string
  intake?: Record<string, unknown> | null
  attachments?: ModelAttachment[]
  /** Present when the founder is correcting a previous reading. */
  previous?: IdeaUnderstanding | null
  /** The founder's correction, in their words. */
  correction?: string | null
  meta?: { workspaceId?: string; userId?: string; ideaId?: string; projectId?: string }
}

export async function generateUnderstanding(
  input: UnderstandingInput,
): Promise<IdeaUnderstanding> {
  const files = input.attachments ?? []
  const { blocks, promptText } = await prepareAttachments(files)

  const correcting = !!(input.correction && input.correction.trim())

  const userPrompt = [
    "THE FOUNDER'S IDEA, IN THEIR WORDS:",
    input.rawInput,
    intakeBlock(input.intake),
    promptText,
    correcting
      ? [
          "",
          "YOU READ THIS BEFORE AND GOT SOMETHING WRONG.",
          "Your previous reading:",
          JSON.stringify(input.previous ?? {}, null, 2),
          "",
          "The founder's correction, in their words:",
          input.correction,
          "",
          "Re-read the idea with that correction applied. Change what the correction",
          "touches and anything that depended on it — a wrong buyer usually makes the",
          "job and the business model wrong too. Leave the rest as it was. Do not",
          "defend the previous reading, and do not thank them.",
        ].join("\n")
      : "",
    "",
    "Return JSON with exactly these keys:",
    '{"oneLine":"","problem":"","who":"","job":"","how":"","businessModel":null,',
    '"inScope":[],"outOfScope":[],"constraints":[],"assumptions":[],"unclear":[],',
    '"fromFiles":[{"filename":"","tookAway":""}]}',
    files.length === 0
      ? 'No files were attached — return "fromFiles": [].'
      : "For every attached file, say what you actually took from it. If a file added nothing you could use, say that.",
  ].filter(Boolean).join("\n")

  const res = await generate({
    provider:    "anthropic",
    model:       MODELS.anthropic.deep,
    systemPrompt: SYSTEM,
    userPrompt,
    attachments: blocks,
    // The whole point is a careful reading, and it runs once per idea rather
    // than thirty times — this is the cheapest place in the pipeline to think.
    thinking:    true,
    maxTokens:   6000,
    timeoutMs:   120_000,
    purpose:     correcting ? "understanding.revise" : "understanding.generate",
    meta:        input.meta,
  })

  const parsed = await safeParseJSON<unknown>(res.content, "anthropic")
  const checked = understandingSchema.safeParse(parsed)
  if (!checked.success) {
    // The founder sees this. A Zod path is meaningful to whoever wrote the
    // schema and to nobody else — "fromFiles.0.tookAway Too big" tells the
    // person who just paid for a reading nothing they can act on. Say what
    // happened and what to do; keep the detail in the log for us.
    console.error(
      "[understanding] response failed validation:",
      checked.error.issues.map(i => `${i.path.join(".")}: ${i.message}`).join("; "),
    )
    throw new Error(
      "We read your idea but the reply came back in a shape we could not use. " +
      "This is on us, not on what you wrote — try again, and if it keeps happening tell us.",
    )
  }
  return checked.data
}

/**
 * The block every downstream generator reads instead of re-deriving the idea.
 *
 * Confirmed understandings go in ahead of the raw text, because they have been
 * read by the one person who knows whether they are right.
 */
export function formatUnderstandingForPrompt(u: IdeaUnderstanding): string {
  const list = (label: string, items: string[]) =>
    items.length ? `${label}:\n${items.map(i => `  - ${i}`).join("\n")}` : ""

  return [
    "THE IDEA, AS THE FOUNDER CONFIRMED IT",
    "The founder read the following back and said it is correct. Treat it as the",
    "definition of the product. Where it disagrees with the raw text below, this wins.",
    "",
    `What it is: ${u.oneLine}`,
    `Problem: ${u.problem}`,
    `Who it is for: ${u.who}`,
    `The job it does: ${u.job}`,
    `How it works: ${u.how}`,
    u.businessModel ? `Business model: ${u.businessModel}` : "",
    list("In scope", u.inScope),
    list("Explicitly out of scope", u.outOfScope),
    list("Constraints the founder set", u.constraints),
    list("Assumptions the founder accepted", u.assumptions),
    list("Still open", u.unclear),
    "",
  ].filter(Boolean).join("\n")
}
