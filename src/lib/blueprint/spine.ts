/**
 * The blueprint spine — the decisions every stage of a plan is bound by.
 *
 * A blueprint is fourteen documents written by fourteen model calls. Each call
 * used to receive a few names from the stage before it and then decide, on its
 * own, how big the product is, who its users are and what it charges. They
 * decided differently. The "Stode" export shows the result: the architecture
 * scoped a narrow first-revenue wedge for "Founder + 1 Assistant" on
 * Free/Starter/Pro; the feature specs, PRD and a 28-week phase plan built a
 * twelve-module creator OS; the data model had owner/admin/member/analyst roles
 * and free/pro/enterprise plans. Four products in one document.
 *
 * The spine fixes that by making each decision exactly once and handing it to
 * every later stage as binding:
 *
 *   scope ........ the COMPLETE product (owner rule, 2026-10-02: always the
 *                  whole app, never only an MVP). ProductDefinition.coreModules
 *                  ship first (the MVP release); advancedModules are the rest
 *                  of the product — planned in full, built in later releases
 *   roles ........ ProductDefinition.userRoles / adminRoles
 *   plans ........ ProductDefinition.pricingTiers
 *   non-goals .... ProductDefinition.nonGoals + the founder's anti-goals
 *   founder rules  ProjectIdea.founderRules / constraints — override everything
 *   components ... the current architecture's node labels (for stages after it)
 *   features ..... the current feature specs' exact titles (for stages after them)
 *   apple ........ the Apple platforms the product ships on — every one is
 *                  designed in Liquid Glass (lib/platforms/apple.ts)
 *   brief ........ the founder's build decisions: what it ships as, market,
 *                  currency, languages, sign-in, integrations, brand, team,
 *                  budget, timeline, goal (lib/project-brief)
 *
 * Plus the platform baseline (baseline.ts): access & permissions, a separate
 * staff realm, activity & audit trail, and Customer 360 — in every plan,
 * guaranteed here as well as at generation so a product definition written
 * before the baseline existed still binds every later stage to it.
 *
 * Pure: no database access. context.ts loads the rows; consistency.ts checks
 * generated output against what this file derives.
 */

import { ensurePlatformBaseline, renderBaseline } from "./baseline"
import type { ServiceDigest, ServiceObligation } from "@/lib/services/types"
import { detectApplePlatforms, renderAppleUiBlock, type AppleTarget } from "@/lib/platforms/apple"
import { briefFacts, renderBrief, type BriefFacts } from "@/lib/project-brief/brief"

export interface SpineModule {
  name:        string
  description: string
  actor?:      string
}

/** A module of the complete product that ships after the MVP — planned in
 *  full (architected, specced, modelled, scheduled), just built later. */
export interface SpineLaterModule {
  name:    string
  reason:  string
  release: number
}

export interface SpinePlan {
  name:      string
  price?:    string
  billing?:  string
  forWho?:   string
  includes?: string[]
  limits?:   string[]
}

export interface SpineComponent {
  label:         string
  type:          string
  description:   string
  servesModules: string[]
}

export interface SpineFeature {
  title:    string
  module:   string | null
  priority: string | null
  scope:    string | null
}

export interface BlueprintSpine {
  product:         string
  projectType:     string | null
  mvpModules:      SpineModule[]
  laterModules:    SpineLaterModule[]
  userRoles:       string[]
  adminRoles:      string[]
  /** Role name → "resource:action" grants (the permission matrix). */
  permissions:     Record<string, string[]>
  plans:           SpinePlan[]
  nonGoals:        string[]
  founderRules:    string[]
  components:      SpineComponent[]
  techStack:       string[]
  features:        SpineFeature[]
  /** Third-party services the plan uses, with what their official docs
   *  oblige the app to do (lib/services). */
  services:        Array<{ key: string; name: string; obligations: ServiceObligation[] }>
  /** Apple platforms the product ships on (iOS, iPadOS, macOS, watchOS,
   *  visionOS, tvOS). Each is designed in Liquid Glass — owner rule. */
  applePlatforms:  AppleTarget[]
  /** The founder's build decisions (lib/project-brief). */
  brief:           BriefFacts
  /** Which upstream artifacts the spine was built from — a stage run before
   *  product definition exists gets an honest "not decided yet". */
  sources: {
    productDefinition: boolean
    architecture:      boolean
    features:          boolean
  }
}

// ── Inputs (loose — rows come from Prisma Json columns) ─────────────────────

export interface SpineInput {
  projectName:  string
  projectType?: string | null
  idea?: {
    founderRules?:   string | null
    antiGoals?:      string | null
    constraints?:    string | null
    targetPlatform?: unknown
    techPrefs?:      string | null
    geoMarket?:       string | null
    integrations?:    string | null
    existingAssets?:  string | null
    productGoal?:     string | null
    successCriteria?: string | null
    brief?:           unknown
  } | null
  /** Project-level platform fields (Project.targetPlatform / techStack). */
  platforms?: {
    targetPlatform?: unknown
    techStack?:      unknown
  } | null
  productDefinition?: {
    userRoles?:       unknown
    adminRoles?:      unknown
    coreModules?:     unknown
    advancedModules?: unknown
    nonGoals?:        unknown
    pricingTiers?:    unknown
  } | null
  architecture?: {
    nodes: Array<{ label: string; type: string; description?: string | null; meta?: unknown }>
    meta?: unknown
  } | null
  features?: {
    specs: Array<{ title: string; module?: string | null; priority?: string | null; scope?: string | null }>
  } | null
  /** Digests of the third-party services the plan uses. */
  services?: ServiceDigest[] | null
}

const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : [])
const str = (v: unknown): string => (typeof v === "string" ? v.trim() : "")
const obj = (v: unknown): Record<string, unknown> =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {}

/** Name of a role / module entry that may be a string or { name }. */
function entryName(v: unknown): string {
  if (typeof v === "string") return v.trim()
  return str(obj(v).name)
}

/** Split a founder free-text field into rule lines. */
function ruleLines(text: string | null | undefined): string[] {
  if (!text) return []
  return text
    .split(/\r?\n|(?<=[.;])\s+(?=[A-Z])/)
    .map(l => l.replace(/^[-•*\d.)\s]+/, "").trim())
    .filter(l => l.length > 3)
}

function uniq(list: string[]): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const item of list) {
    const key = item.toLowerCase()
    if (!item || seen.has(key)) continue
    seen.add(key)
    out.push(item)
  }
  return out
}

/** Json role/module lists as objects with a name, whatever shape a writer stored. */
function named(v: unknown): Array<Record<string, unknown> & { name: string }> {
  return arr(v)
    .map(x => (typeof x === "string" ? { name: x.trim() } : { ...obj(x), name: entryName(x) }))
    .filter(x => x.name)
}

export function deriveSpine(input: SpineInput): BlueprintSpine {
  const raw = input.productDefinition ?? null
  // The baseline is guaranteed on every product definition — including ones
  // written before it existed — so every stage is held to it.
  const pd = raw ? ensurePlatformBaseline({
    ...raw,
    coreModules:     named(raw.coreModules).map(m => ({ ...m, description: str(m.description) })),
    advancedModules: named(raw.advancedModules),
    adminRoles:      named(raw.adminRoles).map(r => ({ ...r, description: str(r.description) })),
    userRoles:       named(raw.userRoles),
  }, input.projectName).pd : null

  const mvpModules: SpineModule[] = arr(pd?.coreModules)
    .map(m => {
      const o = obj(m)
      return {
        name:        entryName(m),
        description: str(o.description),
        actor:       str(o.primaryActor) || undefined,
      }
    })
    .filter(m => m.name)

  const laterModules: SpineLaterModule[] = arr(pd?.advancedModules)
    .map(m => {
      const o = obj(m)
      const release = typeof o.release === "number" && o.release >= 2 ? Math.round(o.release) : 2
      return { name: entryName(m), reason: str(o.rationale) || str(o.description), release }
    })
    .filter(m => m.name)

  const plans: SpinePlan[] = arr(pd?.pricingTiers)
    .map(t => {
      const o = obj(t)
      return {
        name:     entryName(t),
        price:    str(o.price) || undefined,
        billing:  str(o.billing) || undefined,
        forWho:   str(o.forWho) || undefined,
        includes: arr(o.includes).map(str).filter(Boolean),
        limits:   arr(o.limits).map(str).filter(Boolean),
      }
    })
    .filter(p => p.name)

  const components: SpineComponent[] = (input.architecture?.nodes ?? []).map(n => ({
    label:         n.label,
    type:          n.type,
    description:   n.description ?? "",
    servesModules: arr(obj(n.meta).servesModules).map(str).filter(Boolean),
  }))

  const archMeta = obj(input.architecture?.meta)
  const techStack = arr(archMeta.techStack).map(v => (typeof v === "string" ? v : entryName(v))).filter(Boolean)

  const idea = input.idea ?? null

  // Platforms come from what the founder declared and what the plan decided
  // to build — never from descriptions or non-goals (see detectApplePlatforms).
  const applePlatforms = detectApplePlatforms({
    targetPlatform: [input.platforms?.targetPlatform ?? [], idea?.targetPlatform ?? [], input.projectType ?? ""],
    tech:           [techStack, input.platforms?.techStack ?? [], idea?.techPrefs ?? ""],
    names:          [...components.map(c => c.label), ...mvpModules.map(m => m.name), ...laterModules.map(m => m.name)],
  })

  return {
    product:         input.projectName,
    projectType:     input.projectType ?? null,
    mvpModules,
    laterModules,
    userRoles:       uniq(arr(pd?.userRoles).map(entryName)),
    adminRoles:      uniq(arr(pd?.adminRoles).map(entryName)),
    permissions:     Object.fromEntries(
      [...arr(pd?.userRoles), ...arr(pd?.adminRoles)]
        .map(r => [entryName(r), arr(obj(r).permissions).map(str).filter(Boolean)] as const)
        .filter(([name, grants]) => name && grants.length),
    ),
    plans,
    nonGoals:        uniq([...arr(pd?.nonGoals).map(str), ...ruleLines(idea?.antiGoals)]),
    founderRules:    uniq([...ruleLines(idea?.founderRules), ...ruleLines(idea?.constraints)]),
    components,
    techStack,
    services: (input.services ?? []).map(d => ({ key: d.serviceKey, name: d.serviceName, obligations: d.obligations })),
    applePlatforms,
    brief: briefFacts(idea, input.platforms?.targetPlatform),
    features: (input.features?.specs ?? []).map(s => ({
      title:    s.title,
      module:   s.module ?? null,
      priority: s.priority ?? null,
      scope:    s.scope ?? null,
    })),
    sources: {
      productDefinition: !!pd,
      architecture:      components.length > 0,
      features:          (input.features?.specs?.length ?? 0) > 0,
    },
  }
}

/** FeatureSpec.scope: "mvp" ships in release 1; "later" (and the legacy
 *  "deferred") ships in a later release — still fully planned. */
export function isMvpScope(scope: string | null | undefined): boolean {
  return scope !== "later" && scope !== "deferred"
}

/** Every module name the plan knows about, MVP first. */
export function allModuleNames(spine: BlueprintSpine): string[] {
  return [...spine.mvpModules.map(m => m.name), ...spine.laterModules.map(m => m.name)]
}

/** Every role name, user roles first. */
export function allRoleNames(spine: BlueprintSpine): string[] {
  return [...spine.userRoles, ...spine.adminRoles]
}

// ── Rendering ────────────────────────────────────────────────────────────────

/** Which stage is reading — decides which sections are upstream of it. The
 *  architecture does not get a component list (it writes one); feature specs
 *  get components but not features (they write those). */
export type SpineReader =
  | "product_definition"
  | "architecture"
  | "features"
  | "tech_design"
  | "phases"
  | "downstream"

const SECTIONS: Record<SpineReader, { scope: boolean; components: boolean; features: boolean }> = {
  product_definition: { scope: false, components: false, features: false },
  architecture:       { scope: true,  components: false, features: false },
  features:           { scope: true,  components: true,  features: false },
  tech_design:        { scope: true,  components: true,  features: true  },
  phases:             { scope: true,  components: true,  features: true  },
  downstream:         { scope: true,  components: true,  features: true  },
}

const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1).trimEnd() + "…" : s)

/**
 * The binding block every generation prompt carries. Written as decisions,
 * not as "context": a model treats context as optional colour and decisions as
 * constraints, and the whole point is that later stages may not re-decide.
 */
export function renderSpine(spine: BlueprintSpine, reader: SpineReader): string {
  const want = SECTIONS[reader]
  const lines: string[] = [
    "══════════════════════════════════════════════════════════════",
    "BLUEPRINT SPINE — DECISIONS ALREADY MADE (BINDING)",
    "══════════════════════════════════════════════════════════════",
    `These decisions were made by earlier stages of the ${spine.product} plan and every stage after them is bound by them.`,
    "- Use every name below VERBATIM. Never rename, merge, split or translate a role, plan, module, component or feature.",
    "- Never add a role, plan or module that is not listed here. Depth goes INTO the listed scope; it never widens it.",
    "- This is the blueprint of the COMPLETE product: every module below is planned in full. MVP marks only what ships first; LATER RELEASE modules are built after it, never inside an MVP phase.",
    "- Never plan, specify or schedule anything listed under NON-GOALS.",
    "- Where a decision is marked NOT DECIDED, say so plainly in your output. Do not invent one to fill the gap.",
    "- If you believe a decision is wrong, follow it anyway and record the concern in a note or risk — never deviate silently.",
    "",
  ]

  if (spine.founderRules.length) {
    lines.push("FOUNDER RULES (highest authority — override everything else):")
    spine.founderRules.slice(0, 12).forEach(r => lines.push(`  • ${clip(r, 240)}`))
    lines.push("")
  }

  // Every stage: the founder's build decisions bind scope (team, budget),
  // pricing (currency), architecture (languages, sign-in, integrations) and
  // the schedule alike.
  lines.push(renderBrief(spine.brief), "")

  lines.push(renderBaseline(), "")

  if (want.scope) {
    if (spine.mvpModules.length) {
      const total = spine.mvpModules.length + spine.laterModules.length
      lines.push(`COMPLETE PRODUCT — ${total} modules, every one planned in full (architecture, specs, data, API, screens, phases).`)
      lines.push(`MVP — release 1, ships first (${spine.mvpModules.length} modules, exact names):`)
      spine.mvpModules.forEach((m, i) =>
        lines.push(`  ${i + 1}. ${m.name}${m.actor ? ` [actor: ${m.actor}]` : ""}${m.description ? ` — ${clip(m.description, 220)}` : ""}`))
    } else {
      lines.push("PRODUCT SCOPE: NOT DECIDED — no product definition yet. Plan every feature the founder listed; do not drop any.")
    }
    lines.push("")

    if (spine.laterModules.length) {
      lines.push("LATER RELEASES — part of this complete blueprint and planned in full, built after the MVP (exact names):")
      spine.laterModules.forEach(m => lines.push(`  • [release ${m.release}] ${m.name}${m.reason ? ` — ${clip(m.reason, 180)}` : ""}`))
      lines.push("")
    }

    lines.push(spine.userRoles.length
      ? `CUSTOMER ROLES (customer realm — exactly these, no others): ${spine.userRoles.join(" · ")}`
      : "CUSTOMER ROLES: NOT DECIDED — use a single generic product user; do not invent role hierarchies.")
    lines.push(`STAFF ROLES (separate internal realm — Staff Console only, exactly these): ${spine.adminRoles.join(" · ")}`)
    const matrix = Object.entries(spine.permissions)
    if (matrix.length) {
      lines.push("PERMISSION MATRIX (granted actions; everything else is denied):")
      matrix.forEach(([role, grants]) => lines.push(`  • ${role}: ${grants.slice(0, 24).join(", ")}`))
    } else {
      lines.push("PERMISSION MATRIX: NOT DECIDED — derive each role's grants from its key actions, least privilege, and state them explicitly.")
    }
    if (spine.plans.length) {
      lines.push("PLANS (exactly these names, in this order):")
      spine.plans.forEach(p => {
        const detail = [p.price, p.billing].filter(Boolean).join(" ")
        lines.push(`  • ${p.name}${detail ? ` — ${detail}` : ""}${p.forWho ? ` · for ${clip(p.forWho, 120)}` : ""}${p.limits?.length ? ` · limits: ${p.limits.slice(0, 4).join("; ")}` : ""}`)
      })
    } else {
      lines.push("PLANS: NOT DECIDED — do not invent plan or tier names (no free/pro/enterprise by default). Refer to \"the paid plan(s), tiers to be decided\".")
    }
    lines.push("")

    if (spine.nonGoals.length) {
      lines.push("NON-GOALS (never plan these):")
      spine.nonGoals.slice(0, 12).forEach(n => lines.push(`  • ${clip(n, 200)}`))
      lines.push("")
    }
  }

  if (want.components && spine.components.length) {
    lines.push(`ARCHITECTURE COMPONENTS (${spine.components.length}) — reference these by exact label; do not invent new component names:`)
    spine.components.forEach(c => {
      const serves = c.servesModules.length ? ` [serves: ${c.servesModules.join(", ")}]` : ""
      lines.push(`  • ${c.label} (${c.type})${serves}${c.description ? ` — ${clip(c.description, 200)}` : ""}`)
    })
    if (spine.techStack.length) lines.push(`TECH STACK (decided): ${spine.techStack.join(", ")}`)
    lines.push("")
  }

  if (reader !== "product_definition" && spine.services.length) {
    lines.push(renderServiceObligations(spine), "")
  }

  // Every stage that shapes what users see or what gets built for Apple
  // devices — not the scope decision, not the schedule.
  if (reader !== "product_definition" && reader !== "phases" && spine.applePlatforms.length) {
    lines.push(renderAppleUiBlock(spine.applePlatforms, spine.techStack), "")
  }

  if (want.features && spine.features.length) {
    const mvp   = spine.features.filter(f => isMvpScope(f.scope))
    const later = spine.features.filter(f => !isMvpScope(f.scope))
    lines.push(`FEATURES — exact titles (${mvp.length} MVP${later.length ? `, ${later.length} later release` : ""}):`)
    mvp.forEach(f => lines.push(`  • [MVP${f.priority ? ` · ${f.priority}` : ""}] ${f.title}${f.module ? ` — ${f.module}` : ""}`))
    later.forEach(f => lines.push(`  • [LATER${f.priority ? ` · ${f.priority}` : ""}] ${f.title}${f.module ? ` — ${f.module}` : ""}`))
    lines.push("")
  }

  lines.push("══════════════════════════════════════════════════════════════")
  return lines.join("\n")
}

const KIND_ORDER = ["required_feature", "security", "review", "data_policy", "ui_rule", "limit"]

/**
 * What each third-party service's official documentation obliges the app to
 * do, as binding rules with their sources. Required features must be specced
 * (a feature spec lists the obligation id it satisfies); security and data
 * rules shape the technical design; review steps go into the phase plan with
 * their lead time.
 */
export function renderServiceObligations(spine: BlueprintSpine, maxPerService = 12): string {
  const lines = [
    "THIRD-PARTY SERVICES — obligations from each service's OFFICIAL documentation (binding; cite the id when you satisfy one):",
    "  required_feature → a feature spec must implement it and list the id in satisfiesObligations",
    "  security / data_policy → the technical design implements it · review → the phase plan schedules it with its lead time · ui_rule → screens follow it",
  ]
  for (const svc of spine.services) {
    if (!svc.obligations.length) continue
    lines.push(`  ■ ${svc.name}`)
    const ordered = [...svc.obligations].sort((a, b) =>
      (a.severity === b.severity ? 0 : a.severity === "must" ? -1 : 1) || KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind))
    for (const o of ordered.slice(0, maxPerService)) {
      const when = o.appliesWhen ? ` (when ${clip(o.appliesWhen, 100)})` : ""
      const lead = o.leadTime ? ` [lead time: ${o.leadTime}]` : ""
      lines.push(`      - [${o.severity} · ${o.kind}] ${o.title}${when}${lead} — ${clip(o.requirement, 220)} (id: ${o.id}; source: ${o.sourceUrl})`)
    }
  }
  return lines.join("\n")
}

/** Every "must" obligation of a kind, across services. */
export function mustObligations(spine: BlueprintSpine, kind: ServiceObligation["kind"]): ServiceObligation[] {
  return spine.services.flatMap(s => s.obligations.filter(o => o.kind === kind && o.severity === "must"))
}
