/**
 * The project brief — the founder's decisions a blueprint is built on that a
 * validation report does not answer.
 *
 * Owner rule (2026-10-03): a project made from an idea validation carried the
 * market findings but lost the founder's own decisions — what the product
 * ships as, which features they asked for, where it sells and in what
 * currency and language, who builds it with what budget and by when, how
 * people sign in, which tools it must connect to, and the brand they already
 * have. Every plan then guessed them (the phase plan assumed "2-4 engineers"
 * for everyone). This module is where those decisions live and how they reach
 * every stage.
 *
 * Storage:
 *   ProjectIdea.brief (Json) ... team, budget, timeline, launchBy, languages,
 *                                currency, signIn, brand
 *   existing ProjectIdea columns targetPlatform, keyFeatures, advancedFeatures,
 *                                geoMarket, integrations, existingAssets,
 *                                founderRules, antiGoals, productGoal,
 *                                successCriteria, targetAudience, businessModel
 *
 * Pure — shared by the forms (client) and the routes and spine (server).
 */

// ── Options ──────────────────────────────────────────────────────────────────

export const TEAM_SIZES = ["Just me", "2–3 people", "4–10 people", "10+ people"] as const
export const BUILDERS = [
  "I code it myself", "Founder with AI coding tools", "Non-technical founder",
  "Freelancers or an agency", "In-house engineers",
] as const
/** Same buckets as the validation intake (USD). */
export const BUDGETS = [
  { value: "<5k",     label: "Under $5k" },
  { value: "5-25k",   label: "$5k–25k" },
  { value: "25-100k", label: "$25k–100k" },
  { value: "100k+",   label: "$100k+" },
] as const
export const TIMELINES = [
  { value: "this-month", label: "This month" },
  { value: "3mo",        label: "Within 3 months" },
  { value: "6mo",        label: "Within 6 months" },
  { value: "flexible",   label: "Flexible" },
] as const
export const SIGN_IN_OPTIONS = [
  "Email + password", "Magic link (email)", "Google", "Apple", "Phone OTP (SMS)",
  "Microsoft", "GitHub", "Company SSO (SAML / OIDC)", "WhatsApp OTP",
] as const
export const LANGUAGE_SUGGESTIONS = [
  "English", "Hindi", "Spanish", "Portuguese", "French", "German", "Arabic",
  "Polish", "Indonesian", "Japanese", "Bengali", "Tamil", "Marathi",
] as const

export type BudgetValue = (typeof BUDGETS)[number]["value"]
export type TimelineValue = (typeof TIMELINES)[number]["value"]

export interface ProjectBrief {
  team?:      { size?: string; builders?: string[]; notes?: string }
  budget?:    BudgetValue
  timeline?:  TimelineValue
  /** ISO date, when the founder has a launch date in mind. */
  launchBy?:  string
  languages?: string[]
  /** ISO 4217 code, e.g. "INR", "PLN". */
  currency?:  string
  signIn?:    string[]
  brand?:     { hasBrand?: boolean; colors?: string[]; logoUrl?: string; domain?: string; notes?: string }
}

// ── Markets ──────────────────────────────────────────────────────────────────

/** A market the founder names → its currency and language. Common cases only;
 *  anything else keeps the founder's words and asks for the currency. */
const MARKETS: Array<{ match: RegExp; name: string; currency: string; languages: string[] }> = [
  // A founder often names a city or state rather than the country.
  { match: /\b(india|bharat|mumbai|delhi|pune|bengaluru|bangalore|hyderabad|chennai|kolkata|ahmedabad|jaipur|lucknow|indore|surat|nagpur|maharashtra|karnataka|gujarat|tamil nadu|kerala|telangana|rajasthan|uttar pradesh|punjab|west bengal|madhya pradesh|bihar|odisha)\b/i,
    name: "India", currency: "INR", languages: ["English", "Hindi"] },
  { match: /\b(us|usa|united states|america)\b/i,       name: "United States",  currency: "USD", languages: ["English"] },
  { match: /\b(uk|united kingdom|britain|england)\b/i,  name: "United Kingdom", currency: "GBP", languages: ["English"] },
  { match: /\bpoland|polish\b/i,                        name: "Poland",         currency: "PLN", languages: ["Polish", "English"] },
  { match: /\bgermany|german\b/i,                       name: "Germany",        currency: "EUR", languages: ["German", "English"] },
  { match: /\bfrance|french\b/i,                        name: "France",         currency: "EUR", languages: ["French", "English"] },
  { match: /\bspain\b/i,                                name: "Spain",          currency: "EUR", languages: ["Spanish", "English"] },
  { match: /\bitaly\b/i,                                name: "Italy",          currency: "EUR", languages: ["Italian", "English"] },
  { match: /\bnetherlands|dutch\b/i,                    name: "Netherlands",    currency: "EUR", languages: ["Dutch", "English"] },
  { match: /\b(eu|europe|european)\b/i,                 name: "Europe",         currency: "EUR", languages: ["English"] },
  { match: /\b(uae|emirates|dubai)\b/i,                 name: "UAE",            currency: "AED", languages: ["English", "Arabic"] },
  { match: /\bsaudi\b/i,                                name: "Saudi Arabia",   currency: "SAR", languages: ["Arabic", "English"] },
  { match: /\bbrazil\b/i,                               name: "Brazil",         currency: "BRL", languages: ["Portuguese"] },
  { match: /\bmexico\b/i,                               name: "Mexico",         currency: "MXN", languages: ["Spanish"] },
  { match: /\bindonesia\b/i,                            name: "Indonesia",      currency: "IDR", languages: ["Indonesian", "English"] },
  { match: /\bphilippines\b/i,                          name: "Philippines",    currency: "PHP", languages: ["English", "Filipino"] },
  { match: /\bsingapore\b/i,                            name: "Singapore",      currency: "SGD", languages: ["English"] },
  { match: /\bjapan\b/i,                                name: "Japan",          currency: "JPY", languages: ["Japanese"] },
  { match: /\baustralia\b/i,                            name: "Australia",      currency: "AUD", languages: ["English"] },
  { match: /\bcanada\b/i,                               name: "Canada",         currency: "CAD", languages: ["English", "French"] },
  { match: /\bnigeria\b/i,                              name: "Nigeria",        currency: "NGN", languages: ["English"] },
  { match: /\bkenya\b/i,                                name: "Kenya",          currency: "KES", languages: ["English", "Swahili"] },
  { match: /\bsouth africa\b/i,                         name: "South Africa",   currency: "ZAR", languages: ["English"] },
  { match: /\bpakistan\b/i,                             name: "Pakistan",       currency: "PKR", languages: ["English", "Urdu"] },
  { match: /\bbangladesh\b/i,                           name: "Bangladesh",     currency: "BDT", languages: ["Bengali", "English"] },
  { match: /\b(latam|latin america)\b/i,                name: "Latin America",  currency: "USD", languages: ["Spanish", "Portuguese"] },
  { match: /\b(sea|south[- ]?east asia)\b/i,            name: "Southeast Asia", currency: "USD", languages: ["English"] },
  { match: /\bafrica\b/i,                               name: "Africa",         currency: "USD", languages: ["English", "French"] },
  { match: /\b(global|worldwide|international)\b/i,     name: "Global",         currency: "USD", languages: ["English"] },
]

export function marketFacts(market: string | null | undefined): { name: string; currency: string; languages: string[] } | null {
  if (!market?.trim()) return null
  // The first named place is the primary market ("Poland, later CEE").
  const first = market.split(/[,;(]| later | then /i)[0] ?? market
  return MARKETS.find(m => m.match.test(first)) ?? MARKETS.find(m => m.match.test(market)) ?? null
}

/** Validation intake geography → the words the brief uses. */
export function marketFromIntake(geography?: string | null, custom?: string | null): string {
  const map: Record<string, string> = {
    global: "Global", india: "India", us: "United States", eu: "Europe",
    sea: "Southeast Asia", latam: "Latin America", africa: "Africa",
  }
  if (geography === "custom") return (custom ?? "").trim()
  return geography ? map[geography] ?? "" : ""
}

// ── Normalising ──────────────────────────────────────────────────────────────

const str = (v: unknown, max = 300) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "")
function list(v: unknown, max = 12, len = 60): string[] {
  const raw = Array.isArray(v) ? v : typeof v === "string" ? v.split(/[,;\n]/) : []
  const out: string[] = []
  for (const x of raw) {
    const t = str(x, len)
    if (t && !out.some(o => o.toLowerCase() === t.toLowerCase())) out.push(t)
    if (out.length >= max) break
  }
  return out
}
const HEX = /^#?[0-9a-f]{6}$/i

/** Whatever was stored or submitted → a clean brief. Unknown keys are dropped. */
export function normaliseBrief(input: unknown): ProjectBrief {
  const o = (input && typeof input === "object" ? input : {}) as Record<string, unknown>
  const team = (o.team && typeof o.team === "object" ? o.team : {}) as Record<string, unknown>
  const brand = (o.brand && typeof o.brand === "object" ? o.brand : {}) as Record<string, unknown>
  const out: ProjectBrief = {}

  const size = str(team.size, 40), builders = list(team.builders, 5), teamNotes = str(team.notes, 400)
  if (size || builders.length || teamNotes) out.team = { ...(size ? { size } : {}), ...(builders.length ? { builders } : {}), ...(teamNotes ? { notes: teamNotes } : {}) }
  const budget = BUDGETS.find(b => b.value === o.budget)?.value
  if (budget) out.budget = budget
  const timeline = TIMELINES.find(t => t.value === o.timeline)?.value
  if (timeline) out.timeline = timeline
  const launchBy = str(o.launchBy, 10)
  if (/^\d{4}-\d{2}-\d{2}$/.test(launchBy)) out.launchBy = launchBy
  const languages = list(o.languages, 10, 40)
  if (languages.length) out.languages = languages
  const currency = str(o.currency, 3).toUpperCase()
  if (/^[A-Z]{3}$/.test(currency)) out.currency = currency
  const signIn = list(o.signIn, 9, 40)
  if (signIn.length) out.signIn = signIn

  const colors = list(brand.colors, 4, 7).filter(c => HEX.test(c)).map(c => (c.startsWith("#") ? c : `#${c}`).toUpperCase())
  const logoUrl = str(brand.logoUrl, 300), domain = str(brand.domain, 120), brandNotes = str(brand.notes, 400)
  const hasBrand = brand.hasBrand === true || colors.length > 0 || !!logoUrl || !!domain
  if (hasBrand) {
    out.brand = {
      hasBrand: true,
      ...(colors.length ? { colors } : {}),
      ...(/^https?:\/\//.test(logoUrl) ? { logoUrl } : {}),
      ...(domain ? { domain } : {}),
      ...(brandNotes ? { notes: brandNotes } : {}),
    }
  }
  return out
}

// ── The facts every stage reads ──────────────────────────────────────────────

export interface BriefFacts {
  platforms:      string[]
  market:         string
  currency:       string
  languages:      string[]
  signIn:         string[]
  integrations:   string[]
  existingAssets: string
  productGoal:    string
  successCriteria: string
  brief:          ProjectBrief
}

export interface BriefSource {
  targetPlatform?:  unknown
  geoMarket?:       string | null
  integrations?:    string | null
  existingAssets?:  string | null
  productGoal?:     string | null
  successCriteria?: string | null
  brief?:           unknown
}

/** The idea row (and project platforms) → the facts, currency and languages
 *  filled in from the market when the founder did not set them. */
export function briefFacts(src: BriefSource | null | undefined, projectPlatforms?: unknown): BriefFacts {
  const brief = normaliseBrief(src?.brief)
  const market = str(src?.geoMarket, 200)
  const known = marketFacts(market)
  return {
    platforms:       list([...(Array.isArray(projectPlatforms) ? projectPlatforms : []), ...(Array.isArray(src?.targetPlatform) ? src!.targetPlatform as unknown[] : [])], 20),
    market,
    currency:        brief.currency ?? known?.currency ?? "",
    languages:       brief.languages ?? known?.languages ?? [],
    signIn:          brief.signIn ?? [],
    integrations:    list(src?.integrations, 15, 80),
    existingAssets:  str(src?.existingAssets, 600),
    productGoal:     str(src?.productGoal, 300),
    successCriteria: str(src?.successCriteria, 400),
    brief,
  }
}

const label = <T extends { value: string; label: string }>(opts: readonly T[], v?: string) => opts.find(o => o.value === v)?.label

/**
 * The binding block. Written as decisions with what each one changes, so a
 * stage that would otherwise default (US dollars, English only, email login,
 * a 2–4 engineer team) uses the founder's answer instead — and says NOT
 * DECIDED rather than inventing one.
 */
export function renderBrief(f: BriefFacts): string {
  const b = f.brief
  const lines = ["PROJECT BRIEF — THE FOUNDER'S DECISIONS (binding; NOT DECIDED means say so, never invent):"]
  lines.push(`  • Ships as: ${f.platforms.length ? f.platforms.join(", ") : "NOT DECIDED"}`)
  lines.push(f.market
    ? `  • Primary market: ${f.market}${f.currency ? ` — every price in ${f.currency}` : ""}; payment provider, tax/invoicing and data-protection law are the ones that market requires`
    : `  • Primary market: NOT DECIDED — do not assume India, the US or any country; price in ${f.currency || "USD"} and say the market is undecided`)
  lines.push(`  • Languages: ${f.languages.length ? `${f.languages.join(", ")} — the interface, emails and notifications are localised from day one (i18n built in, not retrofitted)` : "NOT DECIDED (English only until decided)"}`)
  lines.push(`  • Sign-in: ${f.signIn.length ? `${f.signIn.join(", ")} — exactly these methods for customers` : "NOT DECIDED"}`)
  if (f.integrations.length) lines.push(`  • Must integrate with: ${f.integrations.join(", ")}`)
  if (f.existingAssets) lines.push(`  • Already has: ${f.existingAssets}`)
  const brand = b.brand
  if (brand?.hasBrand) {
    lines.push(`  • Existing brand — use it, do not invent one:${brand.colors?.length ? ` colours ${brand.colors.join(", ")}` : ""}${brand.domain ? `; domain ${brand.domain}` : ""}${brand.logoUrl ? `; logo ${brand.logoUrl}` : ""}${brand.notes ? `; ${brand.notes}` : ""}`)
  }
  const team = [b.team?.size, ...(b.team?.builders ?? [])].filter(Boolean).join(", ")
  lines.push(`  • Team: ${team || "NOT DECIDED (assume 2–4 engineers and say so)"}${b.team?.notes ? ` — ${b.team.notes}` : ""}`)
  lines.push(`  • Budget: ${label(BUDGETS, b.budget) ?? "NOT DECIDED"} · Timeline: ${label(TIMELINES, b.timeline) ?? "NOT DECIDED"}${b.launchBy ? ` · launch by ${b.launchBy}` : ""}`)
  if (team || b.budget || b.timeline) {
    lines.push("    → Size the MVP, the phase durations, the stack (managed services over self-hosted for small teams and budgets) and the build instructions to this team, budget and timeline.")
  }
  if (f.productGoal) lines.push(`  • Goal: ${f.productGoal}`)
  if (f.successCriteria) lines.push(`  • Success looks like: ${f.successCriteria}`)
  return lines.join("\n")
}

/**
 * The brief decisions still open — shown before Generate All spends credits,
 * so a founder can answer them first instead of getting a plan full of
 * NOT DECIDED. Labels are what the founder sees.
 */
export function briefGaps(src: {
  projectPlatforms?: unknown
  targetPlatform?:   unknown
  geoMarket?:        string | null
  keyFeatures?:      unknown
  brief?:            unknown
}): string[] {
  const has = (v: unknown) => Array.isArray(v) && v.some(x => typeof x === "string" && x.trim())
  const b = normaliseBrief(src.brief)
  const gaps: string[] = []
  if (!has(src.projectPlatforms) && !has(src.targetPlatform)) gaps.push("What you're building (web app, iOS app, extension…)")
  if (!src.geoMarket?.trim()) gaps.push("Where you sell first (sets currency, payments and law)")
  if (!has(src.keyFeatures)) gaps.push("The features you want")
  if (!b.team?.size && !b.team?.builders?.length && !b.budget && !b.timeline) gaps.push("Team, budget and timeline (sizes the phases)")
  return gaps
}
