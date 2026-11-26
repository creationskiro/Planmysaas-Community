// ────────────────────────────────────────────────────────────────
// Idea enrichment helpers — derive auto-fill wizard values from
// the rich detail fields we already store. Ensures every idea's
// "Plan this SaaS" button produces a complete prefill.
// ────────────────────────────────────────────────────────────────

import type { ListItem } from "@/types/content"

/** Map directory slug → human-readable category for the wizard */
export function deriveCategoryFromDirSlug(dirSlug: string): string {
  const map: Record<string, string> = {
    "million-dollar-saas-ideas": "Platform SaaS",
    "b2b-saas-ideas": "B2B SaaS",
    "micro-saas-ideas": "Micro-SaaS",
    "ai-saas-ideas": "AI / ML",
    "no-code-saas-ideas": "No-Code",
    "fintech-saas-ideas": "FinTech",
    "healthtech-saas-ideas": "HealthTech",
    "edtech-saas-ideas": "EdTech",
    "developer-tools-saas-ideas": "Developer Tools",
    "marketing-saas-ideas": "Marketing",
    "weekend-project-saas-ideas": "Consumer App",
    "real-estate-saas-ideas": "Real Estate",
    "ecommerce-saas-ideas": "E-commerce",
    "legaltech-saas-ideas": "LegalTech",
    "hrtech-saas-ideas": "HR Tech",
    "travel-saas-ideas": "Travel / Hospitality",
    "logistics-saas-ideas": "Logistics / Supply Chain",
  }
  return map[dirSlug] || "SaaS"
}

/** Detect target platform from tech stack + tags */
export function deriveTargetPlatform(idea: ListItem): string[] {
  if (idea.targetPlatform && idea.targetPlatform.length > 0) return idea.targetPlatform

  const platforms = new Set<string>()
  const stackLower = (idea.techStack || []).map(t => t.toLowerCase()).join(" ")
  const tagsLower = (idea.tags || []).map(t => t.toLowerCase()).join(" ")
  const descLower = (idea.description + " " + (idea.solution || "")).toLowerCase()
  const haystack = `${stackLower} ${tagsLower} ${descLower}`

  // Always include Web for SaaS
  platforms.add("Web")

  if (/\bios\b|swift|swiftui|react native|flutter|mobile app|ios app/.test(haystack)) {
    platforms.add("iOS")
  }
  if (/android|kotlin|react native|flutter|mobile app|android app/.test(haystack)) {
    platforms.add("Android")
  }
  if (/chrome extension|browser extension|chrome ext|edge extension/.test(haystack)) {
    platforms.add("Browser Extension")
  }
  if (/\bapi\b|rest api|api-first|webhook|sdk|developer api/.test(haystack)) {
    platforms.add("API")
  }
  if (/desktop|electron|macos app|windows app|native desktop/.test(haystack)) {
    platforms.add("Desktop")
  }
  if (/cli\b|command line|terminal tool|npm package/.test(haystack)) {
    platforms.add("CLI")
  }

  return Array.from(platforms)
}

/** Classify the business model cleanly from the revenue model text */
export function deriveBusinessModel(idea: ListItem): string {
  const src = (idea.revenueModel || "").toLowerCase()
  if (!src) return "Subscription"

  const hasFree = /\bfree(mium)?\b|free tier|free plan/.test(src)
  const hasUsage = /per-?\s?(api|call|request|token|seat|user|message|transaction|booking|employee|property|unit|room|shipment)|usage-?based|pay-?as-?you-?go|metered/.test(src)
  const hasCommission = /commission|take[- ]?rate|transaction fee|percent(age)? of|% of|revenue share/.test(src)
  const hasOneTime = /one[- ]?time|lifetime deal|ltd\b|single purchase/.test(src)
  const hasSubscription = /\/mo\b|\$\d+\s*\/\s*month|monthly|per month|annual|\/year|\/yr/.test(src) || /tier/.test(src)

  if (hasFree && hasSubscription && hasUsage) return "Freemium + Usage-based"
  if (hasFree && hasSubscription) return "Freemium"
  if (hasSubscription && hasUsage) return "Hybrid (Subscription + Usage)"
  if (hasCommission) return "Marketplace / Commission"
  if (hasUsage) return "Usage-based"
  if (hasOneTime && hasSubscription) return "Hybrid (Subscription + One-time)"
  if (hasOneTime) return "One-time Purchase"
  if (hasSubscription) return "Subscription"
  return "Subscription"
}

/** Produce a clean, investor-ready tagline (1 sentence) */
export function deriveTagline(idea: ListItem): string {
  if (idea.tagline) return idea.tagline
  // description is often already a solid tagline — use first sentence
  const desc = idea.description || ""
  const firstSentence = desc.split(/\.\s/)[0]?.trim()
  if (firstSentence && firstSentence.length <= 140) {
    return firstSentence.endsWith(".") ? firstSentence : firstSentence + "."
  }
  return desc.slice(0, 140).trim() + (desc.length > 140 ? "…" : "")
}

/** Clean pricing details copy for wizard prefill */
export function derivePricingDetails(idea: ListItem): string {
  if (idea.pricingDetails) return idea.pricingDetails
  return (idea.revenueModel || "").trim()
}

/** Full wizard prefill payload — single source of truth for auto-fill */
export interface WizardPrefill {
  name: string
  tagline: string
  category: string
  projectType: "Full Product" | "MVP" | "Feature" | "Redesign" | "Custom"
  problemStatement: string
  targetAudience: string
  businessModel: string
  targetPlatform: string[]
  keyFeatures: string[]
  techStack: string
  pricingDetails: string
  /** Additional context PlanMySaaS can use for richer generation */
  whyNow?: string
  marketSize?: string
  competitors?: string
  sourceIdeaSlug?: string
  sourceDirSlug?: string
}

export function buildPrefill(idea: ListItem, dirSlug: string): WizardPrefill {
  const competitorsLine = (idea.competitors || [])
    .slice(0, 4)
    .map(c => c.name)
    .join(", ")

  return {
    name: idea.title,
    tagline: deriveTagline(idea),
    category: deriveCategoryFromDirSlug(dirSlug),
    projectType: "Full Product",
    problemStatement: idea.problemStatement || idea.description,
    targetAudience: idea.targetAudience || "",
    businessModel: deriveBusinessModel(idea),
    targetPlatform: deriveTargetPlatform(idea),
    keyFeatures: idea.keyFeatures || [],
    techStack: (idea.techStack || []).join(", "),
    pricingDetails: derivePricingDetails(idea),
    whyNow: idea.whyNow,
    marketSize: idea.marketSize,
    competitors: competitorsLine || undefined,
    sourceIdeaSlug: idea.slug,
    sourceDirSlug: dirSlug,
  }
}
