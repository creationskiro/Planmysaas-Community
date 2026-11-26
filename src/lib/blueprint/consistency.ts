/**
 * Cross-stage consistency checks — run on a generated artifact BEFORE it is
 * saved, against the spine (spine.ts).
 *
 * The LLM critic already reviews quality, but it reviews after the version is
 * live, it does not block, and "is this good?" is the wrong question for these
 * failures. Whether a phase milestone names a component that exists, whether
 * every MVP module got a feature spec, whether a data model's role enum uses
 * the plan's roles — those have exact answers. So they are checked exactly,
 * here, deterministically:
 *
 *   errors ..... contradict the spine; fed back to the model as must-fix
 *                issues, and what the model still gets wrong is repaired
 *                deterministically where a repair is unambiguous
 *   warnings ... recorded, never block
 *
 * Pure: no database, no model calls. gate.ts wires it to generation.
 */

import { allModuleNames, allRoleNames, isMvpScope, type BlueprintSpine } from "./spine"
import { BASELINE_MODULES } from "./baseline"

const BASELINE_NAMES = new Set(BASELINE_MODULES.map(b => b.name))
/** Baseline modules that belong to the staff realm. */
const STAFF_REALM = new Set(["Staff Console", "Customer 360"])
const hasBaseline = (spine: BlueprintSpine) => spine.mvpModules.some(m => m.name === "Staff Console")

export interface ConsistencyIssue {
  severity: "error" | "warning"
  /** Stable machine code, e.g. "feature.module_unknown". */
  code:     string
  /** Which item, e.g. `spec "Capture Signals"` or `phase 2 milestone`. */
  location: string
  problem:  string
  fix:      string
}

// ── Name resolution ──────────────────────────────────────────────────────────

const NOISE = new Set(["the", "a", "an", "and", "or", "of", "for", "to", "module", "system"])

function stem(token: string): string {
  return token.length > 3 && token.endsWith("s") && !token.endsWith("ss") ? token.slice(0, -1) : token
}

/** Lower-case, product prefix dropped, punctuation and noise words removed. */
export function nameTokens(name: string, productName?: string): string[] {
  let s = name.toLowerCase().replace(/&/g, " and ")
  if (productName) {
    const p = productName.toLowerCase().trim()
    if (p && s.startsWith(p + " ")) s = s.slice(p.length + 1)
  }
  return s
    .replace(/[_./()[\]{}:,'"`’-]+/g, " ")
    .split(/\s+/)
    .map(t => stem(t.trim()))
    .filter(t => t && !NOISE.has(t))
}

export function normalizeName(name: string, productName?: string): string {
  return nameTokens(name, productName).join(" ")
}

/**
 * Resolve a name the model wrote to one of the canonical names, or null.
 * Exact → normalised-equal → best token overlap (Jaccard ≥ 0.6, or every
 * token of the shorter name contained in the longer). A tie between two
 * canonical names is ambiguous and resolves to nothing — guessing there is
 * how one module silently becomes another.
 */
export function resolveName(candidate: string | null | undefined, allowed: string[], productName?: string): string | null {
  if (!candidate || !allowed.length) return null
  const c = candidate.trim()
  if (!c) return null
  const exact = allowed.find(a => a === c)
  if (exact) return exact
  const cn = normalizeName(c, productName)
  if (!cn) return null
  const norm = allowed.find(a => normalizeName(a, productName) === cn)
  if (norm) return norm

  const ct = new Set(nameTokens(c, productName))
  let best: string | null = null
  let bestScore = 0
  let tie = false
  for (const a of allowed) {
    const at = new Set(nameTokens(a, productName))
    if (!at.size) continue
    const inter = [...ct].filter(t => at.has(t)).length
    if (!inter) continue
    const union = new Set([...ct, ...at]).size
    let score = inter / union
    const [small, large] = ct.size <= at.size ? [ct, at] : [at, ct]
    if ([...small].every(t => large.has(t))) score = Math.max(score, 0.8)
    if (score > bestScore) { best = a; bestScore = score; tie = false }
    // The same name listed twice (a module and the component named after it)
    // is not ambiguity.
    else if (score === bestScore && best && normalizeName(a, productName) !== normalizeName(best, productName)) tie = true
  }
  return bestScore >= 0.6 && !tie ? best : null
}

const quote = (s: string) => `"${s}"`
const listOf = (names: string[], max = 14) =>
  names.slice(0, max).map(quote).join(", ") + (names.length > max ? ` (+${names.length - max} more)` : "")

// ── Architecture ─────────────────────────────────────────────────────────────

export interface ArchNodeLike {
  label:          string
  type?:          string | null
  servesModules?: string[] | null
}

export function checkArchitecture(nodes: ArchNodeLike[], spine: BlueprintSpine): ConsistencyIssue[] {
  if (!spine.mvpModules.length) return []
  const issues: ConsistencyIssue[] = []
  const modules  = allModuleNames(spine)
  const covered  = new Set<string>()

  if (!nodes.some(n => (n.servesModules ?? []).length > 0)) {
    return [{
      severity: "error", code: "architecture.no_module_mapping", location: "nodes",
      problem:  "No component declares which modules it serves, so nothing ties the architecture to the product.",
      fix:      `Give every product-facing component a "servesModules" array naming the modules it implements, using exact names from: ${listOf(modules)}. Infrastructure components (database, queue, auth, monitoring) may use [].`,
    }]
  }

  for (const n of nodes) {
    const resolved = (n.servesModules ?? []).map(m => {
      const r = resolveName(m, modules, spine.product)
      if (!r) {
        issues.push({
          severity: "warning", code: "architecture.module_unknown", location: `component ${quote(n.label)}`,
          problem:  `servesModules names ${quote(m)}, which is not a module in the product definition.`,
          fix:      `Use exact module names: ${listOf(modules)}.`,
        })
      }
      return r
    }).filter((r): r is string => !!r)
    resolved.forEach(r => covered.add(r))
  }

  // The blueprint is of the complete product: every module — MVP and later
  // releases — must be built by something in the architecture.
  const laterNames = new Set(spine.laterModules.map(m => m.name))
  for (const name of modules) {
    if (!covered.has(name)) {
      issues.push({
        severity: "error", code: "architecture.module_uncovered", location: `module ${quote(name)}`,
        problem:  `${laterNames.has(name) ? "Later-release" : "MVP"} module ${quote(name)} is not served by any component, so the architecture cannot build it.`,
        fix:      `Add it to the servesModules of the component(s) that implement it, or add the component that does${laterNames.has(name) ? " (say in its description that it ships in a later release)" : ""}.`,
      })
    }
  }

  // The staff realm must authenticate through its own component — a shared
  // login with a role flag is exactly what the baseline exists to prevent.
  if (hasBaseline(spine)) {
    const productModules = new Set(spine.mvpModules.map(m => m.name).filter(n => !BASELINE_NAMES.has(n)))
    const servesOf = (n: ArchNodeLike) => (n.servesModules ?? []).map(m => resolveName(m, modules, spine.product)).filter((r): r is string => !!r)
    const staffAuth = nodes.filter(n =>
      (n.type ?? "").toLowerCase() === "auth" &&
      servesOf(n).includes("Staff Console") &&
      !servesOf(n).some(m => productModules.has(m)))
    if (!staffAuth.length) {
      issues.push({
        severity: "error", code: "architecture.staff_realm_not_separate", location: "auth components",
        problem:  "No auth component serves the Staff Console on its own — the internal team would sign in through the customer login.",
        fix:      `Add a dedicated staff auth component (type "auth", servesModules ["Staff Console", "Customer 360"]) with separate staff accounts, its own login URL, its own session cookie and secret, and mandatory MFA. The customer auth component must not list "Staff Console".`,
      })
    }
  }
  return issues
}

/** Canonicalise servesModules names; drop names that match no module. */
export function repairArchitecture<T extends ArchNodeLike>(nodes: T[], spine: BlueprintSpine): { nodes: T[]; changes: string[] } {
  const modules = allModuleNames(spine)
  const changes: string[] = []
  const out = nodes.map(n => {
    if (!n.servesModules?.length || !modules.length) return n
    const next: string[] = []
    for (const m of n.servesModules) {
      const r = resolveName(m, modules, spine.product)
      if (!r) { changes.push(`dropped unknown module ${quote(m)} from ${quote(n.label)}`); continue }
      if (r !== m) changes.push(`renamed module ${quote(m)} → ${quote(r)} on ${quote(n.label)}`)
      if (!next.includes(r)) next.push(r)
    }
    return { ...n, servesModules: next }
  })
  return { nodes: out, changes }
}

// ── Product definition ───────────────────────────────────────────────────────

export interface ProductDefinitionLike {
  coreModules?:     Array<{ name?: string }> | null
  advancedModules?: Array<{ name?: string }> | null
  nonGoals?:        string[] | null
  /** For every feature the founder listed: the module that implements it. */
  featureCoverage?: Array<{ requested?: string; module?: string }> | null
  pricingTiers?: Array<{ name?: string; price?: string }> | null
  userRoles?:    Array<{ name?: string; permissions?: string[] }> | null
  adminRoles?:   Array<{ name?: string; permissions?: string[] }> | null
}

/**
 * The scope authority's own hard requirements. A tier priced "TBD" cannot be
 * modelled, billed or shown on a pricing page — the instruction alone did not
 * stop it (live run 2026-10-02: "Launch = TBD | Growth = TBD | Scale = TBD").
 */
export function checkProductDefinition(pd: ProductDefinitionLike, requestedFeatures: string[] = []): ConsistencyIssue[] {
  const issues: ConsistencyIssue[] = []

  // The complete product: every feature the founder listed is implemented by a
  // module of the plan (MVP or later release). Only a founder anti-goal — now
  // a non-goal — may take one out. A model left to itself silently merged or
  // dropped requested features ("Creator CRM" vanished on a live run).
  if (requestedFeatures.length) {
    const moduleNames = [...(pd.coreModules ?? []), ...(pd.advancedModules ?? [])].map(m => m.name ?? "").filter(Boolean)
    const coverage = pd.featureCoverage ?? []
    for (const feature of requestedFeatures) {
      const row = coverage.find(c => c.requested && (c.requested === feature || normalizeName(c.requested) === normalizeName(feature)))
      const mapped = row?.module ? resolveName(row.module, moduleNames) : null
      if (mapped) continue
      const excluded = (pd.nonGoals ?? []).some(n => normalizeName(n).includes(normalizeName(feature)))
      if (excluded) continue
      issues.push({
        severity: "error", code: "pd.feature_dropped", location: `requested feature ${quote(feature)}`,
        problem:  row ? `Mapped to ${quote(row.module ?? "")}, which is not a module of the plan.` : "This requested feature is not implemented by any module of the plan.",
        fix:      `Add it to "featureCoverage" with the exact module (core or advanced) that implements it — add a module if none does. The plan is of the complete product; nothing the founder asked for is dropped.`,
      })
    }
  }

  const tiers = pd.pricingTiers ?? []
  if (!tiers.length) {
    issues.push({
      severity: "error", code: "pd.no_pricing_tiers", location: "pricingTiers",
      problem:  "No plans are defined, so the data model, pricing page and billing have nothing to build.",
      fix:      "Define 2-4 pricing tiers, each with a concrete price.",
    })
  }
  for (const t of tiers) {
    if (!/\d/.test(t.price ?? "")) {
      issues.push({
        severity: "error", code: "pd.price_not_concrete", location: `tier ${quote(t.name ?? "")}`,
        problem:  `Price ${quote(t.price ?? "")} is not an amount.`,
        fix:      'Give an amount with currency and period (e.g. "$29/mo" or "$0"). If it is not validated, keep the number and say "(price hypothesis — validate with the first customers)" in forWho.',
      })
    }
  }
  for (const r of [...(pd.userRoles ?? []), ...(pd.adminRoles ?? [])]) {
    if (!(r.permissions ?? []).length) {
      issues.push({
        severity: "error", code: "pd.role_without_permissions", location: `role ${quote(r.name ?? "")}`,
        problem:  "This role has no permissions, so nothing downstream can enforce what it may do.",
        fix:      'List its grants as "resource:action" (least privilege).',
      })
    }
  }
  return issues
}

// ── Feature specs ────────────────────────────────────────────────────────────

export interface SpecLike {
  title:     string
  module?:   string | null
  actor?:    string | null
  priority?: string | null
  scope?:    string | null
}

export const PRIORITIES = ["critical", "high", "medium", "low"] as const

export function normalizePriority(p: string | null | undefined): (typeof PRIORITIES)[number] | null {
  const v = (p ?? "").toString().trim().toLowerCase()
  if ((PRIORITIES as readonly string[]).includes(v)) return v as (typeof PRIORITIES)[number]
  if (v === "p0" || v === "must" || v === "must-have") return "critical"
  if (v === "p1" || v === "should") return "high"
  if (v === "p2" || v === "could" || v === "nice-to-have") return "medium"
  if (v === "p3" || v === "wont" || v === "won't") return "low"
  return null
}

/** Actors that are not product roles and are always acceptable. */
const EXTERNAL_ACTOR = /^(system|scheduler|cron|webhook|visitor|public visitor|anonymous( visitor)?|guest|prospect|lead|buyer|customer|audience member|end customer|recipient|integration|payment provider)$/i
/** Actor names that look like an internal role hierarchy — the invented kind. */
const ROLE_LIKE = /\b(admin|administrator|owner|operator|analyst|manager|moderator|editor|viewer|member|super ?admin|staff)\b/i

export function checkFeatureSpecs(specs: SpecLike[], spine: BlueprintSpine): ConsistencyIssue[] {
  const issues: ConsistencyIssue[] = []
  const modules  = allModuleNames(spine)
  const later    = new Set(spine.laterModules.map(m => m.name))
  const roles    = allRoleNames(spine)

  if (spine.mvpModules.length) {
    const specced = new Set<string>()
    for (const s of specs) {
      const r = resolveName(s.module, modules, spine.product)
      if (!r) {
        issues.push({
          severity: "error", code: "feature.module_unknown", location: `spec ${quote(s.title)}`,
          problem:  `Module ${quote(s.module ?? "")} is not a module of this product.`,
          fix:      `Set "module" to one of: ${listOf(modules)}. If the feature fits none of them it is out of scope — remove it.`,
        })
        continue
      }
      if (later.has(r) && isMvpScope(s.scope)) {
        issues.push({
          severity: "error", code: "feature.later_in_mvp", location: `spec ${quote(s.title)}`,
          problem:  `Belongs to later-release module ${quote(r)} but is scoped as MVP work.`,
          fix:      `Set scope "later" — it stays a full spec, built after the MVP.`,
        })
      }
      specced.add(r)
    }
    // The complete product: every module, MVP and later release, is specced.
    for (const name of modules) {
      if (!specced.has(name)) {
        issues.push({
          severity: "error", code: "feature.module_unspecified", location: `module ${quote(name)}`,
          problem:  `${later.has(name) ? "Later-release" : "MVP"} module ${quote(name)} has no feature spec, so nobody can build it from this plan.`,
          fix:      `Add 2-4 full specs for ${quote(name)} (scope "${later.has(name) ? "later" : "mvp"}").`,
        })
      }
    }
  }

  if (roles.length) {
    for (const s of specs) {
      const actor = (s.actor ?? "").trim()
      if (!actor || EXTERNAL_ACTOR.test(actor)) continue
      if (resolveName(actor, roles, spine.product)) continue
      if (ROLE_LIKE.test(actor)) {
        issues.push({
          severity: "error", code: "feature.actor_unknown", location: `spec ${quote(s.title)}`,
          problem:  `Actor ${quote(actor)} is not one of this product's roles — it invents a role hierarchy the plan does not have.`,
          fix:      `Use one of: ${listOf(roles)} (or "System" / "Visitor" for non-user actors).`,
        })
      } else {
        issues.push({
          severity: "warning", code: "feature.actor_unmapped", location: `spec ${quote(s.title)}`,
          problem:  `Actor ${quote(actor)} does not match a defined role.`,
          fix:      `Prefer one of: ${listOf(roles)}.`,
        })
      }
    }
  }

  // Two realms: staff-console work is done by staff roles; customer roles
  // never act there, and staff do not act inside the customer product.
  if (hasBaseline(spine) && roles.length) {
    for (const s of specs) {
      const mod = resolveName(s.module, modules, spine.product)
      if (!mod) continue
      const asCustomer = resolveName(s.actor, spine.userRoles, spine.product)
      const asStaff    = resolveName(s.actor, spine.adminRoles, spine.product)
      if (STAFF_REALM.has(mod) && asCustomer && !asStaff) {
        issues.push({
          severity: "error", code: "feature.realm_actor", location: `spec ${quote(s.title)}`,
          problem:  `Customer role ${quote(asCustomer)} acts in ${quote(mod)}, which is the staff realm.`,
          fix:      `Use a staff role: ${listOf(spine.adminRoles)}.`,
        })
      } else if (!BASELINE_NAMES.has(mod) && asStaff && !asCustomer) {
        issues.push({
          severity: "warning", code: "feature.realm_actor", location: `spec ${quote(s.title)}`,
          problem:  `Staff role ${quote(asStaff)} acts inside the customer product module ${quote(mod)}.`,
          fix:      "Staff act on customers through the Staff Console / Customer 360, not inside customer workflows.",
        })
      }
    }
  }

  const seen = new Map<string, string>()
  for (const s of specs) {
    const key = normalizeName(s.title, spine.product)
    if (!key) continue
    if (seen.has(key)) {
      issues.push({
        severity: "warning", code: "feature.duplicate", location: `spec ${quote(s.title)}`,
        problem:  `Duplicates ${quote(seen.get(key)!)}.`,
        fix:      "Merge the two specs.",
      })
    } else seen.set(key, s.title)
    if (!normalizePriority(s.priority)) {
      issues.push({
        severity: "warning", code: "feature.priority_missing", location: `spec ${quote(s.title)}`,
        problem:  `Priority ${quote(s.priority ?? "")} is not critical/high/medium/low.`,
        fix:      "Set a priority.",
      })
    }
  }
  return issues
}

/**
 * Deterministic repairs that cannot change meaning: canonical module and actor
 * names, scope implied by the module, a priority where there is none, exact
 * duplicates dropped. A spec whose module matches nothing is left alone — it
 * stays an error for the model (or the founder) to resolve.
 */
export function repairFeatureSpecs<T extends SpecLike>(specs: T[], spine: BlueprintSpine): { specs: Array<T & { scope: string; priority: string }>; changes: string[] } {
  const modules  = allModuleNames(spine)
  const later    = new Set(spine.laterModules.map(m => m.name))
  const roles    = allRoleNames(spine)
  const changes: string[] = []
  const seen = new Set<string>()
  const out: Array<T & { scope: string; priority: string }> = []

  for (const original of specs) {
    const s = { ...original }
    const key = normalizeName(s.title, spine.product)
    if (key && seen.has(key)) { changes.push(`dropped duplicate spec ${quote(s.title)}`); continue }
    if (key) seen.add(key)

    const mod = resolveName(s.module, modules, spine.product)
    if (mod && mod !== s.module) { changes.push(`module ${quote(s.module ?? "")} → ${quote(mod)} on ${quote(s.title)}`); s.module = mod }

    const actor = resolveName(s.actor, roles, spine.product)
    if (actor && actor !== s.actor) { changes.push(`actor ${quote(s.actor ?? "")} → ${quote(actor)} on ${quote(s.title)}`); s.actor = actor }
    // Platform plumbing (recording events, enforcing access) is done by the
    // system; a model naming "the originating caller/context" means System.
    if (!actor && mod && (mod === "Activity & Audit Trail" || mod === "Access & Permissions")
        && s.actor && !EXTERNAL_ACTOR.test(s.actor) && !ROLE_LIKE.test(s.actor)) {
      changes.push(`actor ${quote(s.actor)} → "System" on ${quote(s.title)}`)
      s.actor = "System"
    }

    // Scope follows the module: a later-release module's specs ship later,
    // an MVP module's ship first. "deferred" is the legacy name for "later".
    const wanted = mod && later.has(mod) ? "later" : (mod ? "mvp" : (isMvpScope(s.scope) ? "mvp" : "later"))
    if (s.scope !== wanted) {
      if (s.scope) changes.push(`scope ${quote(s.scope)} → ${quote(wanted)} on ${quote(s.title)}`)
      s.scope = wanted
    }

    // Priority is relative within the spec's own release.
    const pri: string = normalizePriority(s.priority) ?? "high"
    if (pri !== s.priority) {
      changes.push(`priority ${quote(s.priority ?? "")} → ${quote(pri)} on ${quote(s.title)}`)
      s.priority = pri
    }
    out.push(s as T & { scope: string; priority: string })
  }
  return { specs: out, changes }
}

// ── Phase plan ───────────────────────────────────────────────────────────────

export interface PhaseLike {
  phaseNumber:       number
  name:              string
  estimatedWeeks?:   unknown
  description?:      string | null
  milestones?:       string[] | null
  featuresIncluded?: string[] | null
  modulesUnlocked?:  string[] | null
}

/** Nouns that make a "<Product> X Y" phrase a component name rather than prose. */
const COMPONENT_NOUN = /\b(service|engine|console|cache|queue|store|ledger|gateway|layer|shell|platform|hub|builder|processor|surface|edge|boundary|api|db|database|worker|flow|pipeline|portal|dashboard|registry|router|scheduler|bus|storage)\b/i

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
}

/**
 * "<Product> Capitalised Words…" phrases in free text. A phrase never crosses
 * a line break or a sentence end: "…writes to Stode Launch Ledger.\nReconcile
 * External…" is the component "Stode Launch Ledger", not one long name.
 * Dots inside a word survive ("Next.js").
 */
export function productPrefixedNames(text: string, productName: string): string[] {
  if (!productName.trim()) return []
  const word = `[A-Z0-9][\\w&'+-]*(?:\\.[A-Za-z0-9]+)*`
  const re = new RegExp(`\\b${escapeRe(productName.trim())}[ \\t]+(${word}(?:[ \\t]+${word}){0,6})`, "g")
  const out: string[] = []
  for (const m of text.matchAll(re)) {
    const tail = m[1].trim()
    if (tail) out.push(`${productName.trim()} ${tail}`)
  }
  return out
}

/** "MVP — …" / "Release 2 — …" → the release a phase belongs to, by its name. */
export function releaseKeyOf(name: string): string {
  const m = name.match(/^\s*(MVP|Release\s*\d+)/i)
  return m ? m[1].toLowerCase().replace(/\s+/g, " ") : "mvp"
}

/** True for the highest-numbered phase of its release. */
export function isReleaseClosingPhase(p: PhaseLike, phases: PhaseLike[]): boolean {
  const key = releaseKeyOf(p.name)
  const same = phases.filter(x => releaseKeyOf(x.name) === key)
  return same.length > 1 && Math.max(...same.map(x => x.phaseNumber)) === p.phaseNumber
}

export function checkPhasePlan(phases: PhaseLike[], spine: BlueprintSpine): ConsistencyIssue[] {
  const issues: ConsistencyIssue[] = []
  const labels   = spine.components.map(c => c.label)
  const titles   = spine.features.map(f => f.title)
  const known    = [...labels, ...allModuleNames(spine), ...titles, ...spine.plans.map(p => p.name)]
  const scopeOf  = new Map(spine.features.map(f => [f.title, isMvpScope(f.scope) ? "mvp" : "later"]))
  const phaseOf  = new Map<string, number[]>()

  for (const p of phases) {
    const where = `phase ${p.phaseNumber} ${quote(p.name)}`

    // A build phase that ships no feature is filler — on a live run a later
    // release's plan re-planned MVP work in phases that shipped nothing. The
    // last phase of a release may be a launch gate (hardening, QA, rollout).
    if (titles.length && p.phaseNumber !== 0 && !(p.featuresIncluded ?? []).length) {
      const gate = isReleaseClosingPhase(p, phases)
      issues.push({
        severity: gate ? "warning" : "error", code: "phase.no_features", location: where,
        problem:  gate ? "Launch-gate phase: closes its release without shipping a feature." : "This phase ships none of the plan's features.",
        fix:      gate ? "Fine for a launch gate — make sure its deliverables are the release's hardening and rollout." : "Give it the features it ships (exact titles), or remove the phase.",
      })
    }

    // Every phase — later releases too — needs a number: the timeline, the
    // roadmap chart and the founder's planning all add these up. A live run
    // wrote "NOT DECIDED" for every post-MVP phase.
    if (!(typeof p.estimatedWeeks === "number" && p.estimatedWeeks > 0)) {
      issues.push({
        severity: "error", code: "phase.weeks_missing", location: where,
        problem:  `estimatedWeeks is ${quote(String(p.estimatedWeeks ?? ""))}, not a number of weeks.`,
        fix:      "Give a positive number of weeks — your best estimate for this phase, later releases included.",
      })
    }

    for (const f of p.featuresIncluded ?? []) {
      const r = resolveName(f, titles, spine.product)
      if (!r) {
        if (titles.length) issues.push({
          severity: "warning", code: "phase.feature_unknown", location: where,
          problem:  `featuresIncluded names ${quote(f)}, which is not a feature spec.`,
          fix:      "Use exact feature titles.",
        })
        continue
      }
      if (phaseOf.has(r)) {
        issues.push({
          severity: "warning", code: "phase.feature_in_multiple_phases", location: where,
          problem:  `${quote(r)} is already delivered by phase ${phaseOf.get(r)![0]}.`,
          fix:      "List each feature in exactly one phase — the one that ships it.",
        })
      }
      phaseOf.set(r, [...(phaseOf.get(r) ?? []), p.phaseNumber])
    }

    for (const m of p.modulesUnlocked ?? []) {
      if (labels.length && !resolveName(m, labels, spine.product)) {
        issues.push({
          severity: "warning", code: "phase.component_unknown", location: where,
          problem:  `modulesUnlocked names ${quote(m)}, which is not an architecture component.`,
          fix:      "Use exact component labels.",
        })
      }
    }

    if (labels.length) {
      const text = [p.name, p.description ?? "", ...(p.milestones ?? [])].join("\n")
      for (const phrase of new Set(productPrefixedNames(text, spine.product))) {
        if (!COMPONENT_NOUN.test(phrase)) continue
        if (resolveName(phrase, known, spine.product)) continue
        issues.push({
          severity: "error", code: "phase.phantom_component", location: where,
          problem:  `Names ${quote(phrase)}, which is not a component in the architecture — a reader cannot tell what to build.`,
          fix:      `Refer only to real components: ${listOf(labels)}.`,
        })
      }
    }
  }

  if (titles.length) {
    // The complete product: every feature, MVP and later release, is
    // delivered by some phase.
    for (const f of spine.features) {
      if (!phaseOf.has(f.title)) {
        const mvp = isMvpScope(f.scope)
        issues.push({
          severity: "error", code: mvp ? "phase.mvp_feature_unscheduled" : "phase.later_feature_unscheduled", location: `feature ${quote(f.title)}`,
          problem:  `This ${mvp ? "MVP" : "later-release"} feature is not delivered by any phase.`,
          fix:      `Add its exact title to the featuresIncluded of the ${mvp ? "MVP phase" : "post-MVP release phase"} that ships it.`,
        })
      }
    }
    // Access control and activity recording are what every other feature is
    // built on: shipped after the product features, the earlier phases run
    // unguarded and unrecorded. They ship no later than the first product feature.
    if (hasBaseline(spine)) {
      const moduleOf = new Map(spine.features.map(f => [f.title, f.module ?? ""]))
      const FOUNDATION = new Set(["Access & Permissions", "Activity & Audit Trail"])
      const productPhases = [...phaseOf]
        .filter(([t]) => scopeOf.get(t) === "mvp" && !BASELINE_NAMES.has(moduleOf.get(t) ?? ""))
        .flatMap(([, ps]) => ps)
      const firstProduct = productPhases.length ? Math.min(...productPhases) : null
      if (firstProduct !== null) {
        for (const [title, ps] of phaseOf) {
          if (!FOUNDATION.has(moduleOf.get(title) ?? "")) continue
          if (Math.min(...ps) > firstProduct) {
            issues.push({
              severity: "error", code: "phase.foundation_late", location: `feature ${quote(title)}`,
              problem:  `${quote(moduleOf.get(title)!)} ships in phase ${Math.min(...ps)}, after product features start shipping in phase ${firstProduct} — those phases would run without access checks or activity records.`,
              fix:      `Move it to phase ${firstProduct} or earlier; every later feature is built on it.`,
            })
          }
        }
      }
    }

    const mvpPhases      = [...phaseOf].filter(([t]) => scopeOf.get(t) === "mvp").flatMap(([, ps]) => ps)
    const laterPhases    = [...phaseOf].filter(([t]) => scopeOf.get(t) === "later")
    const lastMvp = mvpPhases.length ? Math.max(...mvpPhases) : null
    if (lastMvp !== null) {
      for (const [title, ps] of laterPhases) {
        // An MVP phase holds MVP work only — a later-release feature in it
        // (even the last one) delays the first release.
        if (Math.min(...ps) <= lastMvp) {
          issues.push({
            severity: "error", code: "phase.later_before_mvp", location: `feature ${quote(title)}`,
            problem:  `Later-release feature is scheduled in phase ${Math.min(...ps)}, inside the MVP (which completes in phase ${lastMvp}).`,
            fix:      "Move it to a release phase after the MVP launch.",
          })
        }
      }
    }
  }
  return issues
}

/** Canonicalise feature / component references; drop ones that match nothing. */
export function repairPhasePlan<T extends PhaseLike>(phases: T[], spine: BlueprintSpine): { phases: T[]; changes: string[] } {
  const labels = spine.components.map(c => c.label)
  const titles = spine.features.map(f => f.title)
  const changes: string[] = []
  const shipped = new Set<string>()
  const canon = (list: string[] | null | undefined, allowed: string[], kind: string, phase: number, once: boolean): string[] => {
    if (!list?.length) return []
    if (!allowed.length) return list
    const out: string[] = []
    for (const item of list) {
      const r = resolveName(item, allowed, spine.product)
      if (!r) { changes.push(`phase ${phase}: dropped unknown ${kind} ${quote(item)}`); continue }
      if (r !== item) changes.push(`phase ${phase}: ${kind} ${quote(item)} → ${quote(r)}`)
      // A feature ships once — in the first phase that lists it.
      if (once && shipped.has(r)) { changes.push(`phase ${phase}: dropped ${quote(r)} (already shipped earlier)`); continue }
      if (once) shipped.add(r)
      if (!out.includes(r)) out.push(r)
    }
    return out
  }
  const ordered = [...phases].sort((a, b) => a.phaseNumber - b.phaseNumber)
  const repaired = new Map(ordered.map(p => [p, {
    ...p,
    featuresIncluded: canon(p.featuresIncluded, titles, "feature", p.phaseNumber, true),
    modulesUnlocked:  canon(p.modulesUnlocked, labels, "component", p.phaseNumber, false),
  }]))
  return { phases: phases.map(p => repaired.get(p)!), changes }
}

// ── Technical design ─────────────────────────────────────────────────────────

export interface DataModelLike {
  name:   string
  fields: string[]
}

const ROLE_FIELD = /^(role|roles|member_?role|user_?role|workspace_?role|membership_?role|access_?role)$/i
const PLAN_FIELD = /^(plan|plans|tier|plan_?tier|plan_?name|plan_?key|plan_?code|subscription_?plan|subscription_?tier)$/i
const PLAN_STATE = /^(none|trial|trialing)$/i

/** "role: String — owner|admin|member" → { field: "role", values: [...] } */
export function parseEnumField(field: string): { field: string; values: string[] } | null {
  const name = field.split(/[:\s]/)[0]?.trim()
  if (!name) return null
  const m = field.match(/([A-Za-z0-9_ -]+(?:\s*\|\s*[A-Za-z0-9_ -]+)+)/)
  if (!m) return { field: name, values: [] }
  const values = m[1].split("|").map(v => v.trim()).filter(Boolean)
  // The first chunk can swallow the type + separator ("String — owner").
  values[0] = values[0].split(/\s+[—-]\s+|\s+/).pop() ?? values[0]
  return { field: name, values }
}

/** Models that hold the staff realm (accounts, sessions, roles of the internal team). */
const STAFF_MODEL = /staff|^admin|internal_?(user|account)|employee/i
const ACTIVITY_MODEL = /activity|audit|event/i
const STAFF_FLAG_FIELD = /^(is_?admin|is_?staff|is_?super_?user|is_?superadmin|staff_?role|admin_?role|is_?internal)$/i

export function checkTechDesign(models: DataModelLike[], spine: BlueprintSpine): ConsistencyIssue[] {
  const issues: ConsistencyIssue[] = []
  const plans = spine.plans.map(p => p.name)
  const slugs = (names: string[]) => names.map(r => r.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "")).join("|")
  const baseline = hasBaseline(spine)

  for (const model of models) {
    const staffModel = STAFF_MODEL.test(model.name)
    // Realm-aware: a staff model's role field takes staff roles, every other
    // model's takes customer roles. Without the baseline (no realms) any role.
    const allowed = !baseline ? allRoleNames(spine) : staffModel ? spine.adminRoles : (spine.userRoles.length ? spine.userRoles : allRoleNames(spine))
    const otherRealm = !baseline ? [] : staffModel ? spine.userRoles : spine.adminRoles
    for (const raw of model.fields ?? []) {
      if (typeof raw !== "string") continue
      const parsed = parseEnumField(raw)
      if (!parsed) continue
      if (baseline && !staffModel && STAFF_FLAG_FIELD.test(parsed.field)) {
        issues.push({
          severity: "error", code: "tech.staff_flag_on_customer", location: `model ${quote(model.name)} field ${quote(parsed.field)}`,
          problem:  "A staff/admin flag on a customer model lets a customer account become staff — the two realms must be separate.",
          fix:      "Remove the flag; staff are accounts in their own model (e.g. StaffUser) with their own login and session.",
        })
      }
      if (!parsed.values.length) continue
      if (ROLE_FIELD.test(parsed.field) && allowed.length) {
        const bad = parsed.values.filter(v => !resolveName(v.replace(/_/g, " "), allowed, spine.product))
        const crossed = bad.filter(v => resolveName(v.replace(/_/g, " "), otherRealm, spine.product))
        if (crossed.length) issues.push({
          severity: "error", code: "tech.role_realm", location: `model ${quote(model.name)} field ${quote(parsed.field)}`,
          problem:  `${staffModel ? "Customer" : "Staff"} role values ${listOf(crossed)} on a ${staffModel ? "staff" : "customer"} model mix the two realms.`,
          fix:      `Use only ${staffModel ? "staff" : "customer"} roles here: ${slugs(allowed)}.`,
        })
        const invented = bad.filter(v => !crossed.includes(v))
        if (invented.length) issues.push({
          severity: "error", code: "tech.role_enum", location: `model ${quote(model.name)} field ${quote(parsed.field)}`,
          problem:  `Role values ${listOf(invented)} are not roles in this plan.`,
          fix:      `Use slugs of the defined roles only: ${slugs(allowed)}.`,
        })
      }
      if (PLAN_FIELD.test(parsed.field) && plans.length) {
        const bad = parsed.values.filter(v => !PLAN_STATE.test(v) && !resolveName(v.replace(/_/g, " "), plans, spine.product))
        if (bad.length) issues.push({
          severity: "error", code: "tech.plan_enum", location: `model ${quote(model.name)} field ${quote(parsed.field)}`,
          problem:  `Plan values ${listOf(bad)} are not plans in this product.`,
          fix:      `Use slugs of the defined plans only: ${slugs(plans)}.`,
        })
      }
    }
  }

  if (baseline && models.length) {
    if (!models.some(m => STAFF_MODEL.test(m.name))) {
      issues.push({
        severity: "error", code: "tech.no_staff_accounts", location: "data models",
        problem:  "There is no staff account model — the internal team would have to sign in as customers.",
        fix:      "Add StaffUser (and StaffSession) with their own credentials, MFA secret, staff role and status, separate from the customer User model.",
      })
    }
    if (!models.some(m => ACTIVITY_MODEL.test(m.name))) {
      issues.push({
        severity: "error", code: "tech.no_activity_log", location: "data models",
        problem:  "There is no activity/audit model, so user and staff actions cannot be tracked or shown in Customer 360.",
        fix:      "Add an append-only ActivityEvent (actor type and id, action, target type and id, metadata, ip, userAgent, createdAt) and an AuditLog with before/after for sensitive changes.",
      })
    }
  }
  return issues
}

// ── Third-party service obligations ──────────────────────────────────────────

/**
 * Every "must" obligation of kind required_feature, read from a service's
 * official docs (lib/services), is implemented by a feature spec that cites
 * its id. The founder's example: Google sign-in on Android means users can
 * delete their account in the app — a plan without that spec would be
 * rejected from the store.
 */
export function checkServiceObligations(
  specs: Array<{ title: string; satisfiesObligations?: string[] | null; serviceObligations?: unknown }>,
  spine: BlueprintSpine,
): ConsistencyIssue[] {
  const satisfied = new Set(specs.flatMap(s => [
    ...(s.satisfiesObligations ?? []),
    ...(Array.isArray(s.serviceObligations) ? s.serviceObligations.filter((x): x is string => typeof x === "string") : []),
  ]))
  const issues: ConsistencyIssue[] = []
  for (const svc of spine.services) {
    for (const o of svc.obligations) {
      if (o.kind !== "required_feature" || o.severity !== "must" || satisfied.has(o.id)) continue
      issues.push({
        severity: "error", code: "service.obligation_unmet", location: `${svc.name}: ${quote(o.title)}`,
        problem:  `Required by ${svc.name}'s official documentation (${o.sourceUrl}) but no feature spec implements it.`,
        fix:      `Add a spec that implements it — "${o.requirement}" — and list "${o.id}" in its satisfiesObligations.`,
      })
    }
  }
  return issues
}

// ── Reporting ────────────────────────────────────────────────────────────────

export function errorsOf(issues: ConsistencyIssue[]): ConsistencyIssue[] {
  return issues.filter(i => i.severity === "error")
}

/** Shape the critique-refine pass understands. */
export function toRefineIssues(issues: ConsistencyIssue[]): { location: string; problem: string; fix: string }[] {
  return errorsOf(issues).map(i => ({ location: i.location, problem: `[consistency] ${i.problem}`, fix: i.fix }))
}
