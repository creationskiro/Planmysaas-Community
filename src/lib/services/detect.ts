/**
 * Which third-party services a planned product uses — read from what the plan
 * says (architecture components, integration map, tech stack, the founder's
 * idea and modules). Pure.
 */

import { SERVICE_CATALOG, type CatalogService } from "./catalog"

/** Things an integration map lists that are infrastructure, not a service
 *  with its own developer terms worth reading. */
const NOT_A_SERVICE = /^(postgres(ql)?|redis|bullmq|next\.?js|react|node(\.js)?|prisma|docker|kubernetes|nginx|typescript|tailwind|vercel|netlify|coolify|railway|render|fly\.io|neon|upstash|cloudflare( cdn)?|cdn|smtp|https?|rest|webhooks?|cron|queue|cache|database|s3-compatible storage|sentry|posthog|mixpanel|opentelemetry|datadog|grafana)$/i

export interface DetectInput {
  /** Any free text describing the plan: component labels, tech, descriptions, idea, modules. */
  texts: string[]
  /** Names from the architecture's integration map — the external services it calls. */
  integrations?: string[]
}

export interface DetectedServices {
  known:   CatalogService[]
  /** External services not in the catalog — researched by name. */
  unknown: string[]
  /** Platform design and build guides the plan needs (catalog `use: "guide"`) —
   *  read and refreshed like services, but used only where the interface is
   *  designed and built, never as service obligations. */
  guides?: CatalogService[]
}

export function detectServices(input: DetectInput): DetectedServices {
  const corpus = [...input.texts, ...(input.integrations ?? [])].filter(Boolean).join("\n")
  const known = SERVICE_CATALOG.filter(s => s.detect.test(corpus))
  const unknown: string[] = []
  for (const raw of input.integrations ?? []) {
    const name = raw.replace(/\s*\(.*\)\s*$/, "").trim()
    if (!name || name.length > 60 || NOT_A_SERVICE.test(name)) continue
    if (SERVICE_CATALOG.some(s => s.detect.test(name))) continue
    if (!unknown.some(u => u.toLowerCase() === name.toLowerCase())) unknown.push(name)
  }
  return { known, unknown: unknown.slice(0, 5) }
}

/** "My Payments Co" → "custom:my-payments-co" — the digest key for an uncatalogued service. */
export function customServiceKey(name: string): string {
  return `custom:${name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}`
}
