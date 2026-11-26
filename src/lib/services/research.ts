/**
 * Read a third-party service's official documentation and extract what it
 * obliges an app to do.
 *
 * Two sources, in order of trust:
 *   1. The official pages in the catalog, fetched by our server and handed to
 *      the model verbatim (fetch-docs.ts).
 *   2. Claude's web search, for what those pages do not cover or for services
 *      not in the catalog — restricted to the service's official domains.
 *
 * Every obligation must cite a source URL on an official domain and quote it.
 * Anything without that is dropped (validateObligations): an invented
 * requirement in a founder's plan is worse than a missing one.
 */

import { generate, safeParseJSON } from "@/lib/ai/router"
import { MODELS } from "@/lib/ai/models"
import { fetchDocText } from "./fetch-docs"
import type { ServiceObligation } from "./types"
import { NEVER_OFFICIAL, validateObligations } from "./validate"

const MAX_OBLIGATIONS = 25

export interface ResearchTarget {
  key:             string
  name:            string
  /** Empty for an uncatalogued service — the model names them, and they are checked. */
  officialDomains: string[]
  docs:            string[]
  topics:          string[]
  /** "guide" — a platform's design and build guidance (catalog.ts). */
  use?:            "guide"
  /** Characters of fetched documents to read (default 45 000). */
  docBudget?:      number
}

const DEFAULT_DOC_BUDGET = 45_000

/**
 * The fetched pages as one block, each page given an equal share of the
 * budget. Cutting the joined text instead dropped whole pages from the end —
 * the last pages of a long guide were never read.
 */
export function assembleDocuments(docs: Array<{ url: string; text: string }>, budget = DEFAULT_DOC_BUDGET): string {
  if (!docs.length) return ""
  let share = Math.floor(budget / docs.length)
  // Short pages leave room: hand what they do not use to the longer ones.
  const short = docs.filter(d => d.text.length < share)
  if (short.length && short.length < docs.length) {
    const spare = short.reduce((n, d) => n + share - d.text.length, 0)
    share += Math.floor(spare / (docs.length - short.length))
  }
  return docs.map(d => `=== DOCUMENT: ${d.url} ===\n${d.text.slice(0, share)}`).join("\n\n")
}

export interface ResearchResult {
  obligations:     ServiceObligation[]
  sources:         Array<{ url: string; ok: boolean }>
  officialDomains: string[]
  model:           string
}

export async function researchService(target: ResearchTarget): Promise<ResearchResult> {
  const fetched = await Promise.all(target.docs.map(u => fetchDocText(u)))
  const readable = fetched.filter(d => d.ok)
  const documents = assembleDocuments(readable, target.docBudget ?? DEFAULT_DOC_BUDGET)

  const catalogued = target.officialDomains.length > 0
  const guide = target.use === "guide"
  const systemPrompt = guide
    ? `You are a senior Apple platform designer and engineer. You read Apple's OFFICIAL Human Interface Guidelines, developer documentation and WWDC sessions, and extract the concrete rules an app must follow to design and build its interface correctly on Apple platforms. You never invent a rule: every item you return is stated in an official source, which you cite by URL and quote verbatim. Return ONLY valid JSON.`
    : `You are a platform-compliance analyst. You read a third-party service's OFFICIAL developer documentation, policies and terms, and list exactly what an app that integrates the service is required to do. You never invent a requirement: every item you return is stated in an official source, which you cite by URL and quote verbatim. Return ONLY valid JSON.`

  if (guide) return researchGuide(target, documents, fetched, systemPrompt)

  const userPrompt = `SERVICE: ${target.name}
${catalogued
  ? `OFFICIAL DOMAINS (the only acceptable sources): ${target.officialDomains.join(", ")}`
  : "This service is not in our catalog. First identify its official documentation domains (the company's own domains only — never blogs, forums or mirrors), then research it."}
AREAS TO CHECK: ${target.topics.length ? target.topics.join("; ") : "account and data deletion, required in-app features, security of webhooks and keys, app review or verification steps and their lead time, data use and retention limits, branding rules, rate limits"}

${documents ? `OFFICIAL DOCUMENTS WE FETCHED (read these first):\n${documents}\n` : "We could not fetch the official pages directly."}
Use web search on the official domains for anything the documents above do not cover — especially requirements that make an app add a FEATURE (e.g. "users must be able to delete their account in the app", "provide a data deletion callback URL"), SECURITY controls (e.g. "verify the webhook signature"), and REVIEW steps with lead time (e.g. "OAuth app verification", "app review", "sender registration").

Return JSON:
{
  "officialDomains": ["domain.com"],
  "obligations": [
    {
      "kind": "required_feature | security | review | data_policy | ui_rule | limit",
      "severity": "must | should",
      "title": "Short name of the obligation",
      "requirement": "What the app must do, concretely, in one or two sentences",
      "appliesWhen": "Only if it applies conditionally (e.g. 'when requesting restricted Gmail scopes'); otherwise omit",
      "leadTime": "For review steps only, as the docs state it (e.g. 'several weeks'); otherwise omit",
      "sourceUrl": "https://official-domain/page — the exact page that states it",
      "quote": "A verbatim sentence from that page (max 300 characters)"
    }
  ]
}

Rules:
- "must" only when the source uses mandatory language (must, required, shall, will be rejected/removed); otherwise "should".
- Prefer obligations that change what the app does or how it is built and launched; skip marketing claims and generic advice.
- At most ${MAX_OBLIGATIONS} obligations, most important first (required features, security, review steps). No duplicates. Keep "requirement" to two sentences and "quote" to one.`

  const res = await generate({
    provider:         "anthropic",
    model:            MODELS.anthropic.chat,
    // Shows in AI spend as its own line; it was "unattributed".
    purpose:          `services.research.${target.key}`,
    systemPrompt,
    userPrompt,
    // 25 obligations with quotes run long; 8000 truncated Stripe on a live
    // run (4 pages read, nothing saved).
    maxTokens:        16000,
    // Research runs mostly in the background (after the architecture, and in
    // the weekly cron), so it can take its time; 240s timed out on Razorpay,
    // whose pages render with JavaScript and left everything to search.
    timeoutMs:        420_000,
    webSearch:        true,
    // Pages we read ourselves need little searching; unread ones need more.
    webSearchMaxUses: readable.length >= 2 ? 2 : catalogued ? 4 : 6,
  })
  const parsed = await safeParseJSON<{ officialDomains?: unknown; obligations?: unknown }>(res.content, "anthropic")

  // A catalogued service's domains are ours, not the model's; an uncatalogued
  // one's come from the model and still pass the never-official filter.
  const domains = catalogued
    ? target.officialDomains
    : (Array.isArray(parsed?.officialDomains) ? parsed!.officialDomains : [])
        .filter((d): d is string => typeof d === "string" && /^[a-z0-9.-]+\.[a-z]{2,}$/i.test(d) && !NEVER_OFFICIAL.test(d))
        .slice(0, 4)

  return {
    obligations:     validateObligations(parsed?.obligations, target.key, domains),
    sources:         fetched.map(d => ({ url: d.url, ok: d.ok })),
    officialDomains: domains,
    model:           res.model ?? MODELS.anthropic.chat,
  }
}

/**
 * A design and build guide (catalog `use: "guide"`): the same sourced-and-
 * quoted contract, asking for rules a designer or engineer can follow —
 * naming the component or API where the source does — instead of compliance
 * obligations.
 */
async function researchGuide(
  target: ResearchTarget,
  documents: string,
  fetched: Array<{ url: string; ok: boolean }>,
  systemPrompt: string,
): Promise<ResearchResult> {
  const userPrompt = `GUIDE: ${target.name}
OFFICIAL DOMAINS (the only acceptable sources): ${target.officialDomains.join(", ")}
AREAS TO COVER: ${target.topics.join("; ")}

${documents ? `OFFICIAL DOCUMENTS WE FETCHED (read these first — they are the current guidance):\n${documents}\n` : "We could not fetch the official pages directly."}
Extract the rules an app must follow to design and build its interface the way these documents say — the rules that, if missed, make an app look or behave wrong on the platform.

Return JSON:
{
  "obligations": [
    {
      "kind": "ui_rule | limit",
      "severity": "must | should",
      "title": "Short name of the rule",
      "requirement": "The instruction, concretely, in one or two sentences — name the exact component, API or value when the source does (e.g. 'Use NavigationSplitView for sidebar layouts')",
      "appliesWhen": "The platform or situation it is limited to (e.g. 'on iPadOS', 'when the app uses tab navigation'); omit when it always applies",
      "sourceUrl": "https://developer.apple.com/… — the exact page that states it",
      "quote": "A verbatim sentence from that page (max 300 characters)"
    }
  ]
}

Rules:
- kind is "ui_rule" for design and build rules, "limit" for performance or size limits.
- "must" when the source states a rule firmly (must, required, don't, never, always); otherwise "should".
- Concrete and checkable only — skip inspiration, history and marketing language.
- Cover every area above; at most ${MAX_OBLIGATIONS} rules, most consequential first. No duplicates. Keep "requirement" to two sentences and "quote" to one.`

  const res = await generate({
    provider:         "anthropic",
    model:            MODELS.anthropic.chat,
    purpose:          `services.guide.${target.key}`,
    systemPrompt,
    userPrompt,
    maxTokens:        16000,
    timeoutMs:        420_000,
    // The pages are read directly; search only fills a gap.
    webSearch:        true,
    webSearchMaxUses: 2,
  })
  const parsed = await safeParseJSON<{ obligations?: unknown }>(res.content, "anthropic")
  return {
    obligations:     validateObligations(parsed?.obligations, target.key, target.officialDomains),
    sources:         fetched.map(d => ({ url: d.url, ok: d.ok })),
    officialDomains: target.officialDomains,
    model:           res.model ?? MODELS.anthropic.chat,
  }
}
