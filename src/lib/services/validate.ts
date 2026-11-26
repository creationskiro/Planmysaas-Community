/**
 * Source checks for obligations read from third-party docs. Pure.
 */

import type { ObligationKind, ServiceObligation } from "./types"

const KINDS: ObligationKind[] = ["required_feature", "security", "review", "data_policy", "ui_rule", "limit"]
export const MAX_OBLIGATIONS = 25


const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60)

/** Hosts that are never an official source for someone else's rules. */
export const NEVER_OFFICIAL = /(^|\.)(medium\.com|dev\.to|stackoverflow\.com|reddit\.com|github\.io|blogspot\.com|wordpress\.com|substack\.com|quora\.com|youtube\.com|linkedin\.com)$/i

export function hostAllowed(url: string, domains: string[]): boolean {
  let host: string
  try { host = new URL(url).hostname.toLowerCase() } catch { return false }
  if (NEVER_OFFICIAL.test(host)) return false
  return domains.some(d => {
    const dom = d.toLowerCase().replace(/^\*\./, "")
    return host === dom || host.endsWith(`.${dom}`) || `www.${host}` === dom || host === `www.${dom}`
  })
}

/**
 * Keep only obligations that are well-formed and sourced from an official
 * domain with a quote. Ids are rebuilt from the title so two runs agree.
 */
export function validateObligations(raw: unknown, serviceKey: string, officialDomains: string[]): ServiceObligation[] {
  const list = Array.isArray(raw) ? raw : []
  const out: ServiceObligation[] = []
  const seen = new Set<string>()
  for (const item of list) {
    const o = (item ?? {}) as Record<string, unknown>
    const title = typeof o.title === "string" ? o.title.trim() : ""
    const requirement = typeof o.requirement === "string" ? o.requirement.trim() : ""
    const sourceUrl = typeof o.sourceUrl === "string" ? o.sourceUrl.trim() : ""
    const quote = typeof o.quote === "string" ? o.quote.trim().slice(0, 300) : ""
    const kind = KINDS.includes(o.kind as ObligationKind) ? (o.kind as ObligationKind) : null
    if (!title || !requirement || !kind || !quote || !hostAllowed(sourceUrl, officialDomains)) continue
    const id = `${serviceKey}/${slug(title)}`
    if (seen.has(id)) continue
    seen.add(id)
    out.push({
      id, serviceKey, kind,
      severity:    o.severity === "should" ? "should" : "must",
      title, requirement,
      appliesWhen: typeof o.appliesWhen === "string" && o.appliesWhen.trim() ? o.appliesWhen.trim() : undefined,
      leadTime:    typeof o.leadTime === "string" && o.leadTime.trim() ? o.leadTime.trim() : undefined,
      sourceUrl, quote,
    })
    if (out.length >= MAX_OBLIGATIONS) break
  }
  return out
}

