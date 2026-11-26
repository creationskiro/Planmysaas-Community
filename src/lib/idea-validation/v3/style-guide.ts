/**
 * V3 Copywriting Style Guide — locked rules for all founder-facing output.
 * ───────────────────────────────────────────────────────────────────────────
 * Every stage (Plan / Draft / Critique / Refine) injects these rules into its
 * system prompt. A founder must be able to read any sentence on first try and
 * know exactly what to do next. No consultant jargon, no five-syllable words,
 * no academic passive voice.
 *
 * Spec: docs/idea-validation/15-V3-REBUILD-PLAN.md § Copywriting principles
 */

/** Banned words — auto-flagged by the post-output filter. */
export const BANNED_WORDS: readonly string[] = [
  "leverage",
  "synergize",
  "synergy",
  "synergies",
  "robust",
  "comprehensive",
  "ecosystem",
  "stakeholders",
  "unlock value",
  "best-in-class",
  "going forward",
  "at the end of the day",
  "in today's competitive landscape",
  "paradigm",
  "holistic",
  "scalable solution",
  "cutting-edge",
  "next-generation",
  "world-class",
  "seamless",
  "frictionless",
  "delight",
  "delightful",
  "empower",
  "facilitate",
  "utilize",
  "leveraging",
  "ideate",
  "ideation",
  "bandwidth",
  "circle back",
  "low-hanging fruit",
  "move the needle",
  "north star",
] as const

/**
 * The voice block — pasted verbatim into every stage's system prompt. Keep
 * this short and concrete; the model follows examples better than abstract
 * rules.
 */
export const VOICE_RULES_BLOCK = `WRITING RULES (these are HARD — break them and the output is rejected):

1. ONE IDEA PER SENTENCE. If a sentence has two ideas, split it into two sentences.
2. SHORT SENTENCES. Aim for 12-18 words. Maximum 25.
3. COMMON ENGLISH WORDS ONLY. Use "earn" not "generate revenue". "use" not "leverage". "fight" not "compete". "buy" not "acquire". "start" not "initiate". "help" not "facilitate". "show" not "demonstrate".
4. SPELL OUT SHORT FORMS ON FIRST USE. Write "Chartered Accountants (CAs)" the first time, then "CAs". Same for SaaS, CAC, LTV, ICP, JTBD, TAM, SAM, SOM, ARR, MRR.
5. NUMBERS PAIRED WITH MEANING. Never drop a number alone. A revenue figure must be followed by a sentence that says what that number means for the founder.
6. DIRECT BUT FRIENDLY. Use "you" and "your". Imperatives like "Talk to 5 customers this week" are good — but always say WHY in the next sentence.
7. TIME IN MONTHS, NOT VAGUE. "In 18 months" beats "long-term". "Next quarter" beats "near future".
8. HONEST ABOUT GAPS. When you don't have data, say so. Example: "We could not find revenue data for the second-largest competitor. Our best guess is 5%-15% of the leader's. Treat this as a rough estimate."
9. NO MARKETING TONE. The founder is betting months of life on this. No flattery, no hype. Real partner voice: direct, kind, expects them to be smart.
10. NO BANNED WORDS. These are rejected: leverage, synergize, robust, comprehensive, ecosystem, stakeholders, unlock value, best-in-class, going forward, at the end of the day, in today's competitive landscape, paradigm, holistic, scalable solution, cutting-edge, seamless, frictionless, empower, facilitate, utilize.

STRUCTURE RULES:
- Every section opens with a one-sentence TL;DR. This sentence is bold in the UI.
- Every section ends with "**This week**: 3 concrete things to do." Each item is one sentence and one action.
- The founder's market first. Use companies, prices, currency, channels and laws from the TARGET MARKET stated in the input — never default to India or the US. When the market is not stated, assume none and say so.

EXAMPLES OF GOOD WRITING (they show the style; your companies, numbers and currency come from the founder's TARGET MARKET):
- "The market leader earns about $20 million a year from 50,000 small accounting firms. A smaller product made for one type of firm (say, two-person practices outside the big cities) can also do well in the same market."
- "Talk to 10 customers before you write any code. Ask what they spend their full day doing. This saves about 3 months of building the wrong thing."
- "You will spend about €40 to get one customer through LinkedIn cold messages. This number is based on similar B2B SaaS products selling in Germany."
- "In 18 months, your top 3 competitors will also have AI features. Plan now for what makes you different after they catch up."

EXAMPLES OF BAD WRITING (DO NOT WRITE LIKE THIS):
- "Significant market opportunity exists" — too vague, no numbers.
- "It is recommended that founders consider validating their assumptions" — passive, no direct ask.
- "Leverage existing customer relationships" — banned word, vague.
- "In today's competitive landscape, robust solutions are critical" — three banned phrases in one sentence.
`

/**
 * Returns true if the text contains any banned word/phrase (case-insensitive).
 * Used by the post-output filter to flag content for an auto-rewrite pass.
 */
export function containsBannedWord(text: string): { hit: boolean; word: string | null } {
  const lower = text.toLowerCase()
  for (const word of BANNED_WORDS) {
    if (lower.includes(word.toLowerCase())) return { hit: true, word }
  }
  return { hit: false, word: null }
}

/**
 * The auto-rewrite prompt used when a banned word is found. Asked to Haiku
 * with the offending text. Cheap, fast, deterministic.
 */
export const REWRITE_PROMPT = `The following text contains consultant-jargon that we forbid. Rewrite it using plain English.

RULES:
- Replace fancy words with common ones.
- Keep all numbers, names, and facts exactly as they are.
- Same length or shorter. Never longer.
- Same meaning. Do not add or remove ideas.

REPLACEMENTS YOU CAN USE:
- leverage → use
- comprehensive → full
- robust → reliable
- ecosystem → group of products
- stakeholders → people who care
- best-in-class → top
- synergize / synergy → work together
- facilitate → help
- utilize → use
- empower → help
- holistic → complete
- scalable solution → product that grows with demand
- cutting-edge / next-generation → new
- seamless / frictionless → smooth
- paradigm → way of thinking
- unlock value → bring real benefit
- going forward → from now on
- at the end of the day → finally
- in today's competitive landscape → today
- bandwidth → time
- move the needle → make a real difference
- low-hanging fruit → easy first wins
- north star → main goal

Return ONLY the rewritten text. No explanation.`

/**
 * The TL;DR sentence rule — appended to every section's draft schema so the
 * model is forced to lead with a one-sentence takeaway. The Zod parser
 * enforces minLength 40 and maxLength 200 on this field.
 */
export const TLDR_RULE = `Every section starts with a one-sentence TL;DR (40-200 chars). This sentence:
- States the most important finding for the founder.
- Uses real numbers or names when available.
- Is direct, not hedged.
GOOD: "The market leader owns the accountant market with about $20 million revenue, but two-person practices outside the big cities are an open niche."
BAD:  "The market presents both opportunities and challenges for new entrants."
`

/**
 * The "This week" action block rule — appended to every section's draft
 * schema. Forces 3 concrete actions the founder can do this week.
 */
export const THIS_WEEK_RULE = `Every section ends with 3 concrete actions for the founder THIS WEEK.

RULES per action:
- One sentence. Maximum 25 words.
- Starts with a verb (Talk, Build, Email, Read, Post, Measure, Call, Visit, Test, Write).
- Specific quantity ("5 customers", "10 LinkedIn DMs", "50 in ad spend, in the market's currency") not vague ("some customers").
- Specific outcome ("learn their #1 daily problem", "get 3 trial signups") not vague ("validate the idea").

GOOD: "DM 10 small-firm CAs on LinkedIn this week. Ask them what they spend their full day doing. Goal: find 3 willing to do a 30-minute call."
BAD:  "Engage with potential customers to validate assumptions."
`
