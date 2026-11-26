// ────────────────────────────────────────────────────────────────────────────
// Blueprint exports — the project loader and the JSON / Markdown / PDF builders
// behind /api/projects/[id]/exports. Shared so the prompt pack ZIP can carry
// the same full Markdown blueprint.
// ────────────────────────────────────────────────────────────────────────────

import { db } from "@/lib/db"
import { CURRENT } from "@/lib/blueprint/current"
import { APPLE_DESIGN_RESOURCES } from "@/lib/platforms/apple"
import { appleGuideMarkdown } from "@/lib/platforms/apple-guide"
import {
  ENGINEERING_BASELINE_INTRO, ENGINEERING_BASELINE_TITLE, DEBOUNCE_RULES, rateLimitsFor, RATE_LIMIT_RULES,
  SHARED_HELPER_RULE, THROTTLE_RULES, engineeringBaselineJson, engineeringBaselineMarkdown,
} from "@/lib/blueprint/engineering-baseline"
import {
  NO_LOGIN_NOTE, SECURITY_BASELINE_INTRO, SECURITY_BASELINE_TITLE, detectHasLogin, securityAreasFor, securityBaselineJson, securityBaselineMarkdown,
} from "@/lib/blueprint/security-baseline"
import type { ServiceDigest } from "@/lib/services/types"
// @ts-ignore — pdfkit standalone build includes inlined virtual font data (no external Helvetica.afm filesystem read)
import PDFDocument from "pdfkit/js/pdfkit.standalone"

/** The project with everything an export reads: the current version of each
 *  artifact, prompt packs, documents, the services digest and, for Apple
 *  platforms, Apple's design guide. Null when the project does not exist. */
export async function loadExportProject(projectId: string) {
  // Pull everything
  const fullProject = await db.project.findUnique({
    where: { id: projectId },
    include: {
      idea: true,
      productDefinition: true,
      // The current version of each artifact — the one every stage read
      // when it was generated (lib/blueprint/current.ts). "Newest row of any
      // status" exported failed runs and critic drafts next to live work.
      architectureVersions: {
        ...CURRENT.architecture,
        include: { nodes: { orderBy: { order: "asc" } } },
      },
      featureSpecVersions: {
        ...CURRENT.features,
        include: { specs: { orderBy: { order: "asc" } } },
      },
      technicalDesignVersions: {
        ...CURRENT.techDesign,
        include: { dataModels: true, services: true, apiGroups: { include: { endpoints: true } }, jobs: true },
      },
      phasePlanVersions: {
        ...CURRENT.phases,
        include: { phases: { orderBy: { phaseNumber: "asc" } } },
      },
      promptPacks: {
        orderBy: { createdAt: "desc" },
        include: { items: true },
      },
      documents: {
        where: { status: "complete" },
        orderBy: { createdAt: "desc" },
        include: { sections: { orderBy: { order: "asc" } } },
      },
      frontendBlueprintVersions: {
        ...CURRENT.frontend,
        include: { routes: true, pages: true },
      },
    },
  })

  if (!fullProject) return null

  // The third-party services the plan uses and what their official docs
  // oblige the app to do — part of the plan, so part of the export.
  const { loadBlueprintContext } = await import("@/lib/blueprint/context")
  const bpCtx = await loadBlueprintContext(projectId).catch(() => null)
  ;(fullProject as any).serviceDigests = bpCtx?.services ?? []
  // Ships on Apple platforms → the export carries Apple's design guide and
  // the official resources to build from (lib/platforms/apple-guide.ts).
  if (bpCtx?.spine.applePlatforms.length) {
    const { loadAppleGuide } = await import("@/lib/platforms/apple-guide")
    Object.assign(fullProject, {
      appleGuide: {
        platforms: bpCtx.spine.applePlatforms.map(a => a.platform),
        digests:   await loadAppleGuide().catch(() => []),
      },
    })
  }
  return fullProject
}

// ── Helpers ───────────────────────────────────────────────────────────────────

const list = (v: unknown): string[] =>
  Array.isArray(v) ? v.map(x => (typeof x === "string" ? x : x && typeof x === "object" ? Object.values(x).filter(y => typeof y === "string").join(" — ") : "")).filter(Boolean) : []

/** The idea's own fields. "Proposed Solution" / "Success Metrics" used to read
 *  idea.proposedSolution / idea.successMetrics, which ProjectIdea does not
 *  have, so the export always printed "—". */
function ideaFields(idea: any): [string, string][] {
  if (!idea) return []
  return [
    ["Problem Statement", idea.problemStatement],
    ["Target Audience",   idea.targetAudience],
    ["Proposed Solution", idea.productGoal ?? idea.oneLineSummary ?? idea.ideaSummary],
    ["Business Model",    idea.businessModel],
    ["Success Criteria",  idea.successCriteria],
    ["Tech Preferences",  idea.techPrefs],
    ["Design Direction",  idea.designDirection],
  ]
}

/** "Name — description · can: a, b, c" for a role list. */
function roleLines(v: unknown): string[] {
  return (Array.isArray(v) ? v : []).map((r: any) => {
    const grants = Array.isArray(r?.permissions) && r.permissions.length ? ` · can: ${r.permissions.join(", ")}` : ""
    return `${r?.name ?? r}${r?.description ? ` — ${r.description}` : ""}${grants}`
  })
}

/** The decided scope — what every other section is bound by. It was not in
 *  the export at all, so a reader saw a feature list and a phase plan with no
 *  statement of what was in and out of this version. */
function scopeBlocks(pd: any): { title: string; lines: string[] }[] {
  if (!pd) return []
  const mods = (v: unknown, reason: "description" | "rationale") =>
    (Array.isArray(v) ? v : []).map((m: any) => `${m?.name ?? m} — ${m?.[reason] ?? m?.description ?? ""}`.replace(/ — $/, ""))
  const blocks = [
    { title: "Vision",                         lines: pd.vision ? [pd.vision] : [] },
    { title: "Value Proposition",              lines: pd.valueProposition ? [pd.valueProposition] : [] },
    { title: "MVP Scope (this version builds)", lines: mods(pd.coreModules, "description") },
    { title: "Later releases (planned in full)", lines: (Array.isArray(pd.advancedModules) ? pd.advancedModules : []).map((m: any) => `[release ${m?.release ?? 2}] ${m?.name ?? m}${m?.description ? ` — ${m.description}` : ""}${m?.rationale ? ` (why later: ${m.rationale})` : ""}`) },
    { title: "Customer Roles",                 lines: roleLines(pd.userRoles) },
    { title: "Staff Roles (separate sign-in)",  lines: roleLines(pd.adminRoles) },
    { title: "Plans",                          lines: (Array.isArray(pd.pricingTiers) ? pd.pricingTiers : []).map((t: any) => `${t?.name}${t?.price ? ` — ${t.price}` : ""}${t?.forWho ? ` · for ${t.forWho}` : ""}`) },
    { title: "Non-Goals",                      lines: list(pd.nonGoals) },
  ]
  return blocks.filter(b => b.lines.length)
}

export function slugify(s: string) {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")
}

export function buildJson(project: any, bundle: string) {
  const arch = project.architectureVersions?.[0]
  const feat = project.featureSpecVersions?.[0]
  const tech = project.technicalDesignVersions?.[0]
  const phase = project.phasePlanVersions?.[0]
  const fb = project.frontendBlueprintVersions?.[0]

  const base = {
    confidential: true,
    classification: "CONFIDENTIAL",
    notice: "This document contains proprietary and confidential information belonging to the project owner. Do not share, distribute, or reproduce without authorization.",
    project: { name: project.name, category: project.category, createdAt: project.createdAt },
    exportedAt: new Date().toISOString(),
    bundle,
  }

  const sections: Record<string, any> = {}

  if (bundle === "full" || bundle === "idea") {
    sections.idea = project.idea
    sections.productDefinition = project.productDefinition ?? null
  }

  if (bundle === "full" || bundle === "architecture") {
    sections.architecture = arch ? { versionTag: arch.versionTag, nodes: arch.nodes } : null
    sections.thirdPartyServices = (project.serviceDigests ?? []).map((d: any) => ({ service: d.serviceName, obligations: d.obligations }))
  }

  if (bundle === "full" || bundle === "features")
    sections.features = feat ? { versionTag: feat.versionTag, specs: feat.specs } : null

  if (bundle === "full" || bundle === "technical")
    sections.technical = tech ? { versionTag: tech.versionTag, dataModels: tech.dataModels, services: tech.services, apiGroups: tech.apiGroups, jobs: tech.jobs } : null
  // Fixed rules, the same for every product — written once, never generated (lib/blueprint/engineering-baseline.ts).
  // Sign-in rules only for a product that has sign-in.
  if (bundle === "full" || bundle === "technical") sections.engineeringBaseline = engineeringBaselineJson(detectHasLogin(tech))
  if (bundle === "full" || bundle === "technical") sections.securityBaseline = securityBaselineJson({ hasLogin: detectHasLogin(tech) })

  if (bundle === "full" || bundle === "phases")
    sections.phases = phase ? { versionTag: phase.versionTag, phases: phase.phases } : null

  if (bundle === "full" || bundle === "prompts")
    sections.prompts = project.promptPacks?.map((pp: any) => ({ label: pp.label, versionTag: pp.versionTag, items: pp.items })) ?? []

  if (bundle === "full" || bundle === "docs")
    sections.documents = project.documents?.map((d: any) => ({ type: d.type, title: d.title, sections: d.sections }))

  if (bundle === "full" || bundle === "frontend")
    sections.frontendBlueprint = fb ? { versionTag: fb.versionTag, routes: fb.routes, pages: fb.pages } : null

  return { ...base, ...sections }
}

export function buildMarkdown(project: any, bundle: string): string {
  const arch = project.architectureVersions?.[0]
  const feat = project.featureSpecVersions?.[0]
  const tech = project.technicalDesignVersions?.[0]
  const phase = project.phasePlanVersions?.[0]
  const fb = project.frontendBlueprintVersions?.[0]

  // White-label signature — mirrors PDF logic. When the toggle is ON and
  // no company name is set, the signature line is dropped entirely so the
  // client file has zero trace of PMS. When a company name IS set it shows
  // "Prepared by <Company>" regardless of the toggle — founders who want
  // simple agency-branding without hiding PMS can set just the name.
  const isWL       = !!project?.whiteLabel
  const company    = typeof project?.brandCompanyName === "string"
    ? project.brandCompanyName.trim().slice(0, 120)
    : ""
  const signature  = company
    ? `Prepared by ${company}`
    : (isWL ? "" : "Generated by Plan My SaaS")

  const lines: string[] = []
  const h1 = (t: string) => lines.push(`# ${t}`, "")
  const h2 = (t: string) => lines.push(`## ${t}`, "")
  const h3 = (t: string) => lines.push(`### ${t}`, "")
  const p  = (t: string) => lines.push(t, "")
  const hr = () => lines.push("---", "")

  lines.push("> **🔒 CONFIDENTIAL**", ">", "> This document contains proprietary and confidential information belonging to the project owner. Do not share, distribute, or reproduce without authorization.", "")
  h1(`${project.name} — Blueprint Export`)
  p(`_Generated ${new Date().toLocaleDateString()} · Bundle: ${bundle} · Classification: **CONFIDENTIAL**_`)
  hr()

  if (bundle === "full" || bundle === "idea") {
    h2("Idea & Concept")
    for (const [label, value] of ideaFields(project.idea)) { h3(label); p(value || "—") }
    hr()
    const scope = scopeBlocks(project.productDefinition)
    if (scope.length) {
      h2("Product Definition & Scope")
      for (const b of scope) {
        h3(b.title)
        if (b.lines.length === 1 && (b.title === "Vision" || b.title === "Value Proposition")) p(b.lines[0])
        else { for (const l of b.lines) lines.push(`- ${l}`); lines.push("") }
      }
      hr()
    }
  }

  const digests = (project.serviceDigests ?? []) as Array<{ serviceName: string; obligations: any[] }>
  if ((bundle === "full" || bundle === "architecture") && digests.some(d => d.obligations?.length)) {
    h2("Third-Party Services & Their Rules")
    p("What each service's official documentation requires of an app that uses it. The plan implements these: required features are specced, security and data rules are in the technical design, review steps are in the phase plan.")
    for (const d of digests) {
      if (!d.obligations?.length) continue
      h3(d.serviceName)
      for (const o of d.obligations) {
        lines.push(`- **${o.title}** \`${o.severity} · ${String(o.kind).replace("_", " ")}\`${o.leadTime ? ` — lead time: ${o.leadTime}` : ""}`)
        lines.push(`  ${o.requirement}${o.appliesWhen ? ` _(When: ${o.appliesWhen})_` : ""}`)
        lines.push(`  > ${o.quote} — [source](${o.sourceUrl})`)
      }
      lines.push("")
    }
    hr()
  }

  const appleGuide = project.appleGuide as { platforms: string[]; digests: ServiceDigest[] } | undefined
  if ((bundle === "full" || bundle === "architecture") && appleGuide) {
    h2("Apple Platforms — Liquid Glass Design Guide")
    p(`This product ships on ${appleGuide.platforms.join(", ")}. Every Apple screen uses Apple's Liquid Glass design: layouts may differ, the material may not. The rules below are read from Apple's official guidance and kept current; design and build from the official resources, not from memory.`)
    h3("Official resources")
    for (const r of APPLE_DESIGN_RESOURCES) lines.push(`- [${r.name}](${r.url}) — ${r.what}`)
    lines.push("")
    lines.push(...appleGuideMarkdown(appleGuide.digests))
    hr()
  }

  if ((bundle === "full" || bundle === "architecture") && arch) {
    h2("Architecture")
    const roots = arch.nodes?.filter((n: any) => !n.parentId) ?? []
    const stack = list((arch as any).meta?.techStack)
    if (stack.length) p(`**Tech stack:** ${stack.join(", ")}`)
    for (const node of roots) {
      h3(node.label)
      const serves = list(node.meta?.servesModules)
      const tags = [node.type, node.meta?.tech].filter(Boolean).join(" · ")
      if (tags || serves.length) p(`_${tags}${serves.length ? `${tags ? " · " : ""}serves: ${serves.join(", ")}` : ""}_`)
      p(node.description ?? "")
      const children = arch.nodes?.filter((n: any) => n.parentId === node.id) ?? []
      for (const child of children) lines.push(`- **${child.label}**: ${child.description ?? ""}`)
      if (children.length) lines.push("")
    }
    hr()
  }

  if ((bundle === "full" || bundle === "features") && feat) {
    h2("Feature Specifications")
    // Real FeatureSpec fields. This read spec.description / spec.priority /
    // spec.acceptanceCriteria — the first never existed and the other two did
    // not until 2026-10-02 — so every spec exported as an empty heading.
    const specs = (feat.specs ?? []) as any[]
    const groups: [string, any[]][] = [
      ["MVP (release 1)", specs.filter(s => !(s.scope === "later" || s.scope === "deferred"))],
      ["Later releases", specs.filter(s => s.scope === "later" || s.scope === "deferred")],
    ]
    for (const [groupLabel, group] of groups) {
      if (!group.length) continue
      if (groups[1][1].length) { lines.push(`**${groupLabel}** (${group.length})`, "") }
      for (const spec of group) {
        h3(`${spec.title}  \`${spec.priority ?? "—"}\``)
        const meta = [spec.module && `Module: ${spec.module}`, spec.actor && `Actor: ${spec.actor}`].filter(Boolean).join(" · ")
        if (meta) p(`_${meta}_`)
        if (spec.purpose) p(spec.purpose)
        if (spec.workflow) {
          lines.push("**Workflow:**")
          for (const step of String(spec.workflow).split("\n").filter(Boolean)) lines.push(/^\d+[.)]/.test(step.trim()) ? step.trim() : `- ${step.trim()}`)
          lines.push("")
        }
        const rules = list(spec.rules)
        if (rules.length) { lines.push("**Business rules:**"); for (const r of rules) lines.push(`- ${r}`); lines.push("") }
        const ac = list(spec.acceptanceCriteria)
        if (ac.length) { lines.push("**Acceptance criteria:**"); for (const a of ac) lines.push(`- ${a}`); lines.push("") }
      }
    }
    hr()
  }

  if ((bundle === "full" || bundle === "technical") && tech) {
    h2("Technical Design")
    if (tech.dataModels?.length) {
      h3("Data Models")
      for (const m of tech.dataModels) {
        lines.push(`#### ${m.name}`)
        if (m.notes) lines.push(m.notes, "")
        for (const f of list(m.fields)) lines.push(`- \`${f}\``)
        const rel = list(m.relations)
        if (rel.length) lines.push("", `_Relations:_ ${rel.join("; ")}`)
        lines.push("")
      }
    }
    if (tech.services?.length) {
      h3("Services")
      for (const s of tech.services) lines.push(`- **${s.name}**: ${s.responsibility ?? ""}`)
      lines.push("")
    }
    if (tech.apiGroups?.length) {
      h3("API Reference")
      for (const g of tech.apiGroups) {
        lines.push(`#### ${g.name}`)
        for (const e of g.endpoints ?? []) lines.push(`- \`${e.method} ${e.path}\` — ${e.description ?? ""}`)
        lines.push("")
      }
    }
    if (tech.jobs?.length) {
      h3("Background Jobs")
      for (const j of tech.jobs) lines.push(`- **${j.name}** [${j.trigger ?? "?"}]: ${j.description ?? ""}`)
      lines.push("")
    }
    hr()
  }

  // Fixed engineering rules — written once, never generated (lib/blueprint/engineering-baseline.ts).
  if (bundle === "full" || bundle === "technical") {
    const hasLogin = detectHasLogin(tech)
    lines.push(...engineeringBaselineMarkdown(hasLogin))
    hr()
    lines.push(...securityBaselineMarkdown({ hasLogin }))
    hr()
  }

  if ((bundle === "full" || bundle === "phases") && phase) {
    h2("Implementation Phases")
    for (const ph of phase.phases ?? []) {
      h3(`Phase ${ph.phaseNumber}: ${ph.name} (${ph.estimatedWeeks ?? "?"} weeks)`)
      p(ph.description ?? "")
      const ships = list(ph.featureRefs)
      if (ships.length) p(`**Ships:** ${ships.join(", ")}`)
      if (ph.milestones?.length) {
        lines.push("**Milestones:**")
        for (const m of ph.milestones) lines.push(`- ${m}`)
        lines.push("")
      }
    }
    hr()
  }

  if ((bundle === "full" || bundle === "prompts") && project.promptPacks?.length) {
    h2("AI Prompt Studio")
    for (const pack of project.promptPacks ?? []) {
      h3(pack.label ?? "Prompt Pack")
      for (const item of pack.items ?? []) {
        lines.push(`#### ${item.label ?? item.category ?? "Prompt"}`)
        lines.push("```")
        lines.push(item.content ?? "")
        lines.push("```")
        lines.push("")
      }
    }
    hr()
  }

  if ((bundle === "full" || bundle === "frontend") && fb) {
    h2("Frontend Blueprint")
    if (fb.routes?.length) {
      h3("Route Map")
      lines.push("| Route | Layout | Auth | Roles |")
      lines.push("|-------|--------|------|-------|")
      for (const r of fb.routes) lines.push(`| \`${r.path}\` | ${r.layout ?? "—"} | ${r.auth ? "🔒" : "🌐"} | ${r.roles?.join(", ") ?? "—"} |`)
      lines.push("")
    }

    h3("System-Wide UI/UX Standards & Conversion Architecture")
    lines.push(
      "- **Overlay Navigation:** Floating actions and back buttons overlaying media must sit inside protective glass pills (`bg-background/80 backdrop-blur-md border border-border/40`) for 100% legibility on all backgrounds.",
      "- **Trust Signals:** Reviews, ratings, and verification badges sit directly adjacent to primary titles so users assess identity, quality, and credibility at once.",
      "- **Dynamic Value CTA:** Primary conversion buttons sit beside quantity/tier selectors, use sentence case, and dynamically render calculated totals inside the button (e.g. `Action • $Total`).",
      "- **Mobile Sticky Conversion Bar:** Primary actions remain fixed at the bottom on mobile (`fixed bottom-0 inset-x-0`); content scrolls inside a rounded sheet with the title transitioning into a sticky header on deep scroll.",
      "- **Friction Reduction:** 1-tap predefined chips for common quantities/tiers alongside manual steppers.",
      "- **Visual Hygiene:** Strict 24px grid alignment, single curated typography family with body line-height >= 1.5, whisper-soft dividers (`border-border/40`), and zero redundant label prefixes (e.g., no 'Price: $' clutter).",
      ""
    )

    h3("UX Psychology & Retention Engine")
    lines.push(
      "- **Smart Defaults:** Forms and filters are pre-filled with the most common choices and result counts, shifting the task from 'create from scratch' to 'scan and adjust'.",
      "- **Goal Gradient Effect:** Onboarding and progress meters never start at 0%; initialization is reframed as Step 1 (progress >= 20%) to build immediate momentum.",
      "- **Reciprocity (Value First):** Delivers a genuine utility/analysis preview first, transforming sign-up/upgrade gates into a natural 'save report' prompt.",
      "- **IKEA & Endowment Effect:** Allows users to customize/build an initial artifact before registration, instilling psychological ownership so leaving feels like abandonment.",
      "- **Loss Aversion Framing:** Upgrade and limit alerts highlight the immediate loss of active assets/features with explicit risk dismissals ('I'll risk it').",
      "- **Contrast & Anchoring:** Addons and upgrades are anchored against larger reference purchases or presented as small percentages (e.g. 'Just 2.6% of order').",
      ""
    )

    if (fb.pages?.length) {
      h3("Page Specifications")
      for (const page of fb.pages) {
        if (page.name === "__meta__") continue
        lines.push(`#### ${page.name} (\`${page.route}\`)`)
        if (page.purpose) p(page.purpose)
        if (page.layout) p(`_Layout:_ ${page.layout}`)
        if (page.components?.length) {
          lines.push("**Key Components:**")
          for (const c of list(page.components)) lines.push(`- ${c}`)
          lines.push("")
        }
      }
    }
    hr()
  }

  if ((bundle === "full" || bundle === "docs") && project.documents?.length) {
    h2("Generated Documentation")
    for (const doc of project.documents) {
      h2(doc.title)
      for (const sec of doc.sections ?? []) {
        h3(sec.title)
        p(sec.content ?? "")
      }
      hr()
    }
  }

  // Signature line — agency-ready footer that respects the white-label
  // toggle. Rendered small + italic so it doesn't fight with content.
  if (signature) {
    p(`_${signature} · ${new Date().toLocaleDateString()}_`)
  }

  return lines.join("\n")
}

// ── PDF Generation ─────────────────────────────────────────────────────────────
export async function buildPdf(project: any, bundle: string): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = []

    // White-label resolution — three per-project knobs:
    //   · `whiteLabel=true`      → strip "Plan My SaaS" from header/footer/metadata
    //   · `brandColor="#hex"`    → override default orange accent
    //   · `brandCompanyName="…"` → replace "Plan My SaaS" in header text (even if toggle off)
    // A valid hex is re-validated here (defence-in-depth — the settings API
    // also validates, but pdfkit will happily accept malformed strings and
    // render black, which looks broken to the client).
    const isWL        = !!project?.whiteLabel
    const colorRaw    = typeof project?.brandColor === "string" ? project.brandColor.trim() : ""
    const customColor = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(colorRaw) ? colorRaw : null
    const companyName = typeof project?.brandCompanyName === "string"
      ? project.brandCompanyName.trim().slice(0, 120)
      : ""
    const displayName = companyName || (isWL ? "" : "Plan My SaaS")

    const doc = new PDFDocument({
      size: "A4",           // 595.28 × 841.89 pt
      margin: 56,
      info: {
        Title:  `${project.name} — ${bundle} Blueprint (CONFIDENTIAL)`,
        // White-label: metadata is the FIRST thing a client will see in
        // Acrobat's Properties dialog — so it also has to swap cleanly.
        Author:  companyName || (isWL ? project.name : "Plan My SaaS"),
        Creator: companyName || (isWL ? project.name : "Plan My SaaS Export Engine"),
        Subject: "CONFIDENTIAL — Proprietary project blueprint",
        Keywords: "confidential, proprietary, blueprint",
      },
    })

    doc.on("data", (chunk: Buffer) => chunks.push(chunk))
    doc.on("end", () => resolve(Buffer.concat(chunks)))
    doc.on("error", reject)

    // ── Design constants ────────────────────────────────────────────────────────
    const ORANGE  = customColor ?? "#FF7A00"
    const BLUE    = customColor ?? "#FF7A00"   // brand accent (same as ORANGE)
    const DARK    = "#18181b"
    const SUB     = "#52525b"
    const MUTED   = "#a1a1aa"
    const W       = 595.28
    const MARGIN  = 56
    const CONTENT = W - MARGIN * 2
    const FOOTER_Y = 841.89 - 36
    let pageNum = 0

    // ── Helpers ────────────────────────────────────────────────────────────────
    const addPageHeader = () => {
      doc.save()
        .rect(0, 0, W, 4).fill(BLUE).restore()
      doc.fontSize(8).fillColor(MUTED)
        .text(project.name, MARGIN, 14, { align: "left" })
      doc.fontSize(8).font("Helvetica-Bold").fillColor("#b91c1c")
        .text("CONFIDENTIAL", 0, 14, { align: "center", width: W })
      // White-label-aware brand tag — hidden entirely when both the toggle
      // is ON and no company name override is provided, so a client never
      // sees where the deliverable was authored.
      if (displayName) {
        doc.fontSize(8).font("Helvetica").fillColor(MUTED)
          .text(displayName, 0, 14, { align: "right", width: W - MARGIN })
      }
    }

    const addPageFooter = () => {
      pageNum++
      doc.save()
        .moveTo(MARGIN, FOOTER_Y - 6).lineTo(W - MARGIN, FOOTER_Y - 6)
        .strokeColor("#e4e4e7").lineWidth(0.5).stroke()
        .restore()
      doc.fontSize(8).fillColor(MUTED)
        .text(`${pageNum}`, 0, FOOTER_Y, { align: "center", width: W })
        .text(`Exported ${new Date().toLocaleDateString()}`, MARGIN, FOOTER_Y, { align: "left" })
      doc.fontSize(7).font("Helvetica-Bold").fillColor("#b91c1c")
        .text("CONFIDENTIAL — Do Not Distribute", 0, FOOTER_Y, { align: "right", width: W - MARGIN })
      doc.font("Helvetica")
    }

    doc.on("pageAdded", () => {
      addPageHeader()
    })

    // ── Cover page ─────────────────────────────────────────────────────────────
    addPageHeader()
    // Big blue block
    doc.save().rect(0, 0, W, 320).fill(BLUE).restore()
    doc.fontSize(8).fillColor("white").opacity(0.6)
      .text("BLUEPRINT EXPORT", MARGIN, 120)
    doc.opacity(1).fontSize(34).fillColor("white").font("Helvetica-Bold")
      .text(project.name, MARGIN, 140, { width: CONTENT })
    doc.fontSize(14).fillColor("rgba(255,255,255,0.75)").font("Helvetica")
      .text(bundle === "full" ? "Full Blueprint" : `${bundle.charAt(0).toUpperCase() + bundle.slice(1)} Bundle`, MARGIN, 190)
    doc.fontSize(11).fillColor("rgba(255,255,255,0.55)")
      .text(`Generated ${new Date().toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" })}`, MARGIN, 215)

    // Meta pills below blue block
    const meta = [
      { label: "Format", value: "PDF / A4" },
      { label: "Category", value: project.category ?? "SaaS" },
    ]
    let mx = MARGIN
    meta.forEach(({ label, value }) => {
      const text = `${label}: ${value}`
      doc.fontSize(9).fillColor(DARK)
      const tw = doc.widthOfString(text) + 16
      doc.save().roundedRect(mx, 340, tw, 22, 5).stroke(BLUE).restore()
      doc.fillColor(DARK).text(text, mx + 8, 347)
      mx += tw + 10
    })

    // CONFIDENTIAL badge
    const confText = "CONFIDENTIAL"
    doc.fontSize(10).font("Helvetica-Bold")
    const confW = doc.widthOfString(confText) + 20
    doc.save().roundedRect(MARGIN, 380, confW, 26, 5).fill("#b91c1c").restore()
    doc.fillColor("white").text(confText, MARGIN + 10, 388)
    doc.font("Helvetica").fontSize(9).fillColor(SUB)
      .text(
        "This document contains proprietary and confidential information belonging to the project owner. Do not share, distribute, or reproduce without authorization.",
        MARGIN, 420, { width: CONTENT }
      )
    addPageFooter()

    // Helper to add a new content page
    const newPage = (title?: string) => {
      doc.addPage()
      if (title) {
        doc.fontSize(20).font("Helvetica-Bold").fillColor(DARK)
          .text(title, MARGIN, 72, { width: CONTENT })
        doc.moveDown(0.4)
        doc.save().moveTo(MARGIN, doc.y).lineTo(MARGIN + 40, doc.y)
          .strokeColor(BLUE).lineWidth(2.5).stroke().restore()
        doc.moveDown(1)
      }
    }

    const sectionHeader = (text: string) => {
      if (doc.y > 720) { doc.addPage(); doc.y = 80 }
      doc.moveDown(0.6)
      doc.fontSize(13).font("Helvetica-Bold").fillColor(BLUE).text(text, MARGIN, doc.y, { width: CONTENT })
      doc.moveDown(0.3)
    }

    const subHeader = (text: string) => {
      if (doc.y > 730) { doc.addPage(); doc.y = 80 }
      doc.moveDown(0.4)
      doc.fontSize(11).font("Helvetica-Bold").fillColor(DARK).text(text, MARGIN, doc.y, { width: CONTENT })
      doc.moveDown(0.2)
    }

    const body = (text: string) => {
      if (!text?.trim()) return
      const lines = text.split("\n")
      for (const line of lines) {
        if (doc.y > 750) { doc.addPage(); doc.y = 80 }
        const t = line.trim()
        if (!t) { doc.moveDown(0.3); continue }
        if (t.startsWith("- ") || t.startsWith("• ")) {
          doc.fontSize(10).font("Helvetica").fillColor(SUB)
            .text(`• ${t.replace(/^[-•]\s*/, "")}`, MARGIN + 12, doc.y, { width: CONTENT - 12 })
        } else {
          doc.fontSize(10).font("Helvetica").fillColor(SUB)
            .text(t, MARGIN, doc.y, { width: CONTENT })
        }
        doc.moveDown(0.2)
      }
      doc.moveDown(0.3)
    }

    const divider = () => {
      doc.moveDown(0.5)
      doc.save().moveTo(MARGIN, doc.y).lineTo(W - MARGIN, doc.y)
        .strokeColor("#e4e4e7").lineWidth(0.5).stroke().restore()
      doc.moveDown(0.5)
    }

    // ── IDEA ───────────────────────────────────────────────────────────────────
    if (bundle === "full" || bundle === "idea") {
      newPage("Idea & Concept")
      for (const [label, value] of ideaFields(project.idea)) {
        if (!value) continue
        subHeader(label); body(value); divider()
      }
      const scope = scopeBlocks(project.productDefinition)
      if (scope.length) {
        newPage("Product Definition & Scope")
        for (const b of scope) {
          subHeader(b.title)
          body(b.lines.length === 1 ? b.lines[0] : b.lines.map(l => `• ${l}`).join("\n"))
          divider()
        }
      }
    }

    // ── ARCHITECTURE ───────────────────────────────────────────────────────────
    const arch = project.architectureVersions?.[0]
    if ((bundle === "full" || bundle === "architecture") && arch) {
      newPage("Architecture")
      const roots = arch.nodes?.filter((n: any) => !n.parentId) ?? []
      for (const node of roots) {
        sectionHeader(node.label)
        if (node.description) body(node.description)
        const children = arch.nodes?.filter((n: any) => n.parentId === node.id) ?? []
        for (const child of children) {
          if (doc.y > 740) { doc.addPage(); doc.y = 80 }
          doc.fontSize(10).font("Helvetica-Bold").fillColor(DARK).text(`• ${child.label}`, MARGIN + 10, doc.y)
          doc.moveDown(0.1)
          if (child.description) {
            doc.fontSize(9).font("Helvetica").fillColor(SUB).text(child.description, MARGIN + 22, doc.y, { width: CONTENT - 22 })
            doc.moveDown(0.2)
          }
        }
        divider()
      }
    }

    // ── FEATURES ───────────────────────────────────────────────────────────────
    const feat = project.featureSpecVersions?.[0]
    if ((bundle === "full" || bundle === "features") && feat) {
      newPage("Feature Specifications")
      const isLater = (x: any) => x.scope === "later" || x.scope === "deferred"
      const ordered = [...(feat.specs ?? [])].sort((a: any, b: any) => Number(isLater(a)) - Number(isLater(b)))
      for (const spec of ordered as any[]) {
        const tag = [spec.priority?.toUpperCase(), isLater(spec) ? "LATER RELEASE" : "MVP"].filter(Boolean).join(" · ")
        sectionHeader(`${spec.title}  [${tag}]`)
        const meta = [spec.module && `Module: ${spec.module}`, spec.actor && `Actor: ${spec.actor}`].filter(Boolean).join(" · ")
        if (meta) body(meta)
        if (spec.purpose) body(spec.purpose)
        if (spec.workflow) { subHeader("Workflow"); body(String(spec.workflow)) }
        const ac = list(spec.acceptanceCriteria)
        if (ac.length) {
          subHeader("Acceptance Criteria")
          body(ac.map(a => `• ${a}`).join("\n"))
        }
        divider()
      }
    }

    // ── TECHNICAL DESIGN ───────────────────────────────────────────────────────
    const tech = project.technicalDesignVersions?.[0]
    if ((bundle === "full" || bundle === "technical") && tech) {
      newPage("Technical Design")
      if (tech.dataModels?.length) {
        sectionHeader("Data Models")
        for (const m of tech.dataModels) {
          subHeader(m.name)
          if (m.notes) body(m.notes)
          const fields = list(m.fields)
          if (fields.length) body(fields.map(f => `• ${f}`).join("\n"))
          divider()
        }
      }
      if (tech.services?.length) {
        sectionHeader("Services")
        for (const s of tech.services) {
          subHeader(s.name)
          body(s.responsibility ?? "")
          divider()
        }
      }
      if (tech.apiGroups?.length) {
        sectionHeader("API Reference")
        for (const g of tech.apiGroups) {
          subHeader(g.name)
          for (const e of g.endpoints ?? []) {
            if (doc.y > 745) { doc.addPage(); doc.y = 80 }
            doc.fontSize(10).font("Helvetica-Bold").fillColor(BLUE)
              .text(`${e.method} ${e.path}`, MARGIN + 8, doc.y, { width: CONTENT - 8 })
            doc.moveDown(0.1)
            if (e.description) body(e.description)
          }
          divider()
        }
      }
      if (tech.jobs?.length) {
        sectionHeader("Background Jobs")
        for (const j of tech.jobs) {
          subHeader(`${j.name} [${j.trigger ?? "scheduled"}]`)
          if (j.description) body(j.description)
        }
      }
    }


    // ── ENGINEERING BASELINE — fixed, never generated ──────────────────────────
    if (bundle === "full" || bundle === "technical") {
      const hasLogin = detectHasLogin(project.technicalDesignVersions?.[0])
      newPage(ENGINEERING_BASELINE_TITLE)
      body(ENGINEERING_BASELINE_INTRO)
      sectionHeader("Rate limiting (server) — required")
      for (const r of rateLimitsFor(hasLogin)) {
        subHeader(`${r.endpoints} — ${r.limit}`)
        body(`Keyed on: ${r.key}. When hit: ${r.onLimit}.`)
      }
      body(RATE_LIMIT_RULES.map(r => `• ${r}`).join("\n"))
      divider()
      sectionHeader("Debounce (client)")
      body(DEBOUNCE_RULES.map(r => `• ${r.where}: ${r.rule}`).join("\n"))
      divider()
      sectionHeader("Throttle (client)")
      body(THROTTLE_RULES.map(r => `• ${r.where}: ${r.rule}`).join("\n"))
      body(SHARED_HELPER_RULE)

      // Security baseline — fixed, never generated (lib/blueprint/security-baseline.ts).
      newPage(SECURITY_BASELINE_TITLE)
      body(SECURITY_BASELINE_INTRO)
      if (!hasLogin) body(NO_LOGIN_NOTE)
      for (const area of securityAreasFor({ hasLogin })) {
        sectionHeader(area.title)
        body(area.rules.map(x => `• ${x.rule}\n   Check: ${x.check}`).join("\n"))
      }
    }
    // ── PHASES ─────────────────────────────────────────────────────────────────
    const phase = project.phasePlanVersions?.[0]
    if ((bundle === "full" || bundle === "phases") && phase) {
      newPage("Implementation Phases")
      for (const ph of phase.phases ?? []) {
        sectionHeader(`Phase ${ph.phaseNumber}: ${ph.name}  (${ph.estimatedWeeks ?? "?"} weeks)`)
        if (ph.description) body(ph.description)
        const ships = list(ph.featureRefs)
        if (ships.length) body(`Ships: ${ships.join(", ")}`)
        if (ph.milestones?.length) {
          subHeader("Milestones")
          for (const m of ph.milestones) {
            if (doc.y > 745) { doc.addPage(); doc.y = 80 }
            doc.fontSize(10).font("Helvetica").fillColor(SUB)
              .text(`• ${m}`, MARGIN + 12, doc.y, { width: CONTENT - 12 })
            doc.moveDown(0.2)
          }
        }
        divider()
      }
    }

    // ── FRONTEND BLUEPRINT ─────────────────────────────────────────────────────
    const fb = project.frontendBlueprintVersions?.[0]
    if ((bundle === "full" || bundle === "frontend") && fb) {
      newPage("Frontend Blueprint")
      if (fb.routes?.length) {
        sectionHeader("Route Map")
        for (const r of fb.routes) {
          if (doc.y > 745) { doc.addPage(); doc.y = 80 }
          doc.fontSize(10).font("Helvetica-Bold").fillColor(DARK)
            .text(r.path, MARGIN + 8, doc.y, { continued: true })
          doc.font("Helvetica").fillColor(MUTED)
            .text(`  →  ${r.layout ?? ""}  ${r.auth ? "🔒" : "🌐"}  ${(r.roles ?? []).join(", ")}`)
          doc.moveDown(0.3)
        }
      }
    }

    // ── DOCUMENTATION ─────────────────────────────────────────────────────────
    if ((bundle === "full" || bundle === "docs") && project.documents?.length) {
      for (const d of project.documents) {
        newPage(d.title)
        for (const sec of d.sections ?? []) {
          sectionHeader(sec.title)
          body(sec.content ?? "")
          divider()
        }
      }
    }

    addPageFooter()
    doc.flushPages()
    doc.end()
  })
}

