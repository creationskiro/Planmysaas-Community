/**
 * Smart-defaults for the Phase-2 build form
 * ───────────────────────────────────────────────────────────────────────────
 * When a founder lands on /app/ideas/[id]/build we pre-fill the project shell
 * (name, type, target platforms, design direction) with intelligent defaults
 * derived from the validation context. The founder confirms or tweaks —
 * mostly confirms.
 *
 * No AI calls here — pure heuristics over the structured snapshot. Cheap,
 * deterministic, runs in <1ms on a server component.
 */

import type { ValidationContext } from "./promotion-context"

export interface ProjectTypeRecommendation {
  /** Stable id used in radio value. */
  key:    string
  /** Human label e.g. "Web app + API". */
  label:  string
  /** 1-2 line "why this fits" with a specific validation citation. */
  reason: string
  /** Suggested platforms when this option is selected. */
  platforms: string[]
  /** Suggested tech stack categories. */
  techHints: string[]
}

export interface BuildDefaults {
  /** Pre-filled project name (founder edits if they want). */
  projectName:        string
  /** Up to 3 project-type options ranked by fit. First = highly recommended. */
  projectTypes:       ProjectTypeRecommendation[]
  /** Suggested platforms from the top recommendation. */
  suggestedPlatforms: string[]
  /** Suggested tech-stack chips. */
  suggestedTech:      string[]
  /** Suggested design direction one-liner. */
  designDirection:    string
  /** Suggested founder notes (validation summary baked into project memory). */
  founderNotesSeed:   string
  /** 5-8 highlight rows for the summary card at top of the form. */
  highlights:         Array<{ label: string; value: string; emphasis?: boolean }>
}

const COMMON_PLATFORMS = ["Web", "iOS", "Android", "Desktop", "Browser extension", "API only", "CLI"] as const

/**
 * Detect a coarse "industry hint" from validation context. Used to bias
 * project-type recommendations. Returns one of: "b2b-saas" | "b2c-app" |
 * "marketplace" | "developer-tool" | "mobile-first" | "regulated" | "generic".
 */
function detectIndustryHint(ctx: ValidationContext): string {
  const text = [
    ctx.primaryProblem,
    ctx.summary,
    ...(ctx.legalIndustries ?? []),
    ...(ctx.personas ?? []).map((p) => `${p.name} ${p.role ?? ""}`),
  ].filter(Boolean).join(" ").toLowerCase()

  if (/fintech|banking|payment|loan|insurance|kyc|aml/.test(text)) return "regulated"
  if (/health|medical|patient|hipaa|clinic|pharma/.test(text))     return "regulated"
  if (/edu|student|school|kids|child/.test(text))                  return "regulated"
  if (/marketplace|seller|buyer|two-sided|commission/.test(text))  return "marketplace"
  if (/developer|engineer|api|sdk|cli|github/.test(text))          return "developer-tool"
  if (/consumer|social|video|content|creator|chat/.test(text))     return "b2c-app"
  if (/mobile|ios|android|on-the-go|field/.test(text))             return "mobile-first"
  return "b2b-saas"
}

/**
 * Project-type recommendations per industry hint. Order is rank.
 * Each recommendation cites the validation finding that justified it.
 */
function recommendProjectTypes(ctx: ValidationContext): ProjectTypeRecommendation[] {
  const hint = detectIndustryHint(ctx)
  const competitorCount = ctx.competitors?.length ?? 0
  const cite = ctx.primaryProblem ? "matches your problem statement" : "matches your validated context"
  const competitorCite = competitorCount > 0 ? `competing against ${competitorCount} validated player${competitorCount === 1 ? "" : "s"}` : cite

  switch (hint) {
    case "regulated":
      return [
        {
          key:    "web-saas-compliance",
          label:  "Web SaaS with compliance core",
          reason: `Regulated industry detected (${ctx.legalIndustries?.[0] ?? "compliance-heavy"}). Web-first lets you ship audit logs, role gates, and consent flows where regulators expect them.`,
          platforms: ["Web"],
          techHints: ["Next.js", "PostgreSQL", "RBAC", "Audit logging"],
        },
        {
          key:    "web-mobile-companion",
          label:  "Web SaaS + mobile companion",
          reason: "Add a thin mobile app for end-user-facing flows once compliance core is solid.",
          platforms: ["Web", "iOS", "Android"],
          techHints: ["Next.js", "React Native", "PostgreSQL"],
        },
      ]
    case "marketplace":
      return [
        {
          key:    "two-sided-web-app",
          label:  "Two-sided web marketplace",
          reason: `Marketplace economics need both sides on the same surface. Web-first wins because ${competitorCite} also start there.`,
          platforms: ["Web"],
          techHints: ["Next.js", "Stripe Connect", "PostgreSQL", "Search"],
        },
        {
          key:    "marketplace-mobile-supply",
          label:  "Mobile-first for supply, web for demand",
          reason: "Suppliers (drivers, sellers, providers) are often on the move. Demand side stays on web for higher conversion.",
          platforms: ["Web", "iOS", "Android"],
          techHints: ["Next.js", "React Native", "Stripe Connect"],
        },
      ]
    case "developer-tool":
      return [
        {
          key:    "api-first-with-dashboard",
          label:  "API-first with web dashboard",
          reason: `Developers are your users — API + docs + CLI is the on-ramp; the dashboard is for billing, observability, team. ${competitorCite}.`,
          platforms: ["API only", "Web", "CLI"],
          techHints: ["Node.js", "OpenAPI", "PostgreSQL", "CLI"],
        },
        {
          key:    "cli-plus-self-hosted",
          label:  "CLI tool + self-hosted option",
          reason: "Developer tools that ship a self-hosted path get adoption inside enterprises that block SaaS.",
          platforms: ["CLI", "Web"],
          techHints: ["Go", "Docker", "PostgreSQL"],
        },
      ]
    case "b2c-app":
      return [
        {
          key:    "mobile-first-pwa",
          label:  "Mobile-first PWA",
          reason: `Consumer use-cases skew mobile. PWA ships fast and dodges app-store review while you validate ${cite}.`,
          platforms: ["Web", "iOS", "Android"],
          techHints: ["Next.js", "PWA", "Service workers"],
        },
        {
          key:    "native-mobile-apps",
          label:  "Native iOS + Android apps",
          reason: "Once PWA validates, native unlocks push notifications + revenue (in-app purchase).",
          platforms: ["iOS", "Android"],
          techHints: ["React Native", "Push notifications"],
        },
        {
          key:    "web-app-only",
          label:  "Web app only (lean MVP)",
          reason: "Cheapest validation path — ships in weeks instead of months.",
          platforms: ["Web"],
          techHints: ["Next.js", "PostgreSQL"],
        },
      ]
    case "mobile-first":
      return [
        {
          key:    "native-mobile-apps",
          label:  "Native iOS + Android apps",
          reason: `Field/on-the-go use case detected from personas. Native unlocks offline mode, location, camera.`,
          platforms: ["iOS", "Android"],
          techHints: ["React Native", "Offline-first", "SQLite"],
        },
        {
          key:    "mobile-first-pwa",
          label:  "Mobile-first PWA",
          reason: "Faster to validate than native — ship a PWA, see if usage justifies native investment.",
          platforms: ["Web", "iOS", "Android"],
          techHints: ["Next.js", "PWA"],
        },
      ]
    case "b2b-saas":
    default:
      return [
        {
          key:    "web-saas",
          label:  "Web SaaS (multi-tenant)",
          reason: `Standard B2B SaaS shape. ${competitorCite} — fits the category players already in your space.`,
          platforms: ["Web"],
          techHints: ["Next.js", "PostgreSQL", "Multi-tenancy", "Stripe"],
        },
        {
          key:    "web-saas-with-extension",
          label:  "Web SaaS + browser extension",
          reason: "Extension widens the surface where workers already spend the day (Gmail, LinkedIn, Notion).",
          platforms: ["Web", "Browser extension"],
          techHints: ["Next.js", "Chrome extension", "PostgreSQL"],
        },
        {
          key:    "web-saas-with-api",
          label:  "Web SaaS + public API",
          reason: "API tier opens enterprise distribution + integrations marketplace later.",
          platforms: ["Web", "API only"],
          techHints: ["Next.js", "OpenAPI", "PostgreSQL"],
        },
      ]
  }
}

/**
 * Pick a design direction from validation context. Premium-by-default
 * because PlanMySaaS users skew toward consulting-grade output. Hints
 * sourced from validated industry + competitive context.
 */
function pickDesignDirection(ctx: ValidationContext): string {
  const hint = detectIndustryHint(ctx)
  if (hint === "regulated")     return "Trustworthy + structured. Calm palette, clear hierarchy, compliance-friendly typography."
  if (hint === "developer-tool") return "Terminal-grade clarity. Monospace headlines, dense data, dark-mode-first."
  if (hint === "b2c-app")       return "Friendly + tactile. Vibrant accents, generous whitespace, micro-interactions."
  if (hint === "marketplace")   return "Conversion-focused. Strong CTAs, photo-rich, social proof above the fold."
  return "Modern + premium. Stripe/Linear-grade polish, subtle motion, dark/light parity."
}

/**
 * Highlights row that goes in the summary card at top of the form.
 * Picks the most-information-dense facts the founder will recognise.
 */
function buildHighlights(ctx: ValidationContext): BuildDefaults["highlights"] {
  const out: BuildDefaults["highlights"] = []
  if (ctx.verdict) {
    out.push({ label: "Verdict", value: ctx.verdict + (ctx.verdictScore ? ` · ${ctx.verdictScore}/100` : ""), emphasis: true })
  }
  if (ctx.primaryProblem) out.push({ label: "Problem", value: truncate(ctx.primaryProblem, 110) })
  if (ctx.tam !== undefined) {
    const m = ctx.sam !== undefined ? `TAM $${fmt(ctx.tam)} · SAM $${fmt(ctx.sam)}` : `TAM $${fmt(ctx.tam)}`
    out.push({ label: "Market", value: m })
  }
  if (ctx.competitors?.length) {
    out.push({ label: "Competition", value: `${ctx.competitors.length} player${ctx.competitors.length === 1 ? "" : "s"} mapped` })
  }
  if (ctx.wtpOptimal !== undefined) {
    out.push({ label: "Pricing anchor", value: `$${ctx.wtpOptimal}/mo (validated WTP)` })
  }
  if (ctx.distribution?.primaryChannel) {
    out.push({ label: "Channel", value: ctx.distribution.primaryChannel })
  }
  if (ctx.legalIndustries?.length) {
    out.push({ label: "Compliance", value: ctx.legalIndustries.join(", ") })
  }
  return out
}

function fmt(n: number): string {
  if (n >= 1_000_000_000) return (n / 1_000_000_000).toFixed(1) + "B"
  if (n >= 1_000_000)     return (n / 1_000_000).toFixed(1) + "M"
  if (n >= 1_000)         return (n / 1_000).toFixed(1) + "K"
  return String(n)
}

function truncate(s: string, max: number): string {
  if (s.length <= max) return s
  return s.slice(0, max - 1).trimEnd() + "…"
}

/**
 * Derive a project name from an idea raw input. Picks the first 5-7 words,
 * title-cases them. Founder is free to overwrite.
 */
/** Words a name must not end on ("A booking and reminder app for"). */
const DANGLING = new Set(["a", "an", "the", "and", "or", "for", "of", "to", "in", "on", "with", "that", "which", "who", "by", "at", "from", "your", "our", "my"])

function deriveProjectName(rawInput: string, fallback = "New project", title?: string | null): string {
  // The idea's own title (generated when the validation starts, or the
  // founder's) is the better name whenever there is one.
  const t = title?.trim().replace(/\s+/g, " ")
  if (t && t.length >= 3 && !/^untitled/i.test(t)) return t.length > 60 ? t.slice(0, 57) + "…" : t
  const cleaned = rawInput.trim().replace(/\s+/g, " ").split(/[.:;!?\n]/)[0]
  if (!cleaned) return fallback
  const words = cleaned.split(" ").slice(0, 6)
  while (words.length > 2 && DANGLING.has(words[words.length - 1].toLowerCase().replace(/[^a-z]/g, ""))) words.pop()
  let name = words.join(" ").replace(/[.,;!?]+$/, "")
  if (name.length > 60) name = name.slice(0, 57) + "…"
  // Title-case the first word
  return name.charAt(0).toUpperCase() + name.slice(1)
}

export function buildDefaults(ctx: ValidationContext, rawInput: string, title?: string | null): BuildDefaults {
  const projectTypes = recommendProjectTypes(ctx)
  const top = projectTypes[0]
  const founderNotesSeed = [
    ctx.summary && `Validated thesis: ${ctx.summary}`,
    ctx.primaryProblem && `Primary problem: ${ctx.primaryProblem}`,
    ctx.distribution?.primaryChannel && `Primary acquisition channel: ${ctx.distribution.primaryChannel}`,
    // USD as the validation measured it; the plan prices in the market's currency.
    ctx.wtpOptimal && `Validated price anchor: $${ctx.wtpOptimal}/mo (USD)`,
  ].filter(Boolean).join("\n")

  return {
    projectName:        deriveProjectName(rawInput, "New project", title),
    projectTypes,
    suggestedPlatforms: top?.platforms ?? ["Web"],
    suggestedTech:      top?.techHints ?? ["Next.js", "PostgreSQL"],
    designDirection:    pickDesignDirection(ctx),
    founderNotesSeed,
    highlights:         buildHighlights(ctx),
  }
}

export const ALL_PLATFORMS = COMMON_PLATFORMS
