/**
 * The third-party services a stored plan uses, read from its architecture
 * (component labels, technologies, descriptions, the integration map and tech
 * stack), the founder's idea (tech preferences, integrations, features) and
 * the product definition's modules.
 */

import { detectServices, type DetectedServices } from "./detect"
import { SERVICE_CATALOG, catalogEntry } from "./catalog"
import { detectApplePlatforms } from "@/lib/platforms/apple"

interface PlanLike {
  architecture?: {
    nodes: Array<{ label: string; tech?: string | null; description?: string | null; responsibilities?: string[] }>
    meta?: Record<string, unknown> | null
  } | null
  idea?: {
    targetPlatform?: unknown
    /** ProjectIdea.brief — its sign-in methods name services (lib/project-brief). */
    brief?: unknown
    techPrefs?: string | null
    integrations?: string | null
    keyFeatures?: unknown
    advancedFeatures?: unknown
  } | null
  productDefinition?: {
    coreModules?: Array<{ name: string; description?: string }>
    advancedModules?: Array<{ name: string; description?: string }>
  } | null
}

const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [])

function signInPhrases(brief: unknown): string[] {
  const signIn = (brief && typeof brief === "object" ? (brief as { signIn?: unknown }).signIn : undefined)
  return strings(signIn).map(m => (/^(google|apple|microsoft|github)$/i.test(m.trim()) ? `Sign in with ${m.trim()}` : m))
}

export function servicesFromPlan(plan: PlanLike): DetectedServices {
  const meta = plan.architecture?.meta ?? {}
  const integrationMap = Array.isArray(meta.integrationMap) ? meta.integrationMap as Array<Record<string, unknown>> : []
  const integrations = integrationMap.map(i => (typeof i?.service === "string" ? i.service : "")).filter(Boolean)
  const texts = [
    ...(plan.architecture?.nodes ?? []).flatMap(n => [n.label, n.tech ?? "", n.description ?? "", ...(n.responsibilities ?? [])]),
    ...strings(meta.techStack),
    ...integrationMap.map(i => [i?.service, i?.purpose, i?.protocol].filter(x => typeof x === "string").join(" ")),
    plan.idea?.techPrefs ?? "",
    plan.idea?.integrations ?? "",
    ...strings(plan.idea?.keyFeatures),
    // "Google" / "Apple" chosen as sign-in methods are those providers' services.
    ...signInPhrases(plan.idea?.brief),
    ...strings(plan.idea?.advancedFeatures),
    ...[...(plan.productDefinition?.coreModules ?? []), ...(plan.productDefinition?.advancedModules ?? [])]
      .map(m => `${m.name} ${m.description ?? ""}`),
  ]
  const detected = detectServices({ texts, integrations })

  // Shipping on an Apple platform means following Apple's design rules — read
  // from Apple's own pages like any vendor's (lib/platforms/apple.ts).
  const apple = detectApplePlatforms({
    targetPlatform: plan.idea?.targetPlatform,
    tech:           [strings(meta.techStack), plan.idea?.techPrefs ?? ""],
    names:          [
      ...(plan.architecture?.nodes ?? []).map(n => n.label),
      ...[...(plan.productDefinition?.coreModules ?? []), ...(plan.productDefinition?.advancedModules ?? [])].map(m => m.name),
    ],
  })
  const design = apple.length ? catalogEntry("apple-design") : undefined
  if (design && !detected.known.some(s => s.key === design.key)) detected.known.push(design)
  // Apple's design and build guides — for the stages that design and build
  // the interface (lib/platforms/apple-guide.ts).
  detected.guides = apple.length ? SERVICE_CATALOG.filter(s => s.use === "guide" && s.key.startsWith("apple-guide-")) : []
  return detected
}
