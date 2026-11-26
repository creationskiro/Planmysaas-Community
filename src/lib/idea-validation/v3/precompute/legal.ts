/**
 * Precompute for `legal-regulatory` section.
 *
 * Reuses the existing static legal catalog (lib/idea-validation/legal-rules.ts)
 * — picks industries from idea keywords + jurisdictions from intake, then
 * formats matched rules as EvidenceItems.
 *
 * Quality bar: every entry has a real source URL (the catalog enforces this),
 * a real issuer (RBI, MeitY, USPTO, etc.), and a severity. No hallucination.
 */

import { validationMarket } from "../../market"
import {
  lookupLegalRules,
  type Industry,
  type Jurisdiction,
} from "../../legal-rules"
import type { PrecomputeContext, PrecomputeResult } from "./types"

/**
 * Lightweight keyword classifier — picks 1-3 industries based on the idea text.
 * Deliberately simple. No LLM call. Misclassification just means the LLM gets
 * fewer pre-seeded rules; web_search still runs.
 */
function detectIndustries(idea: string): Industry[] {
  const text = idea.toLowerCase()
  const out: Industry[] = []
  // Order matters — first 3 wins.
  const rules: ReadonlyArray<[Industry, RegExp]> = [
    ["fintech",       /\b(payment|loan|credit|wallet|upi|bank|finance|invoice|insurance|tax|gst|account|ledger|razorpay|stripe|paytm|phonepe)\b/],
    ["health",        /\b(health|medical|patient|doctor|clinic|pharmacy|hospital|telemedicine|hipaa|wellness|fitness|prescription)\b/],
    ["edu",           /\b(edu|learning|school|student|course|tutor|teacher|exam|byju|unacademy|coursera|skill|classroom)\b/],
    ["kids",          /\b(kids?|child|children|toddler|teen|coppa|parental)\b/],
    ["ai",            /\b(ai|ml|llm|gpt|claude|model|nlp|computer vision|gen[- ]?ai|generative)\b/],
    ["crypto",        /\b(crypto|blockchain|nft|wallet|defi|web3|stablecoin|exchange|token)\b/],
    ["defense",       /\b(defense|defence|military|surveillance|armed|drone)\b/],
    ["marketplace",   /\b(marketplace|two-sided|seller|buyer|platform|aggregator)\b/],
    ["consumer-app",  /\b(consumer|b2c|app|social|community|content|video|audio|gaming)\b/],
    ["hardware-saas", /\b(iot|sensor|hardware|device|robotic|drone|wearable|smart home)\b/],
    ["devtools",      /\b(dev tools?|developer|api|sdk|cli|ci\/cd|github|deploy|debug|monitor)\b/],
  ]
  for (const [ind, re] of rules) {
    if (re.test(text)) out.push(ind)
    if (out.length >= 3) break
  }
  return out
}

/**
 * Jurisdiction detector — the founder's stated market first, then country
 * names in the idea text. No default country: the old fallback was India
 * ("most platform users are Indian"), which gave international founders
 * Indian law, and `geography.includes("us")` matched "cUStom", so any custom
 * market (Poland, UAE…) also got US rules. A market with no curated rules
 * returns no jurisdictions and the section researches its law instead.
 */
const EU_COUNTRIES = /\b(europe|eu|poland|germany|france|spain|italy|netherlands|ireland|portugal|belgium|austria|sweden|denmark|finland|czech|romania|greece|hungary)\b/i

export function detectJurisdictions(ctx: Pick<PrecomputeContext, "intake" | "rawIdea">): Jurisdiction[] {
  const out = new Set<Jurisdiction>()
  const m = validationMarket(ctx.intake)

  if (m.stated) {
    if (m.global) { out.add("US"); out.add("EU") }
    const name = m.name.toLowerCase()
    if (m.isIndia) out.add("India")
    if (/\b(united states|usa|us|america)\b/i.test(name)) out.add("US")
    if (/\b(united kingdom|uk|britain|england)\b/i.test(name)) out.add("UK")
    if (EU_COUNTRIES.test(name)) out.add("EU")
    if (/\bsingapore\b/i.test(name)) out.add("Singapore")
  }

  // The idea text, when the founder has not said (or named a market we have
  // no curated rules for).
  if (out.size === 0) {
    const text = ctx.rawIdea.toLowerCase()
    if (/\b(india|indian|gst|rbi|meity|dpdp|delhi|mumbai|bangalore|bengaluru)\b/.test(text)) out.add("India")
    if (/\bunited states\b|\busa\b|\bcalifornia\b|\bsec\b|\bfinra\b|\bhipaa\b/.test(text)) out.add("US")
    if (/\bgdpr\b/.test(text) || EU_COUNTRIES.test(text)) out.add("EU")
    if (/\buk\b|\bbritain\b|\blondon\b|\bfca\b/.test(text)) out.add("UK")
    if (/\bsingapore\b|\bmas\b/.test(text)) out.add("Singapore")
  }
  return [...out]
}

export const legalPrecompute = async (ctx: PrecomputeContext): Promise<PrecomputeResult> => {
  const industries = detectIndustries(ctx.rawIdea)
  const jurisdictions = detectJurisdictions(ctx)

  const rules = lookupLegalRules({ industries, jurisdictions })
  const now = new Date().toISOString()

  const items = rules.slice(0, 15).map((r) => ({
    source: r.sourceUrl,
    sourceType: "internal" as const,
    quote: r.requirement.slice(0, 500),
    relevance: [
      `${r.name} (${r.severity} severity).`,
      r.issuer ? `Issuer: ${r.issuer}.` : "",
      r.costRange ? `Estimated cost: ${r.costRange}.` : "",
      r.timeline ? `Timeline: ${r.timeline}.` : "",
    ].filter(Boolean).join(" ").slice(0, 400),
    confidence: "high" as const,
    fetchedAt: now,
  }))

  return {
    items,
    stillNeeded: items.length === 0
      ? [`Find regulations that apply to this idea in ${jurisdictions.length ? jurisdictions.join(", ") : validationMarket(ctx.intake).name || "the markets the idea names (the founder has not chosen one)"}.`]
      : [],
    errors: [],
  }
}
