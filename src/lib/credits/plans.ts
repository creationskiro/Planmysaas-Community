// ────────────────────────────────────────────────────────────────────────────
// Credit plans & action costs — single source of truth.
//
// PHILOSOPHY
// - Credits are our user-facing currency (not raw OpenAI tokens).
// - Two systems, one switch (lib/credits/mode.ts):
//     fixed   — each action has a fixed credit cost (CREDIT_COSTS below)
//     metered — 1 credit = $0.01; work costs its model cost × 2.5
// - Free signups get SIGNUP_CREDITS one-time. Referrers earn REFERRAL_CREDITS
//   per paid signup.
// - Paid plans refresh on each billing cycle (handled by the gateway webhook).
// - Unused paid credits do NOT carry forward — keeps the model simple.
// ────────────────────────────────────────────────────────────────────────────

import { CREDITS_MODE, type CreditsMode } from "./mode"

export type PlanId = "free" | "starter" | "pro" | "team"

/**
 * Monthly credits per plan, in each system. Metered (owner, 2026-10-14):
 * Free 100, Starter 2,500, Pro 5,000, Team 15,000. At 1 credit = $0.01 of
 * work charged at cost × 2.5, a monthly plan used to its last credit keeps
 * ~80% / ~75% / ~70% of its price (annual ~74% / ~68% / ~62%), and a bigger
 * plan buys more credits per dollar. The switch went live at the price in
 * cents (4,900 / 7,900 / 19,900) and moved here the same day; balances
 * counted at those figures are re-based by scripts/rebase-metered-allowances.ts.
 * Free: a one-time grant on signup.
 */
/** The metered allowances the switch went live with on 2026-10-14, before the
 *  owner moved them to ALLOWANCE.metered the same day. Read only by the
 *  rebase script, to re-count balances that were converted at these. */
export const LAUNCH_METERED_ALLOWANCE: Record<PlanId, number> = { free: 100, starter: 4900, pro: 7900, team: 19900 }

export const ALLOWANCE: Record<CreditsMode, Record<PlanId, number>> = {
  fixed:   { free: 100, starter: 1500, pro: 2500, team: 10000 },
  metered: { free: 100, starter: 2500, pro: 5000, team: 15000 },
}

const A = ALLOWANCE[CREDITS_MODE]
const n = (x: number) => x.toLocaleString("en-US")

/** Credits a new account starts with. */
export const SIGNUP_CREDITS = A.free

/** A new account's starting balance, in the unit in force — spread into
 *  every `user.create`. (A creation path that forgets it still gets the
 *  column defaults, 100 credits in "fixed", which convert correctly.) */
export const NEW_ACCOUNT_CREDITS = {
  credits: SIGNUP_CREDITS,
  lifetimeCredits: SIGNUP_CREDITS,
  creditUnit: CREDITS_MODE,
}

/** Credits a referrer earns when someone they referred pays. Metered: the
 *  fixed 50 as the same share of a Starter plan. */
export const REFERRAL_CREDITS = CREDITS_MODE === "metered" ? Math.round(50 * ALLOWANCE.metered.starter / ALLOWANCE.fixed.starter) : 50

/**
 * Prices are declared in BOTH currencies up front so display and billing
 * stay consistent. Razorpay charges in INR, so the INR numbers are the
 * ones that actually leave a customer's account — USD is shown only as
 * an "approximate" label on the pricing page for non-Indian visitors.
 *
 * When Stripe is eventually enabled for non-INR regions, it will read
 * priceMonthly (USD) directly.
 */
export interface PlanConfig {
  id: PlanId
  label: string
  priceMonthly: number         // USD — display + Stripe
  priceAnnual: number          // USD (per-month when billed annually)
  priceMonthlyInr: number      // INR — what Razorpay actually charges
  priceAnnualInr: number       // INR per-month when billed annually
  creditsPerCycle: number      // monthly allowance
  features: string[]           // marketing bullets
  highlight?: boolean
}


export const PLANS: Record<PlanId, PlanConfig> = {
  free: {
    id: "free",
    label: "Free",
    priceMonthly: 0,
    priceAnnual: 0,
    priceMonthlyInr: 0,
    priceAnnualInr: 0,
    creditsPerCycle: A.free,
    features: [
      `${n(A.free)} credits on signup (non-renewing)`,
      "Idea, Product Definition, Architecture, Features, Research",
      "2 basic docs (PRD, Onboarding)",
      "Upgrade once credits run out",
    ],
  },
  starter: {
    id: "starter",
    label: "Starter",
    priceMonthly: 49,
    priceAnnual: 39,
    // ⚠️ INR MUST equal the amount on the live Razorpay plan object.
    // Every plan on Razorpay is priced at exactly USD × 93 (49×93 = 4557,
    // 79×93 = 7347, 199×93 = 18507; annual is the USD annual × 12 × 93).
    //
    // These drifted once: the INR figures here were updated to a newer FX
    // rate while the Razorpay plan objects were left alone, so the pricing
    // page advertised ₹4,577 / ₹7,377 / ₹18,577 while cards were actually
    // charged ₹20 / ₹30 / ₹70 less. Beyond the mismatch itself, it armed a
    // landmine: derivePlanFromAmount() in /verify matches the charged amount
    // against this catalogue within 1 paise, so every INR order-mode payment
    // would have been captured and then refused as "does not match any active
    // plan". Fixed 2026-09-04 by bringing the catalogue back to the truth.
    //
    // Razorpay does not allow editing a plan's price. Changing what customers
    // pay means creating NEW plan objects and repointing RAZORPAY_PLAN_*, then
    // updating these numbers in the same commit. Verify with:
    //   npx tsx scripts/check-razorpay-plan-prices.ts
    priceMonthlyInr: 4557,
    priceAnnualInr: 3627,
    creditsPerCycle: A.starter,
    features: [
      `${n(A.starter)} credits every month`,
      "Core blueprint pipeline end-to-end",
      "Basic doc pack",
      "3 polish actions per project",
      "Community support",
    ],
  },
  pro: {
    id: "pro",
    label: "Pro",
    priceMonthly: 79,
    priceAnnual: 63,
    priceMonthlyInr: 7347,
    priceAnnualInr: 5859,
    creditsPerCycle: A.pro,
    highlight: true,
    features: [
      `${n(A.pro)} credits every month`,
      "Everything in Starter",
      "Full 20-document pack + polish",
      "Prompt Studio with build prompts",
      "Priority email support",
    ],
  },
  team: {
    id: "team",
    label: "Team",
    priceMonthly: 199,
    priceAnnual: 159,
    priceMonthlyInr: 18507,
    priceAnnualInr: 14787,
    creditsPerCycle: A.team,
    features: [
      `${n(A.team)} credits every month`,
      "Everything in Pro",
      "Up to 20 seats",
      "Priority generation queue",
      "Dedicated support + SLA",
    ],
  },
}

// ── Action catalogue ────────────────────────────────────────────────────────
// Every AI action the user can trigger has a credit cost here. If it's not
// in this map, it can't charge credits. Keeps us honest.
//
// Costs are calibrated so that a "Full project" (idea → docs) lands near
// ~500 credits — i.e. Starter gets ~3 full projects / month.
//
// IMPORTANT: when you wire a NEW endpoint, add it here first — then import
// CREDIT_COSTS[action] in the route. Never hardcode a number in the route.

export type CreditAction =
  // Input side
  | "idea.improve"
  | "idea.suggest-tags"
  | "idea.detect-gaps"
  // Pipeline
  | "understanding_reread"
  | "research"
  | "analysis"
  | "product-definition"
  | "architecture"
  | "features"
  | "technical-design"
  | "phases"
  | "frontend-blueprint"
  | "frontend-visuals"
  | "initiatives"
  | "event-flows"
  | "decisions"
  | "release-planning"
  | "autopilot"
  // Output side
  | "prompts"
  | "documentation.basic"   // PRD, Onboarding, Dev Notes, Handoff, User Research, Stakeholder
  | "documentation.full"    // Architecture, Tech, Features pack, Roadmap, arc42, Investor, …
  | "documentation.large"   // API Ref, Business Plan, Pitch Deck (longest)
  | "documentation.polish"  // Pro+ only
  | "documentation.doc-chat"
  // Recovery & misc
  | "recovery"
  | "bug-repro"
  | "improvement-suggest"
  // Tools
  | "site-audit"
  // Growth — outreach + lead-gen (Haiku-backed; far lighter than pipeline
  // actions). Cost map computed against the same ~$0.0025-per-credit ratio
  // research uses (60 credits ≈ $0.15 actual Anthropic cost).
  | "outreach.lead-enrichment"
  | "outreach.email-personalize"
  | "outreach.reply-classify"
  | "outreach.reply-draft"
  | "outreach.quick-launch"
  | "outreach.linkedin-dm"
  | "outreach.website-scan"
  | "outreach.prompt-refine"
  // Growth · Demo recorder (v1) — Puppeteer recording + Claude script +
  // ElevenLabs/OpenAI TTS + FFmpeg compose. Cost ~$0.30-0.70 per 60s video
  // (browser session + voiceover dominates), so 80 credits = ~$0.20 retail
  // at the standard ~$0.0025-per-credit ratio. Premium feature, Starter+.
  | "tutorial.video-generate"
  // Idea Validation Report — per-section pricing model (Phase B, 2026-05-18).
  // Replaces the old tier-flat actions below. Every section charges either
  // `section-standard` (20 cr) or `section-premium` (50 cr). See
  // src/lib/idea-validation/section-pricing.ts for the per-section map.
  | "idea-validation.section-standard"        // 25 standard sections
  | "idea-validation.section-premium"         // 4 reasoning-heavy sections (verdict, risk-register, jtbd, validation-experiments) + upgrade-verdict
  // V3 Pro tier (2026-05-27) — 6-stage per-section pipeline (Plan/Research/
  // Draft/Critique/Refine/Polish) with rich upstream context + jargon filter.
  // Cost ~50% higher than V2 standard. Charged when running on V3 pipeline.
  // Total Pro run cost target = ~1500 cr (vs V2's ~840 cr) so margin holds.
  | "idea-validation.section-pro-standard"
  | "idea-validation.section-pro-premium"
  // Bring-your-own-AI (2026-10-14) — the founder's own Claude / ChatGPT /
  // Gemini writes the section over MCP (/api/v1/mcp/byo); we only hand out the
  // step and check, save and assemble what comes back. A small flat fee per
  // section saved, never a model cost of ours.
  | "idea-validation.byo-step"
  // ── Deprecated tier-flat actions (kept registered so historical ledger
  //    rows still resolve; new code paths must NOT charge these). The
  //    per-section actions above replaced them in Phase B.
  | "idea-validation.quick"            // @deprecated — was 100 cr Quick Check
  | "idea-validation.full"             // @deprecated — was 1200 cr Full Report flat
  | "idea-validation.full-rerun"       // @deprecated
  | "idea-validation.section-full"     // @deprecated — was 60 cr/section partial-Full
  | "idea-validation.section-rerun-quick"   // @deprecated — use section-standard
  | "idea-validation.section-rerun-full"    // @deprecated — use section-standard or section-premium
  | "idea-validation.upgrade"          // @deprecated — was 100 cr Upgrade flat
  | "idea-validation.section-rerun-upgrade" // @deprecated — use section-standard

export const CREDIT_COSTS: Record<CreditAction, number> = {
  // Idea — high-frequency, cheap
  "idea.improve":         2,
  "idea.suggest-tags":    1,
  "idea.detect-gaps":     3,

  // Pipeline — the core blueprint steps
  // 2026-04-25: research bumped 25 → 60 to cover the premium upgrade
  // (recursive expansion via saas-cache + LLM hybrid, strength scoring,
  // position taxonomy, signal extraction). Old runs returned 3-5
  // competitors; new runs return up to 20 with full intel — ~3x token cost.
  // The first reading of an idea is free — it is the checkpoint that stops a
  // misreading becoming thirty wrong sections, and charging for it would make
  // founders skip the step that protects the spend. Every RE-read is billed,
  // because each one re-reads the attached files: a 293 KB PDF is ~343k input
  // tokens, about $1 a call, and the loop was otherwise free to replay.
  "understanding_reread":  8,
  "research":             60,
  "analysis":             30,
  "product-definition":   12,
  "architecture":         20,
  "features":             25,
  "technical-design":     30,
  "phases":               15,
  "initiatives":          12,
  "event-flows":          15,
  "decisions":            10,
  "release-planning":     10,
  "frontend-blueprint":   40,    // 🔒 Starter+
  // Renders 20 screens as images through the OpenAI image models. Priced
  // off real spend: ~$0.15-0.20 per high-quality image plus three
  // art-direction probes, so a run costs us roughly $3-4.
  "frontend-visuals":     90,    // 🔒 Starter+
  "autopilot":           150,    // 🔒 Starter+ — bundled

  // Output
  "prompts":              30,    // 🔒 Starter+ — Master Prompt Pack
  "documentation.basic":   8,
  "documentation.full":   14,    // 🔒 Starter+
  "documentation.large":  18,    // 🔒 Starter+
  "documentation.polish":  8,    // 🔒 Pro+
  "documentation.doc-chat": 3,   // 🔒 Starter+

  // Misc
  "recovery":              8,
  "bug-repro":             5,
  "improvement-suggest":   5,

  // Tools
  "site-audit":           25,

  // Growth — Haiku-backed outreach actions. Costs computed at the same
  // ~$0.0025-per-credit ratio as Projects research (60 credits @ $0.15):
  //   $0.0063 enrichment   → 3 credits  (web_search overhead)
  //   $0.0136 quick-launch → 6 credits  (high-value, one-time per campaign)
  //   $0.0033 website scan → 1 credit   (round down for UX)
  //   $0.0026 reply classify → 1 credit (cron, frequent)
  //   $0.0020 reply draft   → 1 credit
  //   $0.0020 personalize   → 1 credit  (per email batch send)
  //   $0.0016 LinkedIn DM   → 1 credit  (UI click)
  //   $0.0027 prompt refine → 1 credit  (UI helper)
  "outreach.lead-enrichment":   3,
  "outreach.email-personalize": 1,
  "outreach.reply-classify":    1,
  "outreach.reply-draft":       1,
  "outreach.quick-launch":      6,
  "outreach.linkedin-dm":       1,
  "outreach.website-scan":      1,
  "outreach.prompt-refine":     1,

  // Tutorial / Demo recorder. Costs ~$0.30-0.70 actual; charged 80 credits
  // (~$0.20 retail) — discounted because video is high-leverage content
  // that drives more downstream usage. Cap raises later if margins tighten.
  "tutorial.video-generate":   80,    // 🔒 Starter+

  // ── Idea Validation Report — per-section pricing (Phase B, 2026-05-18) ──
  //
  // Two flat per-section actions replace all the old tier-based ones.
  // Selection of which to charge happens in section-pricing.ts based on
  // sectionKey. This keeps the ledger reason-string set tiny (just two
  // distinct entries) while the actual cost varies by section nature.
  //
  // Economics (target margins assume Phase F input-bloat fix lands; until
  // then real cost is ~2x and margins are correspondingly lower):
  //   Standard @ 20 cr   ≈ ₹52 retail   · target ~₹4-7 real cost · ~90% margin
  //   Premium  @ 50 cr   ≈ ₹129 retail  · target ~₹10-18 real cost · ~89% margin
  //
  // Total run cost (target):
  //   Greenfield (25 sections, 4 premium*) = 21×20 + 4×50 = 620 cr
  //   Upgrade    (5 sections,  1 premium)  =  4×20 + 1×50 = 130 cr
  //   * premium greenfield sections: quick-verdict, jtbd-analysis,
  //     risk-register, validation-experiments
  //
  // See src/lib/idea-validation/section-pricing.ts for the section→tier
  // map. Locked-in test: src/lib/idea-validation/__tests__/section-pricing.test.ts
  "idea-validation.section-standard":  20,
  "idea-validation.section-premium":   50,

  // ── V3 Pro tier (2026-05-27) ─────────────────────────────────────────
  // 6-stage per-section pipeline. Roughly 50% more expensive than V2
  // standard sections to cover Plan + Research + Polish + (sometimes)
  // Refine stages on top of the Draft + Critique that V2 already does.
  //
  // Total target for greenfield Pro run: ~1500 cr
  //   = 21 standard × 35 + 9 premium × 80
  //   = 735 + 720 = 1455 cr (close enough to the 1500 round number).
  //
  // Pricing fits inside the "Pro Validation" purchase tier — founders who
  // want consulting-grade output buy this once instead of running V2 + a
  // human consultant on the side.
  "idea-validation.section-pro-standard": 35,
  "idea-validation.section-pro-premium":  80,
  // Own-AI step: no model call of ours, so the fee only covers the checks,
  // storage and assembly. 1 here; 2 in metered credits (metered.ts).
  "idea-validation.byo-step":              1,

  // ── DEPRECATED idea-validation actions ─────────────────────────────────
  // Kept registered so historical CreditLedger rows still resolve their
  // reason → cost. NEW code paths must NOT use these — use the per-section
  // actions above instead. Costs frozen at their final pre-deprecation
  // values for audit clarity.
  "idea-validation.quick":              100,   // @deprecated 2026-05-18
  "idea-validation.full":              1200,   // @deprecated 2026-05-18
  "idea-validation.full-rerun":        1000,   // @deprecated 2026-05-18
  "idea-validation.section-full":        60,   // @deprecated 2026-05-18
  "idea-validation.section-rerun-quick": 30,   // @deprecated 2026-05-18
  "idea-validation.section-rerun-full":  80,   // @deprecated 2026-05-18
  "idea-validation.upgrade":             100,  // @deprecated 2026-05-18
  "idea-validation.section-rerun-upgrade": 30, // @deprecated 2026-05-18
}

// ── Feature gates ───────────────────────────────────────────────────────────
// Per-action minimum plan. Free-tier actions omitted; everything in this
// map needs at least the listed plan even if the user has the credits.
//
// Polish is intentionally Pro+ only — Starter users see the lock + upgrade
// CTA on the Polish button.

export const FEATURE_GATES: Partial<Record<CreditAction, PlanId>> = {
  // Free-blocked (Starter+ required)
  "technical-design":     "starter",
  "phases":               "starter",
  "initiatives":          "starter",
  "event-flows":          "starter",
  "decisions":            "starter",
  "release-planning":     "starter",
  "frontend-blueprint":   "starter",
  "frontend-visuals":     "starter",
  "autopilot":            "starter",
  "prompts":              "starter",
  "documentation.full":   "starter",
  "documentation.large":  "starter",
  "documentation.doc-chat": "starter",
  "tutorial.video-generate": "starter",

  // Pro-only
  "documentation.polish": "pro",
}

// ── Per-plan limits ─────────────────────────────────────────────────────────
// Hard caps that exist independent of credit balance. Designed so paying
// users get a predictable experience and free users have a clear ceiling.

export interface PlanLimits {
  /** Maximum active projects this plan can own. null = unlimited */
  projects: number | null
  /** How many times a single AI action can be regenerated per project.
   *  null = unlimited. Counts every charge for that action on the project,
   *  so the 1st generation IS the 1st use of the quota.            */
  regenPerAction: number | null
  /** Total polishes allowed per project (only relevant when polish is unlocked). */
  polishPerProject: number | null
  /** Team-member seat cap INCLUDING the owner. 1 = solo, 100 = Team plan.
   *  Pending invites count toward this limit (so seats can't be overbooked). */
  seats: number

  // ── Outreach engine limits ────────────────────────────────────────────
  // Hard ceilings on the cold-outreach surface. Free gets enough to feel
  // the product; Starter+ unlocks AI lead enrichment + discovery; Pro
  // unlocks multi-channel + autopilot + CRM + webhooks + public API.
  /** Max connected sender accounts (Gmail/Outlook/SMTP). 0 = outreach disabled. */
  outreachSenders: number
  /** Hard cap on total sends per workspace per day, summed across all senders. */
  outreachDailySends: number
}

export const PLAN_LIMITS: Record<PlanId, PlanLimits> = {
  // regenPerAction is null (unlimited) on EVERY plan — the per-step regen cap
  // was removed 2026-08-23 (founder call: it hurt UX and users still pay
  // credits per regen, which is the real cost control). Kept as a field so the
  // ledger guards (`regenPerAction !== null`) simply no-op everywhere.
  free:    { projects: 1,    regenPerAction: null, polishPerProject: 0,    seats: 1,   outreachSenders: 1,  outreachDailySends: 50    },
  starter: { projects: 3,    regenPerAction: null, polishPerProject: 0,    seats: 5,   outreachSenders: 3,  outreachDailySends: 500   },
  pro:     { projects: 10,   regenPerAction: null, polishPerProject: null, seats: 10,  outreachSenders: 10, outreachDailySends: 2000  },
  team:    { projects: null, regenPerAction: null, polishPerProject: null, seats: 20,  outreachSenders: 25, outreachDailySends: 10000 },
}

// ── Outreach feature gates ──────────────────────────────────────────────────
// Per-feature minimum plan. Same shape as FEATURE_GATES but keyed on outreach
// feature names instead of CreditAction. Single source of truth for the
// /api/outreach/* gates and the upgrade-prompt UI.
//
// Why these tiers:
//   • Discovery + AI enrichment + reply-assistant = Starter+ — they need
//     real Claude budget; free can't subsidize that.
//   • Multi-channel + autopilot + CRM = Pro+ — these are the "I'm running
//     a real outreach motion" features and price-anchor Pro.
//   • Webhooks = Pro+.
//   • Public API = Team. Moved off Pro on 2026-09-10 so that BOTH key
//     systems answer to one rule — the MCP keys at /app/settings/api-keys
//     had no plan check whatsoever, and leaving outreach on Pro would have
//     meant two different answers to "which plan gets the API". The single
//     source of truth is API_ACCESS_PLAN in lib/api-keys/plan-gate.ts.

export type OutreachFeature =
  | "outreach.basic"          // create campaigns, manual leads, manual sends
  | "outreach.discovery"      // ICP gen + auto-discovery (Anthropic web_search)
  | "outreach.enrichment"     // per-lead AI enrichment + scoring
  | "outreach.reply_assistant"// AI-drafted replies
  | "outreach.multi_channel"  // LinkedIn DM + Twitter DM (manual paste flow)
  | "outreach.autopilot"      // goal-driven recommendations + auto-apply
  | "outreach.crm"            // HubSpot / future CRM integrations
  | "outreach.webhooks"       // outbound webhook subscriptions
  | "outreach.public_api"     // Bearer-token API + scoped keys

export const OUTREACH_FEATURE_GATES: Record<OutreachFeature, PlanId> = {
  "outreach.basic":           "free",
  "outreach.discovery":       "starter",
  "outreach.enrichment":      "starter",
  "outreach.reply_assistant": "starter",
  "outreach.multi_channel":   "pro",
  "outreach.autopilot":       "pro",
  "outreach.crm":             "pro",
  "outreach.webhooks":        "pro",
  "outreach.public_api":      "team",
}

export function outreachFeatureGate(feature: OutreachFeature): PlanId {
  return OUTREACH_FEATURE_GATES[feature] ?? "free"
}

/** Seat limit helper — single source of truth for team-size checks. */
// Community Edition: no plans to sell, so every workspace gets everything.
// The plan tables above stay only because shared screens read their labels.
const CE_LIMITS: PlanLimits = { ...PLAN_LIMITS.team, projects: null, regenPerAction: null, polishPerProject: null, seats: 1000 }

export function seatLimitFor(_plan: string): number {
  return CE_LIMITS.seats
}

const PLAN_RANK: Record<PlanId, number> = { free: 0, starter: 1, pro: 2, team: 3 }

export function planMeetsGate(_userPlan: string, _gate: PlanId | undefined): boolean {
  return true
}

export function planRank(plan: string): number {
  return PLAN_RANK[(plan as PlanId)] ?? 0
}

export function nextPlanAbove(plan: string): PlanId | undefined {
  const r = planRank(plan)
  if (r >= PLAN_RANK.team) return undefined
  if (r >= PLAN_RANK.pro)  return "team"
  if (r >= PLAN_RANK.starter) return "pro"
  return "starter"
}

export function creditCost(action: CreditAction): number {
  return CREDIT_COSTS[action] ?? 0
}

export function featureGate(_action: CreditAction): PlanId | undefined {
  return undefined
}

/**
 * The plan a workspace's ENTITLEMENT should be judged against.
 *
 * Credits are bought goods, not a lease. When a paid plan ends we deliberately
 * keep the balance — the customer paid for it — but every feature gate reads
 * `workspace.plan`, so those credits became unspendable on almost everything
 * the moment the plan lapsed. The product then displayed a balance and refused
 * to work, which is the single behaviour that has cost us the most trust.
 *
 * So entitlement is the better of the current plan and the plan the remaining
 * credits were granted under, and only while a balance actually remains. Spend
 * them down and the tier falls back to what is really being paid for.
 *
 * The free signup grant is excluded: `creditsGrantedPlan` is only stamped for
 * paid resets, so a trial cannot unlock paid features.
 */
export function entitlementPlan(
  _workspacePlan: string,
  _creditsGrantedPlan: string | null | undefined,
  _credits: number,
): PlanId {
  return "team"
}

export function planLimits(_plan: string): PlanLimits {
  return CE_LIMITS
}

// ── Documentation pricing map ───────────────────────────────────────────────
// Different doc types have different output sizes, so we charge accordingly.
// This is the single place that classifies each generated document.
//
//   basic  — short docs available on the Free tier (PRD, Onboarding, etc.)
//   full   — medium docs, Starter+ only (Architecture, Roadmap, etc.)
//   large  — longest docs (API Reference, Business Plan, Pitch Deck)
const DOC_TYPE_TIER: Record<string, "basic" | "full" | "large"> = {
  // Basic — open to free
  "prd":             "basic",
  "onboarding":      "basic",
  "developer":       "basic",
  "handoff":         "basic",
  "user-research":   "basic",
  "stakeholder":     "basic",

  // Full — Starter+
  "architecture":    "full",
  "technical":       "full",
  "features":        "full",
  "product-roadmap": "full",
  "arc42":           "full",
  "investor":        "full",
  "competitive":     "full",
  "gtm-plan":        "full",
  "pricing":         "full",
  "revenue-model":   "full",
  "risk-register":   "full",

  // Large — Starter+ but heavier
  "api":             "large",
  "business-plan":   "large",
  "pitch-deck":      "large",
}

export function docTypeAction(docType: string): CreditAction {
  const tier = DOC_TYPE_TIER[docType] ?? "basic"
  if (tier === "large") return "documentation.large"
  if (tier === "full")  return "documentation.full"
  return "documentation.basic"
}
