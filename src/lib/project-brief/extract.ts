/**
 * Read the founder's own idea text for the decisions it already states —
 * features, integrations, market, languages, sign-in, rules — so Project setup
 * starts from their words instead of a blank form.
 *
 * Extraction only: a feature the founder did not write is not added. That is
 * the point — the plan's "every requested feature is planned" check is only
 * as good as this list.
 */

import { generate, safeParseJSON } from "@/lib/ai/router"
import { MODELS } from "@/lib/ai/models"
import type { ExtractedBrief } from "./form"

const EMPTY: ExtractedBrief = {
  oneLineSummary: "", mustHave: [], later: [], integrations: [], languages: [], signIn: [], market: "",
  founderRules: [], neverDo: [], productGoal: "", successCriteria: "", existingAssets: "", businessModel: "",
}

const s = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "")
const arr = (v: unknown, max: number, len: number) =>
  (Array.isArray(v) ? v : []).map(x => s(x, len)).filter(Boolean).slice(0, max)

export function normaliseExtracted(raw: unknown): ExtractedBrief {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>
  return {
    oneLineSummary:  s(o.oneLineSummary, 220),
    mustHave:        arr(o.mustHave, 25, 160),
    later:           arr(o.later, 25, 160),
    integrations:    arr(o.integrations, 15, 60),
    languages:       arr(o.languages, 8, 30),
    signIn:          arr(o.signIn, 8, 40),
    market:          s(o.market, 160),
    founderRules:    arr(o.founderRules, 12, 240),
    neverDo:         arr(o.neverDo, 12, 240),
    productGoal:     s(o.productGoal, 240),
    successCriteria: s(o.successCriteria, 300),
    existingAssets:  s(o.existingAssets, 400),
    businessModel:   s(o.businessModel, 300),
  }
}

export async function extractBriefFromIdea(args: { rawInput: string; title?: string | null }): Promise<ExtractedBrief> {
  const textIn = args.rawInput.trim().slice(0, 12_000)
  if (textIn.length < 20) return EMPTY
  const res = await generate({
    provider:        "openai",
    model:           MODELS.openai.chat,
    purpose:         "project-brief.extract",
    systemPrompt:    "You extract a founder's own decisions from what they wrote about their product idea. You never add anything they did not write. Return valid JSON only.",
    userPrompt: `THE FOUNDER'S IDEA${args.title ? ` ("${args.title}")` : ""}:
"""
${textIn}
"""

Extract only what this text states or clearly names. Leave a field empty ("" or []) when the text does not say it — never fill a gap with a guess or a typical value.

- oneLineSummary: one sentence (max 180 characters) saying what the product is and for whom, in the founder's terms.
- mustHave: every capability/feature the founder lists or describes for the product, each as a short feature title in their words ("Online booking with deposits", "Loyalty points"). Include every one they mention.
- later: features the founder explicitly says come later / phase 2 / eventually.
- integrations: named external products or services it must connect to (e.g. "Google Calendar", "WhatsApp", "Booksy", "Stripe").
- languages: interface languages the founder names or plainly requires (e.g. a product for Polish clinics → "Polish"; add "English" only if they say so).
- signIn: sign-in methods they name (from: Email + password, Magic link (email), Google, Apple, Phone OTP (SMS), Microsoft, GitHub, Company SSO (SAML / OIDC), WhatsApp OTP).
- market: where they sell, as written ("Poland, later Central and Eastern Europe").
- founderRules: firm instructions they give about how it must be built or behave.
- neverDo: things they say it must not do or be.
- productGoal: a goal they state (e.g. "10 paying clinics in 90 days").
- successCriteria: how they say they will judge success.
- existingAssets: what they already have (an audience, a brand, a domain, existing customers, data, code).
- businessModel: how they say it makes money.

JSON: {"oneLineSummary":"","mustHave":[],"later":[],"integrations":[],"languages":[],"signIn":[],"market":"","founderRules":[],"neverDo":[],"productGoal":"","successCriteria":"","existingAssets":"","businessModel":""}`,
    maxTokens:       4000,
    temperature:     0.1,
    jsonMode:        true,
    reasoningEffort: "low",
    timeoutMs:       60_000,
  })
  return normaliseExtracted(await safeParseJSON<unknown>(res.content, "openai"))
}
