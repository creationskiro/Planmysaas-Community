/**
 * The project brief as a form: one value shape for the Project setup step
 * (promotion), the Project brief page (validated projects) and the idea API,
 * plus the defaults a validation already answers.
 *
 * Pure.
 */

import { cleanSurfaces } from "@/lib/platforms/product-surfaces"
import { marketFacts, marketFromIntake, normaliseBrief, type ProjectBrief } from "./brief"

export interface BriefFormValue {
  targetPlatform:   string[]
  oneLineSummary:   string
  keyFeatures:      string[]
  advancedFeatures: string[]
  targetAudience:   string
  businessModel:    string
  geoMarket:        string
  integrations:     string[]
  existingAssets:   string
  founderRules:     string
  antiGoals:        string
  productGoal:      string
  successCriteria:  string
  brief:            ProjectBrief
}

export function emptyBriefForm(): BriefFormValue {
  return {
    targetPlatform: [], oneLineSummary: "", keyFeatures: [], advancedFeatures: [],
    targetAudience: "", businessModel: "", geoMarket: "", integrations: [], existingAssets: "",
    founderRules: "", antiGoals: "", productGoal: "", successCriteria: "", brief: {},
  }
}

const text = (v: unknown, max = 2000) => (typeof v === "string" ? v.trim().slice(0, max) : "")
function lines(v: unknown, max = 40, len = 200): string[] {
  const raw = Array.isArray(v) ? v : typeof v === "string" ? v.split(/\n|;|•/) : []
  const out: string[] = []
  for (const x of raw) {
    const t = typeof x === "string" ? x.replace(/^[-*\d.)\s]+/, "").replace(/\s+/g, " ").trim().slice(0, len) : ""
    if (t && !out.some(o => o.toLowerCase() === t.toLowerCase())) out.push(t)
    if (out.length >= max) break
  }
  return out
}

/** A stored ProjectIdea row → the form. */
export function briefFormFromIdea(idea: Record<string, unknown> | null | undefined): BriefFormValue {
  const i = idea ?? {}
  return {
    targetPlatform:   cleanSurfaces(i.targetPlatform),
    oneLineSummary:   text(i.oneLineSummary, 300),
    keyFeatures:      lines(i.keyFeatures),
    advancedFeatures: lines(i.advancedFeatures),
    targetAudience:   text(i.targetAudience, 600),
    businessModel:    text(i.businessModel, 600),
    geoMarket:        text(i.geoMarket, 200),
    integrations:     lines(i.integrations, 15, 80),
    existingAssets:   text(i.existingAssets, 1000),
    founderRules:     text(i.founderRules),
    antiGoals:        text(i.antiGoals),
    productGoal:      text(i.productGoal, 300),
    successCriteria:  text(i.successCriteria, 600),
    brief:            normaliseBrief(i.brief),
  }
}

/** The form (or any subset of it) → ProjectIdea columns. Keys not sent are
 *  not touched, so a page that edits part of the brief never blanks the rest. */
export function ideaWriteFromBriefForm(v: Partial<Record<keyof BriefFormValue, unknown>>): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  const has = (k: keyof BriefFormValue) => v[k] !== undefined
  if (has("targetPlatform"))   out.targetPlatform   = cleanSurfaces(v.targetPlatform)
  if (has("oneLineSummary"))   out.oneLineSummary   = text(v.oneLineSummary, 300)
  if (has("keyFeatures"))      out.keyFeatures      = lines(v.keyFeatures)
  if (has("advancedFeatures")) out.advancedFeatures = lines(v.advancedFeatures)
  if (has("targetAudience"))   out.targetAudience   = text(v.targetAudience, 600)
  if (has("businessModel"))    out.businessModel    = text(v.businessModel, 600)
  if (has("geoMarket"))        out.geoMarket        = text(v.geoMarket, 200)
  if (has("integrations"))     out.integrations     = lines(v.integrations, 15, 80).join("\n")
  if (has("existingAssets"))   out.existingAssets   = text(v.existingAssets, 1000)
  if (has("founderRules"))     out.founderRules     = text(v.founderRules)
  if (has("antiGoals"))        out.antiGoals        = text(v.antiGoals)
  if (has("productGoal"))      out.productGoal      = text(v.productGoal, 300)
  if (has("successCriteria"))  out.successCriteria  = text(v.successCriteria, 600)
  if (has("brief"))            out.brief            = normaliseBrief(v.brief)
  return out
}

/** The build page's older platform words → the product-type chips. */
export function surfacesFromLegacyPlatforms(platforms: string[]): string[] {
  const map: Record<string, string[]> = {
    "web": ["Web app"], "ios": ["iOS app"], "android": ["Android app"],
    "desktop": ["Mac app", "Windows app"], "browser extension": ["Chrome extension"],
    "api only": ["Public API"], "cli": ["CLI"],
  }
  return cleanSurfaces(platforms.flatMap(p => map[p.trim().toLowerCase()] ?? [p]))
}

// ── What a validation already answers ────────────────────────────────────────

/** What the founder wrote, read out of their idea text (extract.ts). Empty
 *  fields mean the text did not say. */
export interface ExtractedBrief {
  oneLineSummary:  string
  mustHave:        string[]
  later:           string[]
  integrations:    string[]
  languages:       string[]
  signIn:          string[]
  market:          string
  founderRules:    string[]
  neverDo:         string[]
  productGoal:     string
  successCriteria: string
  existingAssets:  string
  businessModel:   string
}

export interface ValidationFacts {
  summary?:     string
  personas?:    Array<{ name: string; role?: string }>
  wtpOptimal?:  number
  experiments?: Array<{ name: string; successMetric?: string }>
}

export interface IntakeFacts {
  targetUser?:      { type?: string; role?: string; industry?: string }
  geography?:       string
  geographyCustom?: string
  budget?:          string
  timeline?:        string
}

/**
 * Project setup's starting values: the founder's own words first (extracted),
 * then the validation intake, then the findings. Every field stays editable;
 * nothing here is presented as decided until the founder submits it.
 */
export function briefFormFromValidation(args: {
  ctx:        ValidationFacts
  intake:     IntakeFacts | null | undefined
  extracted:  Partial<ExtractedBrief> | null | undefined
  platforms:  string[]
}): BriefFormValue {
  const { ctx, intake, platforms } = args
  const x = args.extracted ?? {}
  const intakeMarket = marketFromIntake(intake?.geography, intake?.geographyCustom)
  const market = text(x.market, 200) || intakeMarket
  // "Pune and later Maharashtra" names no country a lookup knows; the intake's
  // geography still sets the currency and languages.
  const known = marketFacts(market) ?? marketFacts(intakeMarket)

  // "Clinic owner (B2B, healthcare) — e.g. Magda (Clinic owner), Piotr (…)".
  // Persona names from the validation are often a whole sentence ("Magda — the
  // 2-therapist Warsaw owner-operator who …"), cut mid-word at 80 characters;
  // only the name before the dash is used, with the role.
  const tu = intake?.targetUser
  const who = tu?.role
    ? `${tu.role}${tu.type || tu.industry ? ` (${[tu.type, tu.industry].filter(Boolean).join(", ")})` : ""}`
    : [tu?.type, tu?.industry].filter(Boolean).join(", ")
  const personas = (ctx.personas ?? []).slice(0, 3).map(p => {
    const short = p.name.split(/\s+[—–-]\s+|,|\(/)[0].trim().slice(0, 40)
    const role = p.role?.trim().slice(0, 60)
    return short ? (role && role.toLowerCase() !== short.toLowerCase() ? `${short} (${role})` : short) : ""
  }).filter(Boolean)
  const audience = [who, personas.length ? `e.g. ${personas.join("; ")}` : ""].filter(Boolean).join(" — ")

  const business = text(x.businessModel, 600)
    || (ctx.wtpOptimal ? `Subscription — validated willingness to pay about $${Math.round(ctx.wtpOptimal)}/month (USD; set the plan prices in the market's currency)` : "")

  // Sign-in: what the founder named; otherwise the market's usual pair.
  const signIn = x.signIn?.length ? x.signIn
    : known?.name === "India" ? ["Phone OTP (SMS)", "Google"]
    : ["Email + password", "Google"]

  const firstMetric = (ctx.experiments ?? []).find(e => e.successMetric)?.successMetric ?? ""

  return {
    targetPlatform:   surfacesFromLegacyPlatforms(platforms),
    oneLineSummary:   text(x.oneLineSummary, 300) || text(ctx.summary, 300),
    keyFeatures:      lines(x.mustHave),
    advancedFeatures: lines(x.later),
    targetAudience:   audience,
    businessModel:    business,
    geoMarket:        market,
    integrations:     lines(x.integrations, 15, 80),
    existingAssets:   text(x.existingAssets, 1000),
    founderRules:     lines(x.founderRules).join("\n"),
    antiGoals:        lines(x.neverDo).join("\n"),
    productGoal:      text(x.productGoal, 300),
    successCriteria:  text(x.successCriteria, 600) || text(firstMetric, 600),
    brief: normaliseBrief({
      budget:    intake?.budget,
      timeline:  intake?.timeline,
      languages: x.languages?.length ? x.languages : known?.languages,
      currency:  known?.currency,
      signIn,
    }),
  }
}
