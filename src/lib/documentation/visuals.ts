// Deterministic visuals — built server-side from project pipeline data.
// The AI only has to write PROSE; tables, charts, and mermaid diagrams are
// computed from structured input (apiGroups, dataModels, services, phases,
// features, modules) so they're 100% accurate and we don't burn tokens
// asking the model to format data we already have.
//
// Each builder returns a markdown string (empty "" if input is missing).
// buildVisualBundle(docType, project) returns a map:
//    { "Section Title" -> markdown-block-to-append-to-that-section }
// The generation route injects this into the user prompt as
// "PRE-BUILT VISUALS — include each in the named section verbatim", and
// post-processes the output to guarantee they're present.

// ── Table builders ────────────────────────────────────────────────────────────

function mdTable(headers: string[], rows: (string | number | null | undefined)[][]): string {
  if (!rows.length) return ""
  const sep = headers.map(() => "---").join(" | ")
  const head = headers.join(" | ")
  const body = rows
    .map((r) => r.map((c) => (c === null || c === undefined ? "" : String(c).replace(/\|/g, "\\|").replace(/\n/g, " ")).trim()).join(" | "))
    .join("\n")
  return `| ${head} |\n| ${sep} |\n${body.split("\n").map((l) => `| ${l} |`).join("\n")}`
}

function mdChart(spec: any): string {
  return "```chart\n" + JSON.stringify(spec) + "\n```"
}

function mdMermaid(source: string): string {
  return "```mermaid\n" + source.trim() + "\n```"
}

// ── Specific builders per domain ──────────────────────────────────────────────

export function buildEndpointTables(apiGroups: any[] | undefined): Record<string, string> {
  const out: Record<string, string> = {}
  if (!apiGroups?.length) return out
  for (const g of apiGroups) {
    const endpoints = g.endpoints ?? []
    if (!endpoints.length) continue
    const table = mdTable(
      ["Method", "Path", "Auth", "Description"],
      endpoints.map((e: any) => [e.method, `\`${e.path}\``, e.auth ? "required" : "public", e.description ?? "—"])
    )
    // Map under the group name (AI will create a section by this name)
    out[g.name] = table
  }
  return out
}

export function buildEndpointSummaryTable(apiGroups: any[] | undefined): string {
  if (!apiGroups?.length) return ""
  const allEndpoints = apiGroups.flatMap((g: any) =>
    (g.endpoints ?? []).map((e: any) => [g.name, e.method, `\`${e.path}\``, e.auth ? "required" : "public"])
  )
  if (!allEndpoints.length) return ""
  return mdTable(["Group", "Method", "Path", "Auth"], allEndpoints)
}

export function buildErrorReferenceTable(): string {
  return mdTable(
    ["Code", "HTTP", "Meaning", "Resolution"],
    [
      ["`AUTH_REQUIRED`", "401", "Missing or invalid token", "Include a valid Bearer token in the `Authorization` header."],
      ["`FORBIDDEN`", "403", "Authenticated but not allowed", "Check the caller's role against the endpoint's required role."],
      ["`NOT_FOUND`", "404", "Resource missing or inaccessible", "Verify the resource ID and that it belongs to the workspace."],
      ["`VALIDATION_FAILED`", "422", "Request body failed schema validation", "Inspect the `fields` array in the error body for per-field messages."],
      ["`RATE_LIMITED`", "429", "Too many requests", "Back off using the `Retry-After` header; see rate-limit section."],
      ["`INTERNAL_ERROR`", "500", "Unexpected server error", "Retry with idempotency key; contact support if it persists."],
    ]
  )
}

export function buildDataModelTable(dataModels: any[] | undefined): string {
  if (!dataModels?.length) return ""
  return mdTable(
    ["Entity", "Fields", "Relations"],
    dataModels.map((m: any) => {
      const fields = Array.isArray(m.fields)
        ? m.fields.map((f: any) => typeof f === "string" ? f : `${f.name}:${f.type ?? "?"}`).join(", ")
        : typeof m.fields === "object" && m.fields
          ? Object.entries(m.fields).map(([k, v]) => `${k}:${typeof v === "string" ? v : "?"}`).join(", ")
          : "—"
      const relations = Array.isArray(m.relations)
        ? m.relations.map((r: any) => typeof r === "string" ? r : `${r.to ?? r.name ?? "?"}`).join(", ")
        : "—"
      return [m.name, fields || "—", relations || "—"]
    })
  )
}

export function buildServicesTable(services: any[] | undefined): string {
  if (!services?.length) return ""
  return mdTable(
    ["Service", "Responsibility", "Depends On"],
    services.map((s: any) => [
      s.name,
      s.responsibility ?? "—",
      Array.isArray(s.dependencies) ? s.dependencies.join(", ") : "—",
    ])
  )
}

export function buildJobsTable(jobs: any[] | undefined): string {
  if (!jobs?.length) return ""
  return mdTable(
    ["Job", "Trigger", "Retries", "Description"],
    jobs.map((j: any) => [j.name, j.trigger ?? "—", j.retries ?? 3, j.description ?? "—"])
  )
}

export function buildFeatureTable(specs: any[] | undefined): string {
  if (!specs?.length) return ""
  // MVP first, then the deferred backlog — the table states the scope decision.
  const isLater = (s: any) => s.scope === "later" || s.scope === "deferred"
  const ordered = [...specs].sort((a: any, b: any) => Number(isLater(a)) - Number(isLater(b)))
  return mdTable(
    ["Feature", "Priority", "Scope", "Module"],
    ordered.map((s: any) => [s.title, titleCase(s.priority) || "—", isLater(s) ? "Later release" : "MVP", s.module ?? "—"])
  )
}

/** "critical" → "Critical"; FeatureSpec.priority is stored lower-case. */
function titleCase(v: unknown): string {
  const t = typeof v === "string" ? v.trim() : ""
  return t ? t[0].toUpperCase() + t.slice(1).toLowerCase() : ""
}

/** First sentence of a spec's purpose — the "so that" of a user story. */
function firstSentence(v: unknown, max = 140): string {
  const t = typeof v === "string" ? v.replace(/\s+/g, " ").trim() : ""
  if (!t) return ""
  const cut = t.split(/(?<=[.!?])\s/)[0]
  return cut.length > max ? cut.slice(0, max - 1).trimEnd() + "…" : cut
}

export function buildRoadmapTimeline(phases: any[] | undefined): string {
  if (!phases?.length) return ""
  let cursor = 0
  const data = phases.map((ph: any) => {
    const weeks = Number(ph.estimatedWeeks) || 4
    const start = cursor
    cursor += weeks
    return { label: `Phase ${ph.phaseNumber}: ${ph.name}`, start, end: cursor, note: `${weeks}w` }
  })
  return mdChart({ type: "timeline", title: "Phase Timeline (weeks)", data })
}

export function buildPhaseTable(phases: any[] | undefined): string {
  if (!phases?.length) return ""
  return mdTable(
    ["Phase", "Name", "Weeks", "Key Milestones"],
    phases.map((ph: any) => [
      `P${ph.phaseNumber}`,
      ph.name,
      ph.estimatedWeeks ?? "—",
      Array.isArray(ph.milestones) ? ph.milestones.slice(0, 3).join("; ") : "—",
    ])
  )
}

export function buildModuleTable(nodes: any[] | undefined): string {
  if (!nodes?.length) return ""
  const roots = nodes.filter((n: any) => !n.parentId)
  if (!roots.length) return ""
  return mdTable(
    ["Module", "Submodules"],
    roots.map((root: any) => {
      const children = nodes.filter((n: any) => n.parentId === root.id).map((n: any) => n.label)
      return [root.label, children.length ? children.join(", ") : "—"]
    })
  )
}

export function buildArchitectureMermaid(nodes: any[] | undefined): string {
  if (!nodes?.length) return ""
  const roots = nodes.filter((n: any) => !n.parentId)
  if (!roots.length) return ""
  const idMap = new Map<string, string>()
  const safeId = (label: string, i: number) => `N${i}_${label.replace(/[^a-zA-Z0-9]/g, "").slice(0, 12)}`
  nodes.forEach((n: any, i: number) => idMap.set(n.id, safeId(n.label ?? `N${i}`, i)))
  const lines: string[] = ["flowchart TD"]
  // Emit modules
  for (const n of nodes) {
    const id = idMap.get(n.id)
    if (!id) continue
    const label = String(n.label ?? "").replace(/"/g, "'")
    lines.push(`  ${id}["${label}"]`)
  }
  // Edges from parent → child
  for (const n of nodes) {
    if (n.parentId && idMap.has(n.parentId)) {
      lines.push(`  ${idMap.get(n.parentId)} --> ${idMap.get(n.id)}`)
    }
  }
  return mdMermaid(lines.join("\n"))
}

export function buildRoleTable(userRoles: any[] | undefined, adminRoles: any[] | undefined): string {
  const all = [
    ...(userRoles ?? []).map((r: any) => ({ ...r, _kind: "User" })),
    ...(adminRoles ?? []).map((r: any) => ({ ...r, _kind: "Admin" })),
  ]
  if (!all.length) return ""
  return mdTable(
    ["Role", "Type", "Description"],
    all.map((r: any) => [r.name, r._kind, r.description ?? "—"])
  )
}

// Risk register — rolls up risks from every phase.
export function buildRiskTable(phases: any[] | undefined): string {
  if (!phases?.length) return ""
  const rows: string[][] = []
  for (const ph of phases) {
    const risks = Array.isArray(ph.risks) ? ph.risks : []
    for (const r of risks) {
      const text = typeof r === "string" ? r : (r?.description ?? r?.text ?? JSON.stringify(r))
      rows.push([`Phase ${ph.phaseNumber}`, text])
    }
  }
  if (!rows.length) return ""
  return mdTable(["Phase", "Risk"], rows)
}

// Feature-by-phase progress chart — shows how many features land in each phase.
export function buildFeaturesByPhaseChart(phases: any[] | undefined, specs: any[] | undefined): string {
  if (!phases?.length || !specs?.length) return ""
  // The phase plan records which features each phase ships (featureRefs).
  // Specs have no phase field, so the old per-spec lookup always counted 0.
  const counts = phases.map((ph: any) => {
    const refs = Array.isArray(ph.featureRefs) ? ph.featureRefs.length : 0
    return { label: `P${ph.phaseNumber}: ${ph.name}`, value: refs }
  }).filter((r) => r.value > 0)
  if (!counts.length) return ""
  return mdChart({ type: "bar", title: "Features per Phase", data: counts })
}

// Competitor snapshot — only if research run has competitors.
export function buildCompetitorTable(competitors: any[] | undefined): string {
  if (!competitors?.length) return ""
  // Competitors found only by name (no strengths or weaknesses researched)
  // rendered as blank rows. List them once, honestly, under the table.
  const listy = (v: unknown) => (Array.isArray(v) ? v.length > 0 : !!v)
  const researched = competitors.filter((c: any) => listy(c.strengths) || listy(c.weaknesses))
  const namedOnly  = competitors.filter((c: any) => !listy(c.strengths) && !listy(c.weaknesses)).map((c: any) => c.name).filter(Boolean)
  if (!researched.length) return namedOnly.length ? `Also in the market (not yet researched): ${namedOnly.join(", ")}.` : ""
  const table = mdTable(
    ["Competitor", "Strengths", "Weaknesses", "Positioning"],
    researched.map((c: any) => [
      c.name ?? "—",
      Array.isArray(c.strengths) ? c.strengths.slice(0, 3).join("; ") : (c.strengths ?? "—"),
      Array.isArray(c.weaknesses) ? c.weaknesses.slice(0, 3).join("; ") : (c.weaknesses ?? "—"),
      c.positioning ?? c.segment ?? c.position ?? "—",
    ])
  )
  return namedOnly.length ? `${table}\n\nAlso in the market (not yet researched): ${namedOnly.join(", ")}.` : table
}

// Research insights table — gaps the product can fill.
export function buildInsightsTable(insights: any[] | undefined): string {
  if (!insights?.length) return ""
  return mdTable(
    ["Insight", "Implication"],
    insights.slice(0, 8).map((i: any) => [
      (i.title ?? i.insight ?? "—"),
      (i.implication ?? i.description ?? "—"),
    ])
  )
}

// Product overview at a glance — useful on business/investor/stakeholder docs.
export function buildProductSnapshot(p: any): string {
  const rows: (string | null)[][] = []
  if (p?.name) rows.push(["Product", p.name])
  if (p?.category) rows.push(["Category", p.category])
  if (p?.idea?.problemStatement) rows.push(["Problem", p.idea.problemStatement])
  if (p?.idea?.targetAudience) rows.push(["Target audience", p.idea.targetAudience])
  if (p?.idea?.businessModel) rows.push(["Business model", p.idea.businessModel])
  if (p?.idea?.techPrefs) rows.push(["Stack", p.idea.techPrefs])
  if (!rows.length) return ""
  return mdTable(["Attribute", "Detail"], rows as any)
}

// ── Chart builders (bar / donut / metrics / progress) ────────────────────────

// KPI metrics card row: role counts, feature counts, phase count, endpoint count.
export function buildProjectMetrics(p: any): string {
  const td = p?.technicalDesignVersions?.[0]
  const features = p?.featureSpecVersions?.[0]?.specs ?? []
  const phases = p?.phasePlanVersions?.[0]?.phases ?? []
  const arch = p?.architectureVersions?.[0]?.nodes ?? []
  const userRoles = p?.productDefinition?.userRoles ?? []
  const adminRoles = p?.productDefinition?.adminRoles ?? []
  const endpointCount = (td?.apiGroups ?? []).reduce((s: number, g: any) => s + (g.endpoints?.length ?? 0), 0)
  const dataModelCount = (td?.dataModels ?? []).length
  const serviceCount = (td?.services ?? []).length
  const moduleCount = arch.filter((n: any) => !n.parentId).length

  const data = [
    features.length && { label: "Features", value: features.length },
    phases.length && { label: "Phases", value: phases.length },
    moduleCount && { label: "Modules", value: moduleCount },
    endpointCount && { label: "API Endpoints", value: endpointCount },
    dataModelCount && { label: "Data Models", value: dataModelCount },
    serviceCount && { label: "Services", value: serviceCount },
    (userRoles.length + adminRoles.length) && { label: "User Roles", value: userRoles.length + adminRoles.length },
  ].filter(Boolean)
  if (data.length < 2) return ""
  return mdChart({ type: "metrics", title: "Project at a Glance", data: data.slice(0, 6) })
}

// Features by priority bar chart.
export function buildFeaturesByPriorityChart(specs: any[] | undefined): string {
  if (!specs?.length) return ""
  const counts = new Map<string, number>()
  for (const s of specs) {
    const pri = titleCase(s.priority) || "Medium"
    counts.set(pri, (counts.get(pri) ?? 0) + 1)
  }
  const order = ["Critical", "High", "Medium", "Low"]
  const data = Array.from(counts.entries())
    .sort((a, b) => order.indexOf(a[0]) - order.indexOf(b[0]))
    .map(([label, value]) => ({ label, value }))
  if (data.length < 2) return ""
  return mdChart({ type: "bar", title: "Features by Priority", data })
}

// Endpoints by HTTP method bar chart.
export function buildEndpointsByMethodChart(apiGroups: any[] | undefined): string {
  if (!apiGroups?.length) return ""
  const counts = new Map<string, number>()
  for (const g of apiGroups) {
    for (const e of (g.endpoints ?? [])) {
      const m = (e.method ?? "").toUpperCase()
      if (!m) continue
      counts.set(m, (counts.get(m) ?? 0) + 1)
    }
  }
  if (counts.size < 2) return ""
  const order = ["GET", "POST", "PUT", "PATCH", "DELETE"]
  const data = Array.from(counts.entries())
    .sort((a, b) => (order.indexOf(a[0]) - order.indexOf(b[0])))
    .map(([label, value]) => ({ label, value }))
  return mdChart({ type: "bar", title: "Endpoints by Method", data })
}

// Auth vs public endpoints donut.
export function buildEndpointsAuthDonut(apiGroups: any[] | undefined): string {
  if (!apiGroups?.length) return ""
  let authed = 0, total = 0
  for (const g of apiGroups) {
    for (const e of (g.endpoints ?? [])) {
      total++
      if (e.auth) authed++
    }
  }
  if (!total) return ""
  const pct = Math.round((authed / total) * 100)
  return mdChart({
    type: "donut",
    title: "Authenticated Endpoints",
    value: pct,
    label: `${authed} of ${total} endpoints require auth.`,
  })
}

// Phase durations bar chart (weeks per phase).
export function buildPhaseDurationChart(phases: any[] | undefined): string {
  if (!phases?.length) return ""
  const data = phases.map((ph: any) => ({
    label: `P${ph.phaseNumber}: ${ph.name}`.slice(0, 40),
    value: Number(ph.estimatedWeeks) || 0,
  })).filter((d) => d.value > 0)
  if (data.length < 2) return ""
  return mdChart({ type: "bar", title: "Weeks per Phase", data })
}

// Mitigation / phase readiness progress bars — a synthesized signal from
// phase milestones (ratio of milestones vs risks assumed "in flight").
export function buildPhaseProgressChart(phases: any[] | undefined): string {
  if (!phases?.length) return ""
  const data = phases.map((ph: any) => {
    const ms = Array.isArray(ph.milestones) ? ph.milestones.length : 0
    const rs = Array.isArray(ph.risks) ? ph.risks.length : 0
    // Heuristic readiness score: milestones defined minus half the risks, capped 10/90%.
    const pct = Math.max(10, Math.min(90, 30 + ms * 15 - rs * 10))
    return { label: `P${ph.phaseNumber}: ${ph.name}`.slice(0, 40), value: pct, note: `${ms} milestones · ${rs} risks` }
  })
  return mdChart({ type: "progress", title: "Phase Readiness (heuristic)", data })
}

// Features per module — donut share.
export function buildFeatureModuleDonut(specs: any[] | undefined): string {
  if (!specs?.length) return ""
  const counts = new Map<string, number>()
  for (const s of specs) {
    const key = String(s.module ?? "General")
    counts.set(key, (counts.get(key) ?? 0) + 1)
  }
  if (counts.size < 2) return ""
  // Donut shows single share; pick the biggest module's share.
  const entries = Array.from(counts.entries()).sort((a, b) => b[1] - a[1])
  const [topMod, topCount] = entries[0]
  const total = entries.reduce((s, e) => s + e[1], 0)
  const pct = Math.round((topCount / total) * 100)
  return mdChart({
    type: "donut",
    title: "Feature Distribution",
    value: pct,
    label: `${topMod} carries ${pct}% (${topCount}/${total}) of features. ${entries.length - 1} other module${entries.length > 2 ? "s" : ""} share the rest.`,
  })
}

// ── Mermaid builders ──────────────────────────────────────────────────────────

// ER diagram for data models + relations.
export function buildDataModelERDiagram(dataModels: any[] | undefined): string {
  if (!dataModels?.length) return ""
  const lines: string[] = ["erDiagram"]
  for (const m of dataModels) {
    const safeName = String(m.name ?? "Entity").replace(/[^A-Za-z0-9]/g, "")
    const fieldsSrc = Array.isArray(m.fields) ? m.fields.slice(0, 6)
      : typeof m.fields === "object" && m.fields
        ? Object.entries(m.fields).slice(0, 6).map(([k, v]) => ({ name: k, type: typeof v === "string" ? v : "string" }))
        : []
    lines.push(`  ${safeName} {`)
    for (const f of fieldsSrc) {
      const name = typeof f === "string" ? f : (f.name ?? "field")
      const type = typeof f === "object" && f?.type ? String(f.type) : "string"
      lines.push(`    ${String(type).replace(/[^A-Za-z0-9_]/g, "")} ${String(name).replace(/[^A-Za-z0-9_]/g, "")}`)
    }
    lines.push(`  }`)
  }
  // Relations — best effort
  for (const m of dataModels) {
    const rels = Array.isArray(m.relations) ? m.relations : []
    const from = String(m.name ?? "").replace(/[^A-Za-z0-9]/g, "")
    for (const r of rels) {
      const to = typeof r === "string" ? r : (r?.to ?? r?.name ?? "")
      if (!to) continue
      const toSafe = String(to).replace(/[^A-Za-z0-9]/g, "")
      if (!dataModels.some((x: any) => String(x.name).replace(/[^A-Za-z0-9]/g, "") === toSafe)) continue
      lines.push(`  ${from} ||--o{ ${toSafe} : "${(typeof r === "object" && r?.kind) ? r.kind : "relates"}"`)
    }
  }
  if (lines.length < 3) return ""
  return mdMermaid(lines.join("\n"))
}

// Sequence diagram for a typical authenticated API request.
export function buildApiSequenceDiagram(): string {
  return mdMermaid([
    "sequenceDiagram",
    "  participant Client",
    "  participant API as API Route",
    "  participant Auth as Auth Guard",
    "  participant DB as Database",
    "  Client->>API: Request + Bearer token",
    "  API->>Auth: Verify token",
    "  Auth-->>API: User + role",
    "  API->>API: Validate body schema",
    "  API->>DB: Scoped query",
    "  DB-->>API: Result",
    "  API-->>Client: JSON response",
  ].join("\n"))
}

// Service class diagram: each service with responsibilities.
export function buildServiceClassDiagram(services: any[] | undefined): string {
  if (!services?.length) return ""
  const lines: string[] = ["classDiagram"]
  for (const s of services) {
    const name = String(s.name ?? "Service").replace(/[^A-Za-z0-9]/g, "")
    lines.push(`  class ${name} {`)
    if (s.responsibility) lines.push(`    +${String(s.responsibility).slice(0, 50).replace(/[^\w\s]/g, "")}`)
    const deps = Array.isArray(s.dependencies) ? s.dependencies.slice(0, 3) : []
    for (const d of deps) {
      lines.push(`    +depends ${String(d).replace(/[^A-Za-z0-9_]/g, "")}`)
    }
    lines.push(`  }`)
  }
  // Draw dependency edges
  for (const s of services) {
    const from = String(s.name ?? "").replace(/[^A-Za-z0-9]/g, "")
    const deps = Array.isArray(s.dependencies) ? s.dependencies : []
    for (const d of deps) {
      const toSafe = String(d).replace(/[^A-Za-z0-9]/g, "")
      if (!services.some((x: any) => String(x.name).replace(/[^A-Za-z0-9]/g, "") === toSafe)) continue
      lines.push(`  ${from} --> ${toSafe}`)
    }
  }
  return mdMermaid(lines.join("\n"))
}

// ═══════════════════════════════════════════════════════════════════════════
// NEW BUILDERS — critical-additions batch
// Every one of these is either (a) computed from existing DB data or (b) a
// fixed industry-standard template. Zero AI tokens to produce.
// ═══════════════════════════════════════════════════════════════════════════

// ── PRD helpers ────────────────────────────────────────────────────────────

// As-a/I-want/So-that table from features × user roles.
export function buildUserStoriesTable(specs: any[] | undefined, userRoles: any[] | undefined): string {
  if (!specs?.length) return ""
  // One story per MVP spec, from its own actor and purpose. This used to read
  // `s.description` — a field FeatureSpec does not have — so every row fell
  // back to "I can <title> efficiently", with the first role as every actor.
  const fallbackRole = userRoles?.[0]?.name ?? "user"
  const rows = specs
    .sort((a: any, b: any) => Number(a.scope === "later" || a.scope === "deferred") - Number(b.scope === "later" || b.scope === "deferred"))
    .slice(0, 40)
    .map((s: any) => {
      const why = firstSentence(s.purpose)
      if (!why) return null
      const title = String(s.title ?? "").replace(/^(The |A |An )/i, "")
      return [s.actor || fallbackRole, title.charAt(0).toLowerCase() + title.slice(1), why]
    })
    .filter((r): r is string[] => !!r)
  if (!rows.length) return ""
  return mdTable(["As a", "I want to", "So that"], rows)
}

// Success metrics with targets — pulls from productDefinition.successMetrics if
// available, else synthesizes defensible SaaS defaults.
export function buildSuccessMetricsTable(successMetrics: any): string {
  let rows: (string | null)[][] = []
  if (Array.isArray(successMetrics) && successMetrics.length) {
    rows = successMetrics.slice(0, 8).map((m: any) => {
      if (typeof m === "string") return [m, "[TBD]", "[TBD]", "Weekly"]
      return [m.name ?? m.metric ?? "—", m.target ?? "[TBD]", m.kpi ?? m.indicator ?? "[TBD]", m.cadence ?? "Weekly"]
    })
  } else {
    rows = [
      ["Weekly Active Users", "[TBD — founder target]", "Unique users / week", "Weekly"],
      ["Activation rate", "≥ 40%", "% reaching first core action in 7 days", "Weekly"],
      ["W4 retention", "≥ 25%", "% of new users active in week 4", "Monthly"],
      ["NPS", "≥ 40", "User survey score", "Quarterly"],
    ]
  }
  return mdTable(["Goal", "Target", "KPI", "Cadence"], rows as any)
}

// Open questions scaffolding for PRD — no AI, uses templated unknowns.
export function buildOpenQuestionsTable(): string {
  return mdTable(
    ["Area", "Question", "Needed by", "Owner"],
    [
      ["Pricing", "Final tier prices + free-trial length?", "Before launch", "Founder"],
      ["Auth", "SSO / social login providers to support at launch?", "Before implementation", "Tech Lead"],
      ["Compliance", "GDPR / SOC2 timeline?", "Before enterprise sales", "Founder"],
      ["Branding", "Final product name + domain confirmed?", "Before marketing site", "Founder"],
      ["Metrics", "Who owns product analytics dashboard?", "Before launch", "[TBD]"],
    ]
  )
}

// ── API helpers ────────────────────────────────────────────────────────────

export const TEMPLATE_API_VERSIONING = `**Versioning Policy:** Semantic-versioned URL prefix (\`/v1/…\`). Breaking changes ship as \`/v2/…\`; \`/v1/\` remains live for a minimum of 12 months after deprecation notice.

**What counts as breaking:**
- Renaming, removing, or changing the type of a response field.
- Tightening a previously-accepted request body.
- Removing an endpoint.
- Moving authentication requirements from optional to required.

**What is NOT breaking (safe in \`v1\`):**
- Adding new optional request fields.
- Adding new response fields (clients must ignore unknown fields).
- Adding new endpoints.
- Adding new enum values (clients must tolerate unknown values).

**Deprecation:** 90-day notice via the \`Sunset\` HTTP header + changelog entry + email to active API users.`

export const TEMPLATE_API_IDEMPOTENCY = `**Idempotency keys** protect POST endpoints from duplicate operations on retries.

- Send an \`Idempotency-Key: <uuid>\` header with every POST that creates, charges, or sends.
- The server caches the full response for 24 hours; re-sending the same key returns the cached response without re-running the operation.
- Use a fresh UUID per logical request, not per retry.

\`\`\`bash
curl -X POST https://api.example.com/v1/orders \\
  -H "Authorization: Bearer $TOKEN" \\
  -H "Idempotency-Key: $(uuidgen)" \\
  -H "Content-Type: application/json" \\
  -d '{"amount": 1200, "currency": "usd"}'
\`\`\``

export const TEMPLATE_API_PAGINATION = `**Pagination:** All list endpoints use **cursor pagination**. Never rely on page numbers — they drift under concurrent writes.

**Request:**
\`\`\`
GET /v1/things?limit=50&cursor=<next_cursor>
\`\`\`

**Response:**
\`\`\`json
{
  "data": [ /* items */ ],
  "has_more": true,
  "next_cursor": "eyJpZCI6ImFiYzEyMyJ9"
}
\`\`\`

- \`limit\` max: 100 (default 25).
- Pass \`next_cursor\` from the previous response to continue.
- When \`has_more\` is \`false\`, stop.`

export const TEMPLATE_API_SANDBOX = `**Test environment:** \`https://sandbox.api.example.com\`

- Test keys start with \`sk_test_\`. Live keys start with \`sk_live_\`.
- Sandbox data is reset every 7 days.
- Rate limits in sandbox are 10× higher to support load testing.
- No real money or email is sent from sandbox.`

export const TEMPLATE_API_CHANGELOG = `All user-visible API changes land here. Follow [Semantic Versioning](https://semver.org).

### Unreleased
- _(Nothing yet)_

### v1.0.0 — Initial release
- All endpoints documented above.
- Cursor pagination on all list endpoints.
- Idempotency keys accepted on POST endpoints.`

// SDK usage examples per endpoint — rendered into one combined table.
export function buildSdkSamplesBlock(apiGroups: any[] | undefined): string {
  if (!apiGroups?.length) return ""
  const chosen: any[] = []
  for (const g of apiGroups) {
    const e = (g.endpoints ?? [])[0]
    if (e) chosen.push({ ...e, group: g.name })
    if (chosen.length >= 3) break
  }
  if (!chosen.length) return ""
  const blocks = chosen.map((e) => {
    const path = String(e.path).replace(/^\//, "")
    const curl = `curl -X ${e.method} https://api.example.com/v1/${path} \\\n  -H "Authorization: Bearer $TOKEN" \\\n  -H "Content-Type: application/json"`
    const js = `import { api } from "./client"\nconst res = await api.${e.method.toLowerCase()}("/${path}", { /* body */ })`
    const py = `import requests\nr = requests.${e.method.toLowerCase()}(\n  "https://api.example.com/v1/${path}",\n  headers={"Authorization": f"Bearer {TOKEN}"},\n)`
    return `**\`${e.method} ${e.path}\`** _(${e.group})_\n\n\`\`\`bash\n${curl}\n\`\`\`\n\n\`\`\`js\n${js}\n\`\`\`\n\n\`\`\`python\n${py}\n\`\`\``
  })
  return blocks.join("\n\n---\n\n")
}

// ── Technical Spec helpers ────────────────────────────────────────────────

export const TEMPLATE_OBSERVABILITY = `### Logging
- Structured JSON logs (\`timestamp\`, \`level\`, \`route\`, \`userId\`, \`requestId\`, \`durationMs\`, \`message\`).
- Log at: request start, service-boundary calls, errors, warnings.
- Sensitive values (tokens, PII) redacted at the logger layer.

### Metrics
- Request rate, error rate, P50/P95/P99 latency per route.
- DB query duration, queue depth per worker.
- Custom business metrics (signups/hour, activations/day).

### Tracing
- OpenTelemetry instrumentation on every service-to-service call.
- Sampling: 100% in staging, 10% in production, 100% on error.

### Alerting
- Error rate > 1% for 5 minutes → page on-call.
- P95 latency > 2× baseline for 10 minutes → warning.
- Queue depth growing for > 30 minutes → warning.`

export const TEMPLATE_TESTING_STRATEGY = mdTable(
  ["Layer", "Coverage goal", "Scope", "Runs"],
  [
    ["Unit", "≥ 80%", "Pure functions, reducers, validators", "Every commit"],
    ["Integration", "≥ 60%", "API routes with real DB (test schema)", "Every PR"],
    ["Component", "Critical paths", "React components with mocked network", "Every PR"],
    ["E2E", "Top 5 user journeys", "Playwright, real browser, seeded DB", "Pre-deploy"],
    ["Load", "Weekly", "Traffic profile matching P95 production", "Scheduled"],
  ]
)

export const TEMPLATE_DISASTER_RECOVERY = mdTable(
  ["Scenario", "RPO (data loss)", "RTO (downtime)", "Recovery path"],
  [
    ["Single-AZ outage", "0", "< 5 min", "Auto-failover to secondary AZ"],
    ["Region outage", "< 1 hr", "< 4 hr", "Restore from cross-region backup"],
    ["Accidental data delete", "< 15 min", "< 30 min", "Point-in-time restore"],
    ["Complete DB corruption", "< 1 hr", "< 6 hr", "Restore from hourly snapshot"],
    ["Compromised credentials", "0", "< 15 min", "Rotate keys + revoke sessions"],
  ]
)

export function buildPerformanceBudgetTable(apiGroups: any[] | undefined): string {
  if (!apiGroups?.length) {
    return mdTable(
      ["Route class", "P50", "P95", "P99", "RPS target"],
      [
        ["Read (single)", "50 ms", "150 ms", "400 ms", "500/s"],
        ["Read (list)", "100 ms", "300 ms", "800 ms", "200/s"],
        ["Write", "150 ms", "400 ms", "1000 ms", "100/s"],
        ["Search", "200 ms", "600 ms", "1500 ms", "50/s"],
      ]
    )
  }
  const rows: string[][] = []
  for (const g of apiGroups) {
    const endpoints = g.endpoints ?? []
    if (!endpoints.length) continue
    rows.push([g.name, "100 ms", "300 ms", "800 ms", "100/s"])
  }
  if (!rows.length) return ""
  return mdTable(["API Group", "P50", "P95", "P99", "RPS target"], rows)
}

export const TEMPLATE_COST_MODEL = mdTable(
  ["Tier (MRR)", "Est. infra cost / month", "Gross margin", "Bottleneck"],
  [
    ["0–$1k (0–200 users)", "$50", "~95%", "None — free tier DB"],
    ["$1k–$10k (200–2k users)", "$200", "~98%", "Transactional email"],
    ["$10k–$50k (2k–10k users)", "$900", "~98%", "DB reads, CDN egress"],
    ["$50k+ (10k+ users)", "$3.5k+", "~93%", "DB writes, AI inference"],
  ]
) + `\n\n> Assumes managed Postgres + a single worker tier + CDN. Re-check if analytics or AI inference becomes core.`

// ── Architecture helpers ─────────────────────────────────────────────────

export function buildC4ContextDiagram(p: any): string {
  const name = p?.name ?? "Product"
  const lines = [
    "flowchart LR",
    `  User([Customer]):::person --> Sys`,
    `  Admin([Admin / Ops]):::person --> Sys`,
    `  Sys[${String(name).replace(/[[\]]/g, "")}]:::system`,
    `  Sys --> DB[(Postgres)]:::ext`,
    `  Sys --> Auth[Auth Provider]:::ext`,
    `  Sys --> Mail[Email / Notifications]:::ext`,
    `  Sys --> Pay[Payments]:::ext`,
    `  classDef person fill:#fff7ed,stroke:#FF7A00,stroke-width:2px`,
    `  classDef system fill:#FF7A0015,stroke:#FF7A00,stroke-width:2px`,
    `  classDef ext    fill:#f3f4f6,stroke:#9ca3af`,
  ]
  return mdMermaid(lines.join("\n"))
}

export function buildC4ContainerDiagram(arch: any, td: any): string {
  const modules = (arch?.nodes ?? []).filter((n: any) => !n.parentId)
  if (!modules.length) return ""
  const lines: string[] = ["flowchart TB"]
  lines.push(`  Web[Web App]:::app`)
  lines.push(`  API[API Layer]:::app`)
  lines.push(`  Web -->|HTTPS| API`)
  const safeId = (lbl: string, i: number) => `M${i}_${lbl.replace(/[^a-zA-Z0-9]/g, "").slice(0, 10)}`
  modules.forEach((m: any, i: number) => {
    const id = safeId(m.label, i)
    lines.push(`  API --> ${id}[${m.label}]:::svc`)
  })
  lines.push(`  API --> DB[(Postgres)]:::store`)
  const jobs = td?.jobs ?? []
  if (jobs.length) lines.push(`  API --> Q[[Job Queue]]:::queue`)
  lines.push(`  classDef app    fill:#FF7A0015,stroke:#FF7A00`)
  lines.push(`  classDef svc    fill:#eff6ff,stroke:#3b82f6`)
  lines.push(`  classDef store  fill:#f0fdf4,stroke:#22c55e`)
  lines.push(`  classDef queue  fill:#fef3c7,stroke:#f59e0b`)
  return mdMermaid(lines.join("\n"))
}

export const TEMPLATE_QUALITY_ATTRIBUTES = mdTable(
  ["Attribute", "Target", "How we measure", "Owner"],
  [
    ["Availability", "99.9% monthly uptime", "Synthetic ping from 3 regions", "Platform"],
    ["Latency", "P95 < 300 ms API", "Traces sampled in prod", "Platform"],
    ["Scalability", "10× current RPS without code change", "Quarterly load test", "Platform"],
    ["Security", "Zero criticals in audit", "Annual pentest + weekly scans", "Security"],
    ["Maintainability", "≤ 2 days onboarding", "New-hire ramp survey", "Tech Lead"],
    ["Recoverability", "RPO 15 min, RTO 1 hr", "Quarterly DR drill", "Platform"],
  ]
)

// ── Features / Permissions helpers ──────────────────────────────────────

export function buildPermissionsMatrix(userRoles: any[] | undefined, adminRoles: any[] | undefined, specs: any[] | undefined): string {
  const roles = [
    ...(userRoles ?? []).map((r: any) => r.name),
    ...(adminRoles ?? []).map((r: any) => r.name),
  ].filter(Boolean).slice(0, 5)
  if (!roles.length || !specs?.length) return ""
  const headers = ["Feature", ...roles]
  const rows = specs.slice(0, 15).map((s: any) => {
    const row: string[] = [s.title]
    for (const r of roles) {
      // Default heuristic: admins have full access, first user role has access
      // to non-admin features. Users flag as "[TBD]" for nuance.
      const isAdmin = (adminRoles ?? []).some((a: any) => a.name === r)
      row.push(isAdmin ? "✓ full" : r === roles[0] ? "✓ read/write" : "read-only")
    }
    return row
  })
  return mdTable(headers, rows)
}

export function buildAnalyticsEventsTable(specs: any[] | undefined): string {
  if (!specs?.length) return ""
  const rows = specs.slice(0, 12).map((s: any) => {
    const evt = String(s.title).toLowerCase().replace(/\s+/g, "_").replace(/[^a-z0-9_]/g, "")
    return [s.title, `${evt}_viewed`, `${evt}_started`, `${evt}_completed`]
  })
  return mdTable(["Feature", "View event", "Start event", "Completion event"], rows)
}

// ── Handoff helpers ──────────────────────────────────────────────────────

export const TEMPLATE_ONCALL_RUNBOOK = `### Top incident types & first-10-minute playbook

**1. API returning 5xx > 1%**
\`\`\`
- Check Sentry for top error → deploy rollback if tied to the last release.
- Check database CPU + connection count. If DB saturated, scale up read replica.
- If unclear cause, enable feature flag KILL_BG_JOBS and see if errors subside.
\`\`\`

**2. Latency P95 > 2× baseline**
\`\`\`
- Check slow-query log for new > 500ms queries.
- Check job queue depth — stuck workers hold DB connections.
- If > 10 min, scale web pool 2× and page @tech-lead.
\`\`\`

**3. Signup / checkout failing**
\`\`\`
- Check email provider status page.
- Check Stripe webhook failures in Dashboard → Developers → Events.
- Flip to fallback copy + send broadcast.
\`\`\`

**4. Background jobs stuck**
\`\`\`
- Check queue lag metric. If > 10 min behind, restart worker pool.
- Check job handler exceptions in Sentry.
- Drain dead-letter queue with /ops/drain if safe.
\`\`\`

**5. Auth flow broken for all users**
\`\`\`
- Check identity provider status.
- Confirm JWT signing secret didn't rotate unexpectedly.
- Fall back to magic-link-only auth via admin flag.
\`\`\``

export const TEMPLATE_RELEASE_PROCESS = `### Deploy
1. \`main\` branch deploys to production automatically on green CI.
2. Staging mirrors \`main\` for 15 min before production promotes.
3. Production deploy is a rolling update — no downtime.
4. Smoke-test the 5 critical paths post-deploy (docs/handoff lists them).

### Rollback
- **Immediate:** \`git revert <sha>\` on main + push. New deploy takes ~4 min.
- **Faster:** platform's "Roll back" button reverts to previous Docker image in ~90s.
- **Data-level:** if a migration broke things, restore DB from most recent hourly snapshot (< 1 hr RPO).`

export function buildContactMatrix(arch: any): string {
  const roots = (arch?.nodes ?? []).filter((n: any) => !n.parentId)
  if (!roots.length) return ""
  return mdTable(
    ["Subsystem", "Owner", "Backup", "Slack channel"],
    roots.map((m: any) => [m.label, "[Founder]", "[TBD]", `#${m.label.toLowerCase().replace(/\s+/g, "-")}`])
  )
}

export function buildQuickWinsTable(specs: any[] | undefined, phases: any[] | undefined): string {
  const wins: string[][] = []
  if (phases?.[0]?.milestones?.length) {
    for (const m of phases[0].milestones.slice(0, 3)) {
      wins.push([String(m), "Phase 1", "[TBD]"])
    }
  }
  const smallFeatures = (specs ?? []).filter((s: any) => ["Low", "low"].includes(s.priority)).slice(0, 3)
  for (const f of smallFeatures) {
    wins.push([`Ship ${f.title}`, f.module ?? "—", "[TBD]"])
  }
  if (!wins.length) return ""
  return mdTable(["First 2-week ticket", "Area", "Est. effort"], wins)
}

// ── Developer helpers ────────────────────────────────────────────────────

export const TEMPLATE_ERROR_PATTERN = `### Error shape (server → client)
\`\`\`json
{
  "error": {
    "code":     "VALIDATION_FAILED",
    "message":  "Human-readable summary",
    "fields":   [{ "field": "email", "message": "Invalid format" }],
    "requestId":"req_7f3c…"
  }
}
\`\`\`

### Error taxonomy
| Prefix | Meaning | Example |
| --- | --- | --- |
| \`AUTH_*\`      | Auth / session | \`AUTH_REQUIRED\`, \`AUTH_EXPIRED\` |
| \`FORBIDDEN_*\` | Authorised but blocked | \`FORBIDDEN_ROLE\`, \`FORBIDDEN_PLAN\` |
| \`VALIDATION_*\`| Bad input | \`VALIDATION_FAILED\` |
| \`NOT_FOUND\`   | Missing resource | — |
| \`CONFLICT_*\`  | State conflict | \`CONFLICT_DUPLICATE\` |
| \`RATE_LIMITED\`| Throttled | — |
| \`INTERNAL_*\`  | Server bug | \`INTERNAL_UNEXPECTED\` |

### Logging
Every handler must wrap its top-level try/catch with:
\`\`\`ts
try { /* handler */ }
catch (err) {
  log.error({ err, route, userId, requestId }, "handler failed")
  return errorResponse(err)
}
\`\`\``

export const TEMPLATE_FEATURE_FLAGS = `Flags live in \`src/lib/flags.ts\`. Read-only at the boundary, never mid-loop.

\`\`\`ts
const allow = await flags.isEnabled("new_checkout", { userId, workspaceId })
if (!allow) return legacyCheckout()
\`\`\`

- Launch new features behind a flag. Default **off**.
- Roll out in this order: internal (1 day) → 5% beta → 50% → 100%.
- Remove the flag + the old code path within 30 days of 100% rollout.`

export const TEMPLATE_PR_CHECKLIST = `- [ ] Tests added / updated; all existing tests still pass
- [ ] No new TypeScript \`any\` unless documented
- [ ] No \`console.log\` / debugger statements left
- [ ] API changes are backwards-compatible, or a migration is included
- [ ] DB migration is safe to run on production (no destructive column drops without a follow-up)
- [ ] No secrets or customer data in fixtures
- [ ] Docs / prompts updated if public surface changed
- [ ] Error paths return proper JSON errors (not HTML)
- [ ] Observability: new routes emit logs + metrics
- [ ] Reviewer can run locally with only \`README\` instructions`

// ── Onboarding helpers ───────────────────────────────────────────────────

export function buildQuickstart(p: any, specs: any[] | undefined): string {
  const coreFeature = specs?.[0]?.title ?? "the first core action"
  return `### Your 60-second path to value

1. **Sign up** with email + password (no credit card).
2. **Create your first project** (one click on the dashboard).
3. **${coreFeature}** — this is where ${p?.name ?? "the product"} earns its keep. You should see output within 15 seconds.

If anything here takes longer than 60 seconds, it's a bug — tell us.`
}

export function buildUseCaseRecipes(specs: any[] | undefined): string {
  if (!specs?.length) return ""
  const picks = specs.slice(0, 3)
  return picks.map((s: any, i: number) => (
    `**Recipe ${i + 1} — ${s.title}**
1. Open ${s.module ?? "the main dashboard"}.
2. Click *${s.title}* in the sidebar.
3. Fill in the required fields (marked with \`*\`).
4. Save — you'll see the result in the activity feed within a few seconds.
5. Iterate: re-open the item from history and tweak.`
  )).join("\n\n---\n\n")
}

export const TEMPLATE_TROUBLESHOOTING = mdTable(
  ["Symptom", "Likely cause", "Fix"],
  [
    ["Cannot log in", "Wrong password / locked account", "Reset password from the login page."],
    ["Email not arriving", "Domain blocking transactional mail", "Check spam; add noreply@<your-domain> to safe senders."],
    ["Page shows blank / loading forever", "Old cached JS", "Hard refresh (⇧⌘R) or clear site data."],
    ["'Permission denied' on a feature", "Plan or role limitation", "Check plan tier; ask an admin to upgrade role."],
    ["Action seems to hang", "Background job queued", "Check the activity feed; most jobs complete in < 30s."],
  ]
)

// ── Roadmap helpers ──────────────────────────────────────────────────────

export function buildVisionBlock(p: any): string {
  const v = p?.productDefinition?.vision
  if (!v) return ""
  return `> **Vision** — ${v}`
}

export function buildThemesTable(p: any): string {
  const nonGoals = p?.productDefinition?.nonGoals
  if (!Array.isArray(nonGoals) || !nonGoals.length) return ""
  return mdTable(
    ["Theme", "In scope", "Out of scope (this year)"],
    nonGoals.slice(0, 5).map((ng: any, i: number) => [
      `Focus ${i + 1}`,
      "[see phases above]",
      typeof ng === "string" ? ng : (ng.name ?? ng.label ?? "—"),
    ])
  )
}

export const TEMPLATE_RELEASE_CADENCE = `- **Weekly:** bug fixes, copy changes, small UX polish ship on Thursdays.
- **Monthly:** feature releases with a changelog entry on the first Tuesday of each month.
- **Quarterly:** strategic roadmap review — themes can shift based on data, revenue, and customer feedback.
- **Feedback loop:** every roadmap item links to the customer requests, support tickets, and analytics that informed it. Items with < 3 signals get deprioritised.`

// ── User Research helpers ────────────────────────────────────────────────

export const TEMPLATE_RESEARCH_METHODOLOGY = `| Method | Count | Duration | Recruited via |
| --- | --- | --- | --- |
| 1-on-1 interviews | [TBD — 8–12 recommended] | 30–45 min | User Interviews / referrals |
| Online survey | [TBD — 50+ responses] | 5–7 min | Email list + in-app banner |
| Usability tests | [TBD — 5–8] | 45 min | Recruited from waitlist |
| Analytics review | Funnel + retention | Rolling | Product analytics (Mixpanel/PostHog) |

Interviews were semi-structured with a fixed 5-question spine + follow-ups. Notes coded in Dovetail; top themes surface in the next section.`

export function buildJTBDFramework(specs: any[] | undefined): string {
  if (!specs?.length) return ""
  const rows = specs.slice(0, 6).map((s: any) => [
    `When I need to ${String(s.title).toLowerCase()}`,
    `help me ${firstSentence(s.purpose, 60) || "do it faster"}`,
    "so I can get back to higher-value work",
  ])
  return mdTable(["Situation", "Motivation (Job)", "Outcome"], rows)
}

// ── Business / Investor / Pitch helpers ────────────────────────────────

export function buildWhyNowBlock(p: any): string {
  const a = p?.analysisRuns?.[0]
  const maturity = a?.tam?.marketMaturity
  const signal = a?.tam?.growthSignal
  if (!maturity && !signal) return ""
  return [
    `- **Market maturity:** ${maturity ?? "[TBD]"}`,
    `- **Growth signal:** ${signal ?? "[TBD]"}`,
    `- **Why this window matters:** the gap between (a) cheap infra / new platforms and (b) incumbent legacy is widest right now — later entrants pay incumbent-level CAC.`,
  ].join("\n")
}

export function buildMoatBlock(p: any): string {
  const diffs = p?.productDefinition?.differentiators
  if (!Array.isArray(diffs) || !diffs.length) return ""
  return mdTable(
    ["Moat", "How it compounds"],
    diffs.slice(0, 5).map((d: any) => {
      const label = typeof d === "string" ? d : (d.name ?? d.label ?? "—")
      return [label, "Every new user / feature deepens the gap vs. competitors."]
    })
  )
}

export const TEMPLATE_ASK = `> **The Ask** — _please fill in before sending to investors_
>
> - Raise amount: **[$ TBD]**
> - Round: **[Seed / Series A / TBD]**
> - Use of funds: see table below
> - Runway this buys: **[TBD months]**
> - Milestones to next round: see bottom of this doc`

export const TEMPLATE_USE_OF_FUNDS = mdTable(
  ["Bucket", "% of round", "Rationale"],
  [
    ["Engineering hires", "[45%]", "2 senior engineers + 1 designer to unlock phase 2 features"],
    ["Go-to-market", "[30%]", "Paid acquisition tests + content + launch events"],
    ["Infra & tools", "[10%]", "Hosting, analytics, SOC2 prep"],
    ["Legal & ops", "[5%]", "Entity, IP, compliance"],
    ["Buffer", "[10%]", "Unplanned — 12-month runway floor"],
  ]
) + `\n\n> Percentages are placeholders — align with the raise amount and update before sharing.`

export function buildMilestonesToNextRound(phases: any[] | undefined): string {
  if (!phases?.length) return ""
  return mdTable(
    ["Milestone", "Target timing", "Signal to investors"],
    phases.slice(0, 5).map((ph: any) => [
      ph.name,
      `${ph.estimatedWeeks ?? "—"} weeks`,
      Array.isArray(ph.milestones) ? ph.milestones[0] ?? "[TBD]" : "[TBD]",
    ])
  )
}

export const TEMPLATE_FOUNDER_BIOS = `> _Fill in for every founder — investors read this first._
>
> **[Founder Name]** — [Role]
> - [Prior company / role]
> - [One standout achievement with a number]
> - [Why you're the right person to solve this problem]
>
> **[Co-founder Name]** — [Role]
> - [Prior company / role]
> - [One standout achievement]
> - [Complementary expertise]`

export const TEMPLATE_COMPANY_LEGAL = `> _Replace placeholders before sharing externally._
>
> - **Entity:** [Delaware C-Corp / LLC / Ltd]
> - **Domicile:** [State / country]
> - **Founded:** [Month YYYY]
> - **Founders' equity split:** [X% / Y%]
> - **ESOP pool:** [10–15% typical]
> - **Existing raise:** [$ TBD — friends & family / pre-seed]
> - **Outside counsel:** [Firm — or "TBD, shortlisted"]`

export const TEMPLATE_EXIT_STRATEGY = `Three credible paths — we'll optimise for whichever looks strongest at each stage.

**1. Strategic acquisition (years 3–5)** — natural buyers include [larger SaaS players in the category]. At ARR of ~$5M+ with strong retention, acquisition at 6–10× ARR is the median outcome for this category.

**2. Independent / sustainable** — profitable by year 3, founders retain control, dividends or secondary instead of exit. Works if the market is durable and CAC stays healthy.

**3. IPO (years 7+)** — only viable if we cross ~$100M ARR with > 30% growth. Long path but keeps optionality open.

We're optimising the business for #1 and #2 — #3 is a stretch outcome, not a plan.`

// ── Competitive helpers ──────────────────────────────────────────────────

export function buildFeatureVsCompetitorsMatrix(features: any[] | undefined, competitors: any[] | undefined): string {
  if (!features?.length || !competitors?.length) return ""
  const comps = competitors.slice(0, 3)
  const headers = ["Feature", "Us", ...comps.map((c: any) => c.name ?? "Competitor")]
  const rows = features.slice(0, 10).map((f: any) => {
    const row: string[] = [f.title, "✓"]
    for (const _ of comps) row.push("[?]")
    return row
  })
  return mdTable(headers, rows)
}

export function buildCompetitivePricingTable(competitors: any[] | undefined): string {
  if (!competitors?.length) return ""
  const rows = competitors.slice(0, 5).map((c: any) => {
    const price = c.pricing ?? c.price ?? c.startingPrice ?? "[TBD]"
    return [c.name ?? "—", String(price), c.targetSegment ?? c.segment ?? "—"]
  })
  return mdTable(["Competitor", "Starting price", "Target segment"], rows)
}

export const TEMPLATE_WIN_LOSS = mdTable(
  ["Outcome", "Typical reason", "Our response"],
  [
    ["Win — price sensitive", "Competitor cheaper but weaker on [X]", "Lead with ROI, not price. Offer annual discount."],
    ["Win — power user", "They care about [unique capability]", "Highlight that capability in first demo minute."],
    ["Loss — enterprise", "SOC2 not ready / SSO missing", "Track on roadmap; offer early-access beta on compliance."],
    ["Loss — incumbency", "Already on a long contract", "Stay warm; re-engage at renewal window."],
    ["Loss — didn't understand", "Positioning unclear", "Tighten homepage + discovery call script."],
  ]
)

// ── Pricing helpers ──────────────────────────────────────────────────────

export const TEMPLATE_WTP_SIGNALS = `| Signal | What it tells us | Our current read |
| --- | --- | --- |
| Pricing A/B in sandbox | Conversion delta between price points | [TBD — run in next 2 weeks] |
| Willingness-to-pay survey | Max acceptable / bargain / too-cheap (Van Westendorp) | [TBD] |
| Comparable competitor prices | Ceiling anchor | see competitive pricing table |
| Expansion revenue signals | Do customers ask for "more" tier? | [TBD — tag in support] |
| Churn reasons "too expensive" | Floor signal | Track in exit survey |`

export const TEMPLATE_DISCOUNT_POLICY = `- **Annual commit:** 15% off the monthly rate (quoted as 2 months free).
- **Non-profits / education:** 30% off with domain verification.
- **Paid pilot → production:** pilot fee credited toward first year.
- **No coupons in marketing.** All discounts are negotiated deal-by-deal and logged.`

export const TEMPLATE_ENTERPRISE_PATH = `Enterprise pricing kicks in above [50] seats or when any of the following is required:
- Custom SSO (SAML / OIDC)
- Dedicated support SLA
- DPA / BAA / custom MSA
- Deployment in customer's VPC

**Process:** sales-assisted; starting price [\$X/seat/month] with volume tiers. Plan for 2–6 week sales cycles at this level.`

// ── Revenue helpers ──────────────────────────────────────────────────────

export const TEMPLATE_SCENARIO_SENSITIVITY = mdTable(
  ["Scenario", "Y1 MRR (end)", "Y2 MRR (end)", "Y3 MRR (end)", "Assumptions"],
  [
    ["Conservative", "$15k", "$60k", "$200k", "1% conversion, $49 ARPU, 5% monthly churn"],
    ["Base", "$30k", "$150k", "$600k", "2% conversion, $59 ARPU, 3% monthly churn"],
    ["Stretch", "$60k", "$350k", "$1.4M", "3% conversion, $79 ARPU, 2% monthly churn"],
  ]
) + `\n\n> All three rest on the same funnel shape — only conversion, ARPU, and churn move. Monthly dashboard compares actuals against base.`

export const TEMPLATE_COHORT_RETENTION = `| Month since signup | Expected retention (base case) |
| --- | --- |
| Month 1 | 75% |
| Month 3 | 55% |
| Month 6 | 42% |
| Month 12 | 32% |

> SaaS benchmark for SMB is 30–40% at month 12. We'll track cohorts weekly and intervene early if any cohort underperforms the curve by > 10 points.`

export function buildLTVCACTable(p: any): string {
  const a = p?.analysisRuns?.[0]
  const pricing = a?.goToMarketStrategy?.pricingStrategy ?? "[TBD]"
  return mdTable(
    ["Metric", "Target", "Source"],
    [
      ["CAC (blended)", "[TBD — aim < $300]", "Ad spend + content cost / new paying customers"],
      ["ARPU", "[TBD — tied to " + String(pricing).slice(0, 30) + "]", "Monthly revenue / paying customers"],
      ["Gross margin", "> 80%", "(Revenue − infra − support) / revenue"],
      ["LTV (gross)", "LTV ≥ 3× CAC", "ARPU × gross margin × 1/churn"],
      ["Payback period", "< 12 months", "CAC / (ARPU × gross margin)"],
    ]
  )
}

export const TEMPLATE_PATH_TO_PROFITABILITY = `Month-by-month in the base case:
- **Months 1–6:** burn dominated by salaries; MRR builds slowly; monthly burn ~$40k.
- **Months 7–12:** MRR clears $30k, infra scales linearly, monthly burn ~$30k.
- **Months 13–18:** marketing scales (CAC/LTV proven); gross margin > 80% means each $ of MRR clears ~$0.80 of contribution.
- **Month 20–24 (base case):** break-even. Onward each month is cash-positive unless we deliberately reinvest.

> Stretch case shaves ~6 months off this. Conservative case pushes break-even past month 30 — that's when we'd trigger a follow-on raise.`

// ── Risk helpers ─────────────────────────────────────────────────────────

export const TEMPLATE_RISK_SCORING_RUBRIC = `**Likelihood** (L, 1–5)
1. Very unlikely · 2. Unlikely · 3. Possible · 4. Likely · 5. Near-certain

**Impact** (I, 1–5)
1. Cosmetic · 2. Minor · 3. Material · 4. Severe · 5. Existential

**Severity** = L × I. Anything ≥ 12 gets a named owner, a mitigation plan, and a weekly review until severity drops.`

export function buildEnhancedRiskTable(p: any): string {
  const analysisRisks: any[] = p?.analysisRuns?.[0]?.riskMatrix ?? []
  const phaseRisks: any[] = []
  for (const ph of (p?.phasePlanVersions?.[0]?.phases ?? [])) {
    for (const r of (ph.risks ?? [])) phaseRisks.push({ risk: typeof r === "string" ? r : r?.description, phase: ph.phaseNumber })
  }
  const all = [
    ...analysisRisks.map((r: any) => ({ risk: r.risk ?? r.description, L: r.likelihood ?? 3, I: r.impact ?? 3, scope: "Strategic" })),
    ...phaseRisks.map((r: any) => ({ risk: r.risk, L: 3, I: 3, scope: `Phase ${r.phase}` })),
  ].filter((r: any) => r.risk).slice(0, 12)
  if (!all.length) return ""
  return mdTable(
    ["Risk", "Scope", "L", "I", "Severity", "Owner", "Early warning"],
    all.map((r: any) => [
      r.risk,
      r.scope,
      String(r.L),
      String(r.I),
      String(r.L * r.I),
      "[TBD]",
      "[TBD — what metric to watch]",
    ])
  )
}

export const TEMPLATE_RISK_REVIEW_CADENCE = `- **Weekly (tactical):** any risk with severity ≥ 12. Owner gives 3-line update on movement.
- **Monthly (operational):** full register reviewed in the leadership sync. Add / promote / demote.
- **Quarterly (strategic):** board-level review with residual-risk assessment. Re-score.
- **Post-incident (ad-hoc):** any incident automatically upgrades its underlying risk by +1 Impact until the mitigation ships.`

// ── Stakeholder helpers ──────────────────────────────────────────────────

export const TEMPLATE_DECISIONS_NEEDED = mdTable(
  ["Decision", "Why it's needed now", "Who decides (RACI)", "By when"],
  [
    ["Approve v1 pricing tiers", "Launch site copy depends on this", "R: Founder · A: Founder · C: Head of GTM · I: Board", "[next 2 weeks]"],
    ["Commit to SOC2 timeline", "Gates enterprise deals in Q3", "R: Tech Lead · A: Founder · C: Legal · I: Board", "[end of month]"],
    ["Choose CI/CD vendor", "Blocks release automation", "R: Tech Lead · A: Tech Lead · I: Founder", "[this sprint]"],
  ]
)

export const TEMPLATE_BURN_RUNWAY = `| Month | Cash in | Cash out | Net | Runway (months) |
| --- | --- | --- | --- | --- |
| Last month | [TBD] | [TBD] | [TBD] | [TBD] |
| This month (forecast) | [TBD] | [TBD] | [TBD] | [TBD] |
| Next month (forecast) | [TBD] | [TBD] | [TBD] | [TBD] |

> Fill from the finance sheet before sending. Investors usually read this row before anything else.`

export function buildWinsBlock(p: any): string {
  const phases = p?.phasePlanVersions?.[0]?.phases ?? []
  const milestones = phases.flatMap((ph: any) => (ph.milestones ?? [])).slice(0, 5)
  if (!milestones.length) return ""
  return milestones.map((m: any, i: number) => `${i + 1}. ${typeof m === "string" ? m : JSON.stringify(m)}`).join("\n")
}

export function buildNextUpdateLine(): string {
  const next = new Date()
  next.setDate(next.getDate() + 14) // two weeks out
  const str = next.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })
  return `> **Next update:** ${str}`
}

// ── GTM helpers ──────────────────────────────────────────────────────────

export function buildBuyerPersonasTable(p: any): string {
  const users = p?.productDefinition?.userRoles ?? []
  const target = p?.idea?.targetAudience
  if (!users.length && !target) return ""
  const rows: string[][] = []
  if (target) rows.push(["Primary buyer", String(target), "Same as user", "Champion is usually the first user"])
  for (const u of users.slice(0, 3)) {
    rows.push([u.name ?? "User", u.description?.slice(0, 60) ?? "—", "—", "Champion"])
  }
  return mdTable(["Persona", "Pain they feel", "Buying power", "Role in sale"], rows)
}

export function buildChannelEconomicsTable(p: any): string {
  const channels = p?.analysisRuns?.[0]?.goToMarketStrategy?.acquisitionChannels ?? []
  const rows = (Array.isArray(channels) && channels.length ? channels : ["Content / SEO", "Community", "Outbound", "Paid"])
    .slice(0, 5)
    .map((c: any) => [
      typeof c === "string" ? c : (c.name ?? "—"),
      "[TBD]", // CAC
      "[TBD]", // Payback
      "[TBD]", // Volume
      "Low / Med / High",
    ])
  return mdTable(["Channel", "Est. CAC", "Payback", "Expected volume / mo", "Confidence"], rows)
}

export const TEMPLATE_SALES_FUNNEL = mdTable(
  ["Stage", "Goal", "Leading KPI", "Conversion to next"],
  [
    ["TOFU — Awareness", "Get in front of the ICP", "Impressions, unique visitors", "5–10% → email"],
    ["MOFU — Interest", "Convert to warm lead", "Email signups, demo requests", "15–25% → trial"],
    ["BOFU — Decision", "Convert to paying", "Trial activations, sales calls", "20–30% → paid"],
    ["Retention", "Keep them paying", "M1/M3/M6 retention", "Renewal ≥ 75%"],
    ["Expansion", "Grow account", "NRR, feature adoption", "NRR ≥ 110%"],
  ]
)

export function buildLaunchChecklist(phases: any[] | undefined): string {
  if (!phases?.length) return ""
  const rows: string[][] = []
  let week = 0
  for (const ph of phases.slice(0, 4)) {
    for (const m of (ph.milestones ?? []).slice(0, 3)) {
      rows.push([`W${week}`, `Phase ${ph.phaseNumber}`, typeof m === "string" ? m : "Milestone", "[Owner]"])
      week += 1
    }
    week += Math.max(1, Math.floor((ph.estimatedWeeks ?? 2) / 2))
  }
  if (!rows.length) return ""
  return mdTable(["Week", "Phase", "Task", "Owner"], rows)
}

export const TEMPLATE_PARTNERSHIPS = `- **Distribution partners:** marketplaces and integration hubs where our ICP already spends time (e.g., Shopify / Stripe / HubSpot app stores if relevant to category).
- **Content partners:** podcasts, newsletters, and creators who already reach the buyer. Trade-off: co-created content for promo placement.
- **Reseller / agency:** agencies serving the same ICP become a force-multiplier in year 2+. Build a referral program with clear economics (20–30% rev-share first year).
- **Non-goals:** we do not pursue exclusive deals. Every partner is non-exclusive, terminable, and measured on MQLs.`

// ── Architecture appendix block ─────────────────────────────────────────
export function buildAppendixBlock(p: any): string {
  const a = p?.analysisRuns?.[0]
  if (!a) return ""
  const parts: string[] = []
  if (a.tam) parts.push(`- **TAM:** ${a.tam.tam ?? "—"} · **SAM:** ${a.tam.sam ?? "—"} · **SOM:** ${a.tam.som ?? "—"}`)
  if (a.pmfScore) parts.push(`- **PMF score:** ${a.pmfScore.score ?? "—"}/100 — ${a.pmfScore.label ?? ""}`)
  if (a.competitivePositioning?.positionStatement) parts.push(`- **Positioning:** ${a.competitivePositioning.positionStatement}`)
  if (!parts.length) return ""
  return `_(Raw analysis outputs are preserved here for transparency.)_\n\n${parts.join("\n")}`
}

// Phases as Gantt — a truly timeline-style diagram, not a bar chart.
export function buildPhaseGanttMermaid(phases: any[] | undefined): string {
  if (!phases?.length) return ""
  const lines: string[] = [
    "gantt",
    "  dateFormat  YYYY-MM-DD",
    "  title Project Roadmap",
    "  axisFormat %b %d",
  ]
  const start = new Date()
  let cursor = new Date(start)
  let hasTask = false
  for (const ph of phases) {
    const weeks = Number(ph.estimatedWeeks) || 4
    const startStr = cursor.toISOString().slice(0, 10)
    lines.push(`  section Phase ${ph.phaseNumber}: ${String(ph.name).replace(/:/g, " -")}`)
    lines.push(`  ${String(ph.name).replace(/:/g, " -").slice(0, 40)} :${startStr}, ${weeks}w`)
    cursor = new Date(cursor.getTime() + weeks * 7 * 24 * 60 * 60 * 1000)
    hasTask = true
  }
  if (!hasTask) return ""
  return mdMermaid(lines.join("\n"))
}

// ── Per-doc bundle ────────────────────────────────────────────────────────────
// Returns a dict keyed by the TARGET SECTION TITLE the model should output.
// The AI is told to include each block verbatim; post-processing ensures it.

export function buildVisualBundle(docType: string, p: any): Record<string, string> {
  const td = p?.technicalDesignVersions?.[0]
  const arch = p?.architectureVersions?.[0]
  const features = p?.featureSpecVersions?.[0]?.specs
  const phases = p?.phasePlanVersions?.[0]?.phases
  const userRoles = p?.productDefinition?.userRoles
  const adminRoles = p?.productDefinition?.adminRoles
  const research = p?.researchRuns?.[0]

  const bundle: Record<string, string> = {}
  // Accumulate — multiple visuals can share a section, separated by blank lines.
  const push = (section: string, block: string) => {
    if (!block) return
    bundle[section] = bundle[section] ? bundle[section] + "\n\n" + block : block
  }

  switch (docType) {
    // ── Technical docs ────────────────────────────────────────────────────────
    case "api": {
      push("API Overview",                buildEndpointSummaryTable(td?.apiGroups))
      push("API Overview",                buildEndpointsByMethodChart(td?.apiGroups))
      push("Versioning & Deprecation",    TEMPLATE_API_VERSIONING)
      push("Authentication",              buildEndpointsAuthDonut(td?.apiGroups))
      push("Authentication",              buildApiSequenceDiagram())
      push("Pagination",                  TEMPLATE_API_PAGINATION)
      push("Idempotency",                 TEMPLATE_API_IDEMPOTENCY)
      push("Test Environment",            TEMPLATE_API_SANDBOX)
      push("SDK & Code Samples",          buildSdkSamplesBlock(td?.apiGroups))
      push("Error Reference",             buildErrorReferenceTable())
      const perGroup = buildEndpointTables(td?.apiGroups)
      for (const [name, table] of Object.entries(perGroup)) push(name, table)
      push("Data Models",                 buildDataModelTable(td?.dataModels))
      push("Data Models",                 buildDataModelERDiagram(td?.dataModels))
      push("Changelog",                   TEMPLATE_API_CHANGELOG)
      break
    }
    case "developer": {
      push("Document Overview",           buildProjectMetrics(p))
      push("Data Layer",                  buildDataModelTable(td?.dataModels))
      push("Data Layer",                  buildDataModelERDiagram(td?.dataModels))
      push("Service Layer",               buildServicesTable(td?.services))
      push("Service Layer",               buildServiceClassDiagram(td?.services))
      push("Background Jobs",             buildJobsTable(td?.jobs))
      push("Module Map",                  buildModuleTable(arch?.nodes))
      push("Module Map",                  buildArchitectureMermaid(arch?.nodes))
      push("Error Handling & Logging",    TEMPLATE_ERROR_PATTERN)
      push("Feature Flags",               TEMPLATE_FEATURE_FLAGS)
      push("PR Review Checklist",         TEMPLATE_PR_CHECKLIST)
      break
    }
    case "technical": {
      push("Document Overview",           buildProjectMetrics(p))
      push("Data Models",                 buildDataModelTable(td?.dataModels))
      push("Data Models",                 buildDataModelERDiagram(td?.dataModels))
      push("Services",                    buildServicesTable(td?.services))
      push("Services",                    buildServiceClassDiagram(td?.services))
      push("Background Jobs",             buildJobsTable(td?.jobs))
      push("System Architecture",         buildArchitectureMermaid(arch?.nodes))
      push("API Request Flow",            buildApiSequenceDiagram())
      push("Observability",               TEMPLATE_OBSERVABILITY)
      push("Testing Strategy",            TEMPLATE_TESTING_STRATEGY)
      push("Performance Budgets",         buildPerformanceBudgetTable(td?.apiGroups))
      push("Disaster Recovery",           TEMPLATE_DISASTER_RECOVERY)
      push("Cost Model",                  TEMPLATE_COST_MODEL)
      break
    }
    case "architecture": {
      push("Document Overview",               buildProjectMetrics(p))
      push("System Context (C4)",             buildC4ContextDiagram(p))
      push("Container View (C4)",             buildC4ContainerDiagram(arch, td))
      push("System Overview",                 buildArchitectureMermaid(arch?.nodes))
      push("Module Map & Dependencies",       buildModuleTable(arch?.nodes))
      push("Service Architecture",            buildServicesTable(td?.services))
      push("Service Architecture",            buildServiceClassDiagram(td?.services))
      push("Data Architecture",               buildDataModelERDiagram(td?.dataModels))
      push("Data Architecture",               buildDataModelTable(td?.dataModels))
      push("Request Flow",                    buildApiSequenceDiagram())
      push("Quality Attributes",              TEMPLATE_QUALITY_ATTRIBUTES)
      push("Permissions & Access Control",    buildRoleTable(userRoles, adminRoles))
      push("Permissions & Access Control",    buildPermissionsMatrix(userRoles, adminRoles, features))
      break
    }
    case "arc42": {
      push("Building Block View",         buildModuleTable(arch?.nodes))
      push("Building Block View",         buildArchitectureMermaid(arch?.nodes))
      push("Runtime View",                buildApiSequenceDiagram())
      push("Deployment View",             buildServicesTable(td?.services))
      push("Deployment View",             buildServiceClassDiagram(td?.services))
      push("Quality Requirements",        TEMPLATE_QUALITY_ATTRIBUTES)
      break
    }
    case "handoff": {
      push("Document Overview",           buildProjectMetrics(p))
      push("Codebase Structure",          buildModuleTable(arch?.nodes))
      push("Codebase Structure",          buildArchitectureMermaid(arch?.nodes))
      push("Database Operations",         buildDataModelTable(td?.dataModels))
      push("Development Workflow",        buildPhaseTable(phases))
      push("Development Workflow",        buildPhaseGanttMermaid(phases))
      push("Release & Rollback",          TEMPLATE_RELEASE_PROCESS)
      push("On-call Runbook",             TEMPLATE_ONCALL_RUNBOOK)
      push("Contact Matrix",              buildContactMatrix(arch))
      push("First 2-Week Quick Wins",     buildQuickWinsTable(features, phases))
      break
    }

    // ── Product docs ──────────────────────────────────────────────────────────
    case "features": {
      push("Document Overview",           buildProjectMetrics(p))
      push("Feature Index",               buildFeatureTable(features))
      push("Feature Index",               buildFeaturesByPriorityChart(features))
      push("Feature Distribution",        buildFeatureModuleDonut(features))
      push("Core Modules",                buildModuleTable(arch?.nodes))
      push("Core Modules",                buildArchitectureMermaid(arch?.nodes))
      push("Permissions Matrix",          buildPermissionsMatrix(userRoles, adminRoles, features))
      push("Analytics Events",            buildAnalyticsEventsTable(features))
      break
    }
    case "prd": {
      push("Document Overview",           buildProjectMetrics(p))
      push("User Stories",                buildUserStoriesTable(features, userRoles))
      push("Feature Requirements",        buildFeatureTable(features))
      push("Feature Requirements",        buildFeaturesByPriorityChart(features))
      push("Feature Requirements",        buildFeatureModuleDonut(features))
      push("User Roles",                  buildRoleTable(userRoles, adminRoles))
      push("Success Metrics",             buildSuccessMetricsTable(p?.productDefinition?.successMetrics))
      push("Timeline & Milestones",       buildRoadmapTimeline(phases))
      push("Open Questions",              buildOpenQuestionsTable())
      break
    }
    case "product-roadmap": {
      push("Document Overview",           buildProjectMetrics(p))
      push("Vision",                      buildVisionBlock(p))
      push("Roadmap Timeline",            buildRoadmapTimeline(phases))
      push("Roadmap Timeline",            buildPhaseGanttMermaid(phases))
      push("Phases",                      buildPhaseTable(phases))
      push("Phases",                      buildPhaseDurationChart(phases))
      push("Features by Phase",           buildFeaturesByPhaseChart(phases, features))
      push("Features by Phase",           buildFeatureTable(features))
      push("Themes & Non-Goals",          buildThemesTable(p))
      push("Release Cadence",             TEMPLATE_RELEASE_CADENCE)
      break
    }
    case "onboarding": {
      push("60-Second Quickstart",        buildQuickstart(p, features))
      push("Feature Walkthroughs",        buildFeatureTable(features))
      push("Feature Walkthroughs",        buildFeatureModuleDonut(features))
      push("Use-Case Recipes",            buildUseCaseRecipes(features))
      push("Troubleshooting",             TEMPLATE_TROUBLESHOOTING)
      break
    }
    case "user-research": {
      push("Methodology",                 TEMPLATE_RESEARCH_METHODOLOGY)
      push("Personas",                    buildRoleTable(userRoles, adminRoles))
      push("Research Insights",           buildInsightsTable(research?.insights))
      push("Jobs to be Done",             buildJTBDFramework(features))
      push("Jobs to be Done",             buildFeatureTable(features))
      push("Jobs to be Done",             buildFeatureModuleDonut(features))
      break
    }

    // ── Business / strategy docs ──────────────────────────────────────────────
    case "business-plan": {
      push("Product Snapshot",            buildProductSnapshot(p))
      push("Product Snapshot",            buildProjectMetrics(p))
      push("Target Users",                buildRoleTable(userRoles, adminRoles))
      push("Competitive Landscape",       buildCompetitorTable(research?.competitors))
      push("Product Roadmap",             buildRoadmapTimeline(phases))
      push("Product Roadmap",             buildPhaseDurationChart(phases))
      push("Feature Summary",             buildFeatureTable(features))
      push("Feature Summary",             buildFeaturesByPriorityChart(features))
      push("Company & Legal",             TEMPLATE_COMPANY_LEGAL)
      push("Exit Strategy",               TEMPLATE_EXIT_STRATEGY)
      push("Appendix",                    buildAppendixBlock(p))
      break
    }
    case "pitch-deck": {
      push("Product",                     buildProductSnapshot(p))
      push("Product",                     buildProjectMetrics(p))
      push("Why Now",                     buildWhyNowBlock(p))
      push("Market Insights",             buildInsightsTable(research?.insights))
      push("Competition",                 buildCompetitorTable(research?.competitors))
      push("Moat",                        buildMoatBlock(p))
      push("Roadmap",                     buildRoadmapTimeline(phases))
      push("Roadmap",                     buildPhaseGanttMermaid(phases))
      push("Product Scope",               buildFeatureTable(features))
      push("Product Scope",               buildFeaturesByPriorityChart(features))
      push("The Ask",                     TEMPLATE_ASK)
      push("Use of Funds",                TEMPLATE_USE_OF_FUNDS)
      break
    }
    case "competitive": {
      push("Competitive Landscape",       buildCompetitorTable(research?.competitors))
      push("Market Gaps & Insights",      buildInsightsTable(research?.insights))
      push("Feature Comparison Matrix",   buildFeatureVsCompetitorsMatrix(features, research?.competitors))
      push("Pricing Comparison",          buildCompetitivePricingTable(research?.competitors))
      push("Our Feature Set",             buildFeatureTable(features))
      push("Our Feature Set",             buildFeaturesByPriorityChart(features))
      push("Win / Loss Framework",        TEMPLATE_WIN_LOSS)
      break
    }
    case "investor": {
      push("Product Snapshot",            buildProductSnapshot(p))
      push("Product Snapshot",            buildProjectMetrics(p))
      push("The Ask",                     TEMPLATE_ASK)
      push("Use of Funds",                TEMPLATE_USE_OF_FUNDS)
      push("Go-to-Market Phases",         buildRoadmapTimeline(phases))
      push("Go-to-Market Phases",         buildPhaseDurationChart(phases))
      push("Milestones to Next Round",    buildMilestonesToNextRound(phases))
      push("Feature Scope",               buildFeatureTable(features))
      push("Feature Scope",               buildFeatureModuleDonut(features))
      push("Competitive Landscape",       buildCompetitorTable(research?.competitors))
      push("Founders",                    TEMPLATE_FOUNDER_BIOS)
      break
    }
    case "gtm-plan": {
      push("Buyer Personas",              buildBuyerPersonasTable(p))
      push("GTM Timeline",                buildRoadmapTimeline(phases))
      push("GTM Timeline",                buildPhaseGanttMermaid(phases))
      push("Phased Milestones",           buildPhaseTable(phases))
      push("Phased Milestones",           buildPhaseDurationChart(phases))
      push("Channel Economics",           buildChannelEconomicsTable(p))
      push("Sales Funnel",                TEMPLATE_SALES_FUNNEL)
      push("Launch Checklist",            buildLaunchChecklist(phases))
      push("Product Surface",             buildFeatureTable(features))
      push("User Segments",               buildRoleTable(userRoles, adminRoles))
      push("Partnerships & Distribution", TEMPLATE_PARTNERSHIPS)
      break
    }
    case "pricing": {
      push("Product Snapshot",            buildProductSnapshot(p))
      push("Product Snapshot",            buildProjectMetrics(p))
      push("User Segments",               buildRoleTable(userRoles, adminRoles))
      push("Feature Matrix",              buildFeatureTable(features))
      push("Feature Matrix",              buildFeaturesByPriorityChart(features))
      push("Willingness to Pay",          TEMPLATE_WTP_SIGNALS)
      push("Competitive Anchor",          buildCompetitivePricingTable(research?.competitors))
      push("Discount Policy",             TEMPLATE_DISCOUNT_POLICY)
      push("Enterprise Path",             TEMPLATE_ENTERPRISE_PATH)
      break
    }
    case "revenue-model": {
      push("Product Snapshot",            buildProductSnapshot(p))
      push("Product Snapshot",            buildProjectMetrics(p))
      push("Feature Lines",               buildFeatureTable(features))
      push("Feature Lines",               buildFeatureModuleDonut(features))
      push("User Segments",               buildRoleTable(userRoles, adminRoles))
      push("Unit Economics",              buildLTVCACTable(p))
      push("Scenario Sensitivity",        TEMPLATE_SCENARIO_SENSITIVITY)
      push("Cohort Retention",            TEMPLATE_COHORT_RETENTION)
      push("Path to Profitability",       TEMPLATE_PATH_TO_PROFITABILITY)
      break
    }
    case "risk-register": {
      push("Product Snapshot",            buildProductSnapshot(p))
      push("Scoring Rubric",              TEMPLATE_RISK_SCORING_RUBRIC)
      push("Risk Register",               buildEnhancedRiskTable(p))
      push("Risk Register",               buildRiskTable(phases))
      push("Phase Overview",              buildPhaseTable(phases))
      push("Mitigation Readiness",        buildPhaseProgressChart(phases))
      push("Review Cadence",              TEMPLATE_RISK_REVIEW_CADENCE)
      break
    }
    case "stakeholder": {
      push("Document Overview",           buildProjectMetrics(p))
      push("Wins Since Last Update",      buildWinsBlock(p))
      push("Roadmap",                     buildRoadmapTimeline(phases))
      push("Roadmap",                     buildPhaseGanttMermaid(phases))
      push("Phase Progress",              buildPhaseTable(phases))
      push("Phase Progress",              buildPhaseProgressChart(phases))
      push("Features Delivered",          buildFeaturesByPhaseChart(phases, features))
      push("Features Delivered",          buildFeatureTable(features))
      push("Decisions Needed",            TEMPLATE_DECISIONS_NEEDED)
      push("Burn / Runway",               TEMPLATE_BURN_RUNWAY)
      push("Next Update",                 buildNextUpdateLine())
      break
    }
  }

  return bundle
}

// Ensure every doc starts with §1 Document Overview and §2 Executive Summary,
// regardless of what the per-doc-type prompt asked for. Different prompts
// historically used custom §1 titles like "GTM Executive Summary",
// "Company Overview", "Pricing Philosophy", "Risk Register Overview" etc.
// That caused TOC + summary duplicates. This normalises them.
//
// Rules:
//  - If §1 already normalised ("Document Overview") → leave as-is.
//  - If §1 title contains "Overview" / "Summary" and its content has an
//    embedded "Document Overview" block AND an "Executive Summary" block,
//    split it into two proper sections.
//  - If §1 is a hybrid like "GTM Executive Summary" and only has one block,
//    rename it to "Executive Summary" and prepend a blank Document Overview
//    (the model will fill it on regenerate; for now keep a placeholder).
//  - If the doc truly lacks both, prepend both skeletons.
export function ensureOverviewSummaryOrder(
  sections: { title: string; content: string }[]
): { title: string; content: string }[] {
  if (!sections.length) return sections

  const isOverviewTitle = (t: string) => /^(document\s+overview|overview)$/i.test(t.trim())
  const isSummaryTitle = (t: string) =>
    /executive\s+summary$/i.test(t.trim()) || // "Executive Summary" or "GTM Executive Summary"
    /^(summary|executive\s+overview)$/i.test(t.trim())

  const work = [...sections]

  // Find current positions
  const overviewIdx = work.findIndex((s) => isOverviewTitle(s.title))
  const summaryIdx = work.findIndex((s) => isSummaryTitle(s.title))

  // Extract embedded "Document Overview: …" / "Executive Summary: …" blocks
  // from a content string. Returns the block text (without the heading) or null.
  const extractBlock = (content: string, heading: "document overview" | "executive summary"): string | null => {
    const lines = (content ?? "").split("\n")
    const re = new RegExp(`^#{0,3}\\s*\\*{0,2}${heading.replace(/\s/g, "\\s+")}\\*{0,2}\\s*:?\\s*$`, "i")
    for (let i = 0; i < lines.length; i++) {
      if (re.test(lines[i].trim())) {
        const out: string[] = []
        let j = i + 1
        while (j < lines.length && !lines[j].trim()) j++
        while (j < lines.length) {
          const t = lines[j].trim()
          if (!t) { out.push(""); j++; continue }
          if (/^#{1,3}\s+\S/.test(t)) break
          if (/^\*\*[A-Z][A-Za-z ]{2,40}\*\*\s*:?\s*$/.test(t)) break
          out.push(lines[j]); j++
        }
        return out.join("\n").trim() || null
      }
    }
    return null
  }

  // Helpers to build the two canonical sections.
  const buildOverview = (content?: string): { title: string; content: string } => ({
    title: "Document Overview",
    content: content ?? "",
  })
  const buildSummary = (content?: string): { title: string; content: string } => ({
    title: "Executive Summary",
    content: content ?? "",
  })

  // Case A: both already exist at the right positions — done.
  if (overviewIdx === 0 && summaryIdx === 1) return work

  // Case B: first section is a merged "Xxx Executive Summary" / similar.
  // Try to split embedded blocks out of it.
  const first = work[0]
  const embeddedOverview = extractBlock(first.content ?? "", "document overview")
  const embeddedSummary = extractBlock(first.content ?? "", "executive summary")

  // If we can fully reconstruct the two sections from the first section's
  // content, do that and drop the merged first section.
  if (embeddedOverview || embeddedSummary) {
    const replacement: { title: string; content: string }[] = []
    replacement.push(buildOverview(embeddedOverview ?? ""))
    replacement.push(buildSummary(embeddedSummary ?? ""))
    // If the merged section had other content beyond those two blocks, keep
    // it as a renamed third section using the original title minus "Summary".
    const leftover = (first.content ?? "")
      .replace(new RegExp(`#{0,3}\\s*\\*{0,2}document\\s+overview\\*{0,2}\\s*:?\\s*[\\s\\S]*?(?=(\\n#{1,3}\\s)|(\\n\\*\\*[A-Z])|$)`, "i"), "")
      .replace(new RegExp(`#{0,3}\\s*\\*{0,2}executive\\s+summary\\*{0,2}\\s*:?\\s*[\\s\\S]*?(?=(\\n#{1,3}\\s)|(\\n\\*\\*[A-Z])|$)`, "i"), "")
      .trim()
    const rest = work.slice(1)
    return leftover
      ? [...replacement, { title: first.title, content: leftover }, ...rest]
      : [...replacement, ...rest]
  }

  // Case C: first section title is already "Executive Summary" (or variant)
  // but there's no Document Overview. Rename the first section to keep it
  // clean — don't prepend empty skeletons (users complained about blank §1).
  if (isSummaryTitle(first.title) && overviewIdx === -1) {
    return [{ ...first, title: "Executive Summary" }, ...work.slice(1)]
  }

  // Case D: no Document Overview and no Executive Summary anywhere. Leave the
  // doc alone — technical docs like arc42, api, onboarding don't use this
  // cover-block pattern, and prepending blank sections looks worse than
  // letting the doc start with its natural first section.
  if (overviewIdx === -1 && summaryIdx === -1) {
    return work
  }

  // Case E: one of them exists but out of order. Move it to position 0 or 1
  // respectively. Don't inject the missing partner — better to have a doc
  // start with a real Executive Summary than a blank Document Overview.
  const remaining = work.filter((_, i) => i !== overviewIdx && i !== summaryIdx)
  const out: { title: string; content: string }[] = []
  if (overviewIdx >= 0) out.push({ ...work[overviewIdx], title: "Document Overview" })
  if (summaryIdx >= 0) out.push({ ...work[summaryIdx], title: "Executive Summary" })
  out.push(...remaining)
  return out
}

// Strip embedded "Document Overview" and "Executive Summary" subheadings from
// sections OTHER than the first one. The model frequently duplicates these
// cover/summary blocks inside every section, producing 18+ copies per doc.
// They must appear ONCE at the top of the document only.
export function stripNestedHeaders(
  sections: { title: string; content: string }[]
): { title: string; content: string }[] {
  return sections.map((s, i) => {
    // Skip the section that IS Document Overview / Executive Summary / Contents
    const t = (s.title ?? "").toLowerCase().trim()
    if (/^(document overview|overview|executive summary|contents|table of contents)$/.test(t)) {
      return s
    }
    // Skip the first section — even if it's a merged "GTM Executive Summary"
    // style heading, its embedded Overview/Summary blocks are legitimate.
    if (i === 0) return s

    const content = s.content ?? ""
    if (!content.trim()) return s

    const lines = content.split("\n")
    const out: string[] = []
    let j = 0
    while (j < lines.length) {
      const line = lines[j]
      const trimmed = line.trim()

      // Match "Document Overview" / "Executive Summary" when it appears as:
      //   "Document Overview" (bare)
      //   "**Document Overview**"
      //   "## Document Overview"
      //   "Document Overview:" (colon variant)
      const headerMatch = /^#{0,3}\s*\*{0,2}(document\s+overview|overview|executive\s+summary)\*{0,2}\s*:?\s*$/i.test(trimmed)
      if (headerMatch) {
        // Drop this heading. Then drop the following paragraph (up to the
        // next blank line AFTER some content, or the next heading / bold
        // label, whichever comes first).
        j++
        // Skip blank lines right after the heading.
        while (j < lines.length && !lines[j].trim()) j++
        // Consume the block until we hit a blank line, another heading, or
        // a clearly new bold label at start-of-line (next section body).
        while (j < lines.length) {
          const t2 = lines[j].trim()
          if (!t2) { j++; break }
          // Stop at another heading or bold heading-ish line.
          if (/^#{1,3}\s+\S/.test(t2)) break
          if (/^\*\*[A-Z][A-Za-z ]{2,40}\*\*\s*:?\s*$/.test(t2)) break
          j++
        }
        continue
      }
      out.push(line)
      j++
    }
    const cleaned = out.join("\n").replace(/\n{3,}/g, "\n\n").trim()
    return { ...s, content: cleaned }
  })
}

// Force the Document Overview cover block to render line-by-line.
// The AI sometimes emits "Audience: ... Author: ... Date: ... Version: ... Purpose: ..."
// as one paragraph. That looks cheap. This splits every labelled field onto
// its own line, bolds the label, and keeps the content intact.
export function normalizeOverview(
  sections: { title: string; content: string }[]
): { title: string; content: string }[] {
  const LABELS = ["Audience", "Author", "Author role", "Date", "Last updated", "Version", "Version history", "Purpose"] as const
  const LABEL_ALIAS: Record<string, string> = {
    "author role": "Author",
    "last updated": "Date",
    "version history": "Version",
  }
  const labelUnion = LABELS.join("|")
  // Match "Label:" followed by its value, stopping at the next label or EOS.
  const fieldRegex = new RegExp(
    `(?:^|\\s)\\*{0,2}(${labelUnion})\\*{0,2}\\s*:\\s*([\\s\\S]*?)(?=(?:\\s\\*{0,2}(?:${labelUnion})\\*{0,2}\\s*:)|$)`,
    "gi"
  )

  return sections.map((s) => {
    const title = (s.title ?? "").toLowerCase().trim()
    if (!/^(document\s+overview|overview)$/.test(title)) return s

    const raw = (s.content ?? "").replace(/\r\n/g, "\n").trim()
    if (!raw) return s

    // If already multi-line with bold labels (3+ lines starting with **Label:**),
    // assume it's already well-formatted and leave it alone.
    // Either bold style counts: "**Label**: value" and "**Label:** value".
    const lineCount = raw.split("\n").filter((l) => /^\s*\*\*[A-Z][A-Za-z ]+(\*\*\s*:|:\*\*)/.test(l)).length
    if (lineCount >= 3) return s

    const matches: { label: string; value: string }[] = []
    let m: RegExpExecArray | null
    while ((m = fieldRegex.exec(raw)) !== null) {
      const rawLabel = m[1].trim()
      const norm = rawLabel.toLowerCase()
      const label = LABEL_ALIAS[norm] ?? rawLabel.replace(/\b\w/g, (c) => c.toUpperCase())
      // "**Audience:** Founder…" — the label regex stops before the colon, so
      // the bold's closing "**" lands at the start of the value and rendered
      // as "**Audience:** ** Founder…". Strip it.
      const value = m[2].trim().replace(/^\*+\s*/, "").replace(/\.$/, "").trim()
      if (!value) continue
      matches.push({ label, value })
    }
    if (matches.length < 3) return s // not a cover block — leave as is

    // Dedupe by label, keeping the longest value.
    const byLabel = new Map<string, string>()
    for (const { label, value } of matches) {
      const existing = byLabel.get(label)
      if (!existing || value.length > existing.length) byLabel.set(label, value)
    }

    // Render in canonical order.
    const ORDER = ["Audience", "Author", "Date", "Version", "Purpose"]
    const lines: string[] = []
    for (const key of ORDER) {
      const v = byLabel.get(key)
      if (v) lines.push(`**${key}:** ${v}`)
    }
    for (const [k, v] of byLabel) {
      if (!ORDER.includes(k)) lines.push(`**${k}:** ${v}`)
    }

    return { ...s, content: lines.join("\n") }
  })
}

// Rebuild the "Contents" / TOC section to reflect the FINAL section titles
// after dedupe + enforce. Guarantees a Contents section exists — if the AI
// dropped it, we insert one right after the opening Document Overview /
// Executive Summary block so every doc has a navigable TOC.
export function rebuildContents(sections: { title: string; content: string }[]): { title: string; content: string }[] {
  const work = [...sections]
  let idx = work.findIndex((s) => /^(contents|table of contents)$/i.test((s.title ?? "").trim()))

  // If missing, insert a new Contents section after the opening meta block.
  if (idx === -1) {
    // Find a good insertion point: right after Exec Summary if present, else
    // after Document Overview, else at position 0.
    const execIdx = work.findIndex((s) => /executive summary/i.test(s.title ?? ""))
    const overviewIdx = work.findIndex((s) => /^(document overview|overview)$/i.test((s.title ?? "").trim()))
    const insertAt = execIdx >= 0 ? execIdx + 1 : overviewIdx >= 0 ? overviewIdx + 1 : 0
    work.splice(insertAt, 0, { title: "Contents", content: "" })
    idx = insertAt
  }

  // Rebuild body — list every OTHER section in order, numbered.
  const body = work
    .map((s, i) => ({ s, i }))
    .filter(({ i }) => i !== idx)
    .map(({ s }, n) => `${n + 1}. ${s.title}`)
    .join("\n")
  work[idx] = { title: work[idx].title, content: body }

  // Strip any inline TOC block that leaked into another section's content.
  // The AI often embeds a "Contents" list inside the Executive Summary or the
  // first merged section, which shows up as a duplicate TOC right next to the
  // real Contents section. Detect and remove those blocks.
  for (let i = 0; i < work.length; i++) {
    if (i === idx) continue
    work[i] = { ...work[i], content: stripInlineToc(work[i].content ?? "", work) }
  }

  return work
}

// Remove any embedded TOC block from a section's content. Detects:
// - a "Contents" / "Table of Contents" heading followed by a numbered list,
// - or a standalone run of 4+ lines like "1. Foo\n2. Bar\n..." whose entries
//   substantially overlap with the doc's actual section titles.
function stripInlineToc(
  content: string,
  allSections: { title: string; content: string }[]
): string {
  if (!content || !content.trim()) return content
  const titlesNorm = new Set(
    allSections
      .map((s) => (s.title ?? "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim())
      .filter(Boolean)
  )

  const lines = content.split("\n")
  const out: string[] = []
  let i = 0
  while (i < lines.length) {
    const line = lines[i]
    const trimmed = line.trim()

    // Heading: "Contents" or "Table of Contents" — drop heading + following
    // blank lines + the immediately adjacent numbered list (same detection
    // logic as below).
    const isTocHeading = /^#{0,3}\s*(contents|table of contents)\s*:?\s*$/i.test(trimmed)
    if (isTocHeading) {
      i++
      while (i < lines.length && !lines[i].trim()) i++
      i = skipNumberedBlock(lines, i, titlesNorm)
      continue
    }

    // Standalone numbered block that looks like a TOC.
    if (/^\d+\.\s+\S/.test(trimmed)) {
      const blockStart = i
      const nextI = skipNumberedBlock(lines, i, titlesNorm)
      if (nextI > blockStart) {
        // This was a TOC-shaped block — drop it.
        i = nextI
        continue
      }
    }

    out.push(line)
    i++
  }

  // Collapse runs of blank lines created by the removal.
  return out.join("\n").replace(/\n{3,}/g, "\n\n").trim()
}

function skipNumberedBlock(
  lines: string[],
  start: number,
  titlesNorm: Set<string>
): number {
  const entries: string[] = []
  let j = start
  while (j < lines.length) {
    const t = lines[j].trim()
    if (!t) { j++; continue } // allow blank lines inside the block
    const m = /^\d+\.\s+(.+?)\s*$/.exec(t)
    if (!m) break
    entries.push(m[1])
    j++
  }
  // Require a substantial block (≥6 entries) — shorter numbered lists are
  // almost always legitimate (e.g., "1. Trigger, 2. Reward, 3. Eligibility").
  if (entries.length < 6) return start

  const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()
  const matches = entries.filter((e) => titlesNorm.has(norm(e))).length
  // ≥85% of the entries must match actual section titles → this is a TOC.
  // Lower thresholds risked false-positives on legit numbered content.
  return matches / entries.length >= 0.85 ? j : start
}

// Merge sections with the same (or near-same) title. If the AI emitted two
// "Executive Summary" sections, we keep the longer one and drop the other
// so the doc doesn't render duplicates.
export function dedupeSections(sections: { title: string; content: string }[]): { title: string; content: string }[] {
  const norm = (s: string) => (s ?? "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()

  // Canonicalise common title variants so prefixed duplicates (e.g. "GTM
  // Executive Summary" vs "Executive Summary") collapse into one.
  const CANON: { pattern: RegExp; canonical: string }[] = [
    { pattern: /\bexecutive summary\b/, canonical: "executive summary" },
    { pattern: /\b(table of contents|contents)\b/, canonical: "contents" },
    { pattern: /\bdocument overview\b/, canonical: "document overview" },
    { pattern: /\bglossary\b/, canonical: "glossary" },
  ]
  const canonicalKey = (title: string) => {
    const n = norm(title)
    for (const { pattern, canonical } of CANON) {
      if (pattern.test(n)) return canonical
    }
    return n
  }

  const seen = new Map<string, number>() // canonical key → index in out
  const out: { title: string; content: string }[] = []
  for (const s of sections) {
    const key = canonicalKey(s.title)
    if (!key) { out.push(s); continue }
    const existingIdx = seen.get(key)
    if (existingIdx === undefined) {
      seen.set(key, out.length)
      out.push({ title: s.title, content: s.content ?? "" })
    } else {
      // Duplicate — keep the longer content, discard the shorter one entirely
      const existing = out[existingIdx]
      const a = (existing.content ?? "").trim()
      const b = (s.content ?? "").trim()
      out[existingIdx] = { title: existing.title, content: a.length >= b.length ? a : b }
    }
  }
  return out
}

// Renders the bundle as a single text block for inclusion in the user prompt.
export function renderVisualBundleForPrompt(bundle: Record<string, string>): string {
  const entries = Object.entries(bundle).filter(([, v]) => v && v.trim())
  if (!entries.length) return ""
  return [
    "=== PRE-BUILT VISUALS (include each verbatim in the named section) ===",
    "These tables, charts, and diagrams are computed from the authoritative",
    "project data. Include EACH block exactly as given inside the section",
    "whose title is shown. Do NOT regenerate, reformat, or omit any of them.",
    "Write prose around them, not replacing them.",
    "",
    ...entries.map(([section, block]) => `--- SECTION: ${section} ---\n${block}\n`),
    "=== END PRE-BUILT VISUALS ===",
  ].join("\n")
}

// Post-process: ensure each pre-built visual is present in the matching section
// WITHOUT creating duplicates. The model often already included the block; we
// skip injection in that case. When injecting, we target the best-matching
// section by title similarity and append only to exactly one section.
export function enforceVisualBundle(
  sections: { title: string; content: string }[],
  bundle: Record<string, string>
): { title: string; content: string }[] {
  const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()
  const result = sections.map((s) => ({ ...s }))

  // Fingerprint the block: first structural signature (first row of a table,
  // the `"type":"bar"` in a chart, `flowchart` etc. in mermaid) — matches
  // even if whitespace differs. Fallback: first 60 chars.
  const fingerprint = (block: string): string => {
    const t = block.trim()
    if (t.startsWith("```chart") || t.startsWith("```mermaid")) {
      // Lang + first 40 chars of body
      const firstLine = t.split("\n")[0]
      const bodyStart = t.split("\n").slice(1, 3).join(" ").slice(0, 40)
      return (firstLine + bodyStart).replace(/\s+/g, " ")
    }
    if (t.startsWith("|")) {
      // Markdown table — header row is the stable signature
      return t.split("\n")[0].replace(/\s+/g, " ")
    }
    return t.slice(0, 60).replace(/\s+/g, " ")
  }

  // Build a set of fingerprints already in the doc so we don't double-insert.
  const presentPrints = new Set<string>()
  for (const s of result) {
    // Split section into logical blocks by double newlines and fingerprint each
    for (const chunk of s.content.split(/\n\n+/)) {
      if (chunk.trim()) presentPrints.add(fingerprint(chunk))
    }
  }

  // Track which sections received an injection this pass — avoid stacking
  // multiple pre-built blocks into the same section in one run.
  const injectedInto = new Set<number>()

  for (const [wantedTitle, block] of Object.entries(bundle)) {
    if (!block.trim()) continue

    // The bundle may have concatenated several visuals under one title
    // (separated by "\n\n"). Handle each sub-block independently so we can
    // skip the ones the model already emitted and only inject the missing.
    const subBlocks = block.split(/\n\n(?=```|\||\>)/).filter((b) => b.trim())
    const missing: string[] = []
    for (const sb of subBlocks) {
      const fp = fingerprint(sb)
      if (!presentPrints.has(fp)) {
        missing.push(sb)
        presentPrints.add(fp)
      }
    }
    if (!missing.length) continue

    // Find best-matching section by title
    const wantedNorm = norm(wantedTitle)
    let best = -1, bestScore = 0
    for (let i = 0; i < result.length; i++) {
      const title = norm(result[i].title)
      if (title === wantedNorm) { best = i; bestScore = 999; break }
      const words = wantedNorm.split(" ").filter((w) => w.length > 3)
      const score = words.filter((w) => title.includes(w)).length
      if (score > bestScore) { bestScore = score; best = i }
    }

    if (best >= 0 && bestScore > 0 && !injectedInto.has(best)) {
      result[best].content = (result[best].content ?? "").trimEnd() + "\n\n" + missing.join("\n\n") + "\n"
      injectedInto.add(best)
    }
    // If no section matched, drop — we won't invent sections.
  }

  return result
}
