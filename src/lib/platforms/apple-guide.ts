/**
 * Apple's official design and build guide, as read from developer.apple.com.
 *
 * apple.ts is the floor — the Liquid Glass rules that never change by much.
 * This is the rest: the Human Interface Guidelines pages for navigation,
 * controls, colour, type, layout, symbols, icons, accessibility and each
 * platform, plus Apple's build guidance for SwiftUI, UIKit and AppKit, read in
 * seven topic-sized parts (services/catalog.ts, `apple-guide-*`). They are
 * stored with the service digests and re-read every 30 days, so a change Apple
 * makes — iPhone Duo's vertical bars, a refined brand-colour rule — reaches
 * the next plan without anyone editing code.
 *
 * Only the stages that design or build the interface get it (the frontend
 * blueprint, the coding prompt pack, the export); scope, schedule and data
 * stages get the floor through the spine and nothing more.
 */

import { SERVICE_CATALOG } from "@/lib/services/catalog"
import { ensureDigests, loadDigests } from "@/lib/services/store"
import type { ServiceDigest, ServiceObligation } from "@/lib/services/types"

export const APPLE_GUIDES = SERVICE_CATALOG.filter(s => s.use === "guide" && s.key.startsWith("apple-guide-"))

export type AppleGuideFocus = "design" | "build"

/** Which parts each kind of work reads, most relevant first. */
const FOCUS: Record<AppleGuideFocus, string[]> = {
  design: ["apple-guide-principles", "apple-guide-navigation", "apple-guide-controls", "apple-guide-foundations", "apple-guide-icons-accessibility", "apple-guide-platforms"],
  build:  ["apple-guide-build", "apple-guide-navigation", "apple-guide-controls", "apple-guide-platforms", "apple-guide-foundations", "apple-guide-icons-accessibility"],
}

/**
 * The stored guide. With `waitMs`, parts never read (or older than 30 days)
 * are read now for up to that long; what is not done by then finishes in the
 * background for the next plan, and this returns what is ready.
 */
export async function loadAppleGuide(opts: { waitMs?: number } = {}): Promise<ServiceDigest[]> {
  if (opts.waitMs) return ensureDigests(APPLE_GUIDES, { budgetMs: opts.waitMs })
  const stored = await loadDigests(APPLE_GUIDES.map(g => g.key))
  // Never read yet: start now so the next plan has it.
  if (stored.length < APPLE_GUIDES.length) {
    void ensureDigests(APPLE_GUIDES, { budgetMs: 1 }).catch(() => {})
  }
  return stored
}

const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1).trimEnd() + "…" : s)
const short = (url: string) => url.replace("https://developer.apple.com", "")

function ordered(rules: ServiceObligation[]): ServiceObligation[] {
  return [...rules].sort((a, b) => (a.severity === b.severity ? 0 : a.severity === "must" ? -1 : 1))
}

/** The guide as a prompt block: every part this focus reads, "must" rules first, each with its source. */
export function renderAppleGuide(digests: ServiceDigest[], focus: AppleGuideFocus, perPart = 14): string {
  const byKey = new Map(digests.map(d => [d.serviceKey, d]))
  const parts = FOCUS[focus].map(k => byKey.get(k)).filter((d): d is ServiceDigest => !!d && d.obligations.length > 0)
  if (!parts.length) return ""
  const read = parts.map(p => p.refreshedAt).sort((a, b) => a.getTime() - b.getTime())[0]
  const lines = [
    `APPLE DESIGN GUIDE — ${focus === "build" ? "how to build it" : "how to design it"}, from Apple's official Human Interface Guidelines and developer documentation (read ${read.toISOString().slice(0, 10)}). Follow these on every Apple screen; where a rule names a component or API, use exactly that.`,
  ]
  for (const part of parts) {
    lines.push(`  ■ ${part.serviceName.replace(/^Apple (design|build) guide — /, "")}`)
    for (const o of ordered(part.obligations).slice(0, perPart)) {
      const when = o.appliesWhen ? ` (${clip(o.appliesWhen, 80)})` : ""
      lines.push(`      - [${o.severity}] ${o.title}${when}: ${clip(o.requirement, 240)} (${short(o.sourceUrl)})`)
    }
  }
  return lines.join("\n")
}

/** Markdown for the export: the whole guide, with Apple's quote for every rule. */
export function appleGuideMarkdown(digests: ServiceDigest[]): string[] {
  const byKey = new Map(digests.map(d => [d.serviceKey, d]))
  const out: string[] = []
  for (const key of FOCUS.design.concat("apple-guide-build")) {
    const part = byKey.get(key)
    if (!part?.obligations.length) continue
    out.push(`### ${part.serviceName}`, "")
    for (const o of ordered(part.obligations)) {
      out.push(`- **${o.title}** \`${o.severity}\`${o.appliesWhen ? ` _(${o.appliesWhen})_` : ""}`)
      out.push(`  ${o.requirement}`)
      out.push(`  > ${o.quote} — [Apple](${o.sourceUrl})`)
    }
    out.push("")
  }
  return out
}
