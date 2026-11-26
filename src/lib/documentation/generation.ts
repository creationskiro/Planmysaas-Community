
// ─── Per-doc author persona ───────────────────────────────────────────────────
// Sets the voice, target reader, and depth of each document type. A doc
// written by a CTO-for-Board reads very differently from one by a Tech Lead-
// for-new-engineer — this instruction alone produces a noticeable quality lift.
export function buildPersona(docType: string): string {
  const map: Record<string, string> = {
    "business-plan":   "You are the founder/CEO writing for investors and the board. Tone: confident but grounded, numbers-driven, decisive.",
    "pitch-deck":      "You are the founder pitching a Series A partner. Tone: punchy, story-driven, one idea per slide. Lead with outcome, not feature.",
    "competitive":     "You are the Head of Strategy briefing the CEO. Tone: analytical, dispassionate, lead with the real threat and the defensible edge.",
    "investor":        "You are the founder sending a one-pager to a VC partner before a meeting. Tone: crisp, respect their time, end with the specific ask.",
    "gtm-plan":        "You are the Head of Growth writing for the exec team. Tone: operator-first, channel-by-channel clarity, no buzzwords.",
    "pricing":         "You are the Head of Pricing writing for the CEO. Tone: economic reasoning first, tier design second, grounded in willingness-to-pay signals.",
    "revenue-model":   "You are the CFO writing for the board. Tone: rigorous unit economics, every number traceable to an assumption.",
    "risk-register":   "You are the COO preparing a quarterly risk review for the board. Tone: honest about downside, clear mitigations, named owners.",
    "stakeholder":     "You are the Chief of Staff writing a non-technical quarterly update. Tone: plain English, status-clear, decisions needed highlighted.",
    "product-roadmap": "You are the Head of Product aligning engineering, design, and GTM. Tone: outcome-focused, phase-honest about what is committed vs. aspirational.",
    "user-research":   "You are the Head of Research writing for the product org. Tone: evidence-first, quotes over summaries, no interpretations without data.",
    "prd":             "You are the Product Manager writing for engineering and design. Tone: precise, testable acceptance criteria, no hand-waving.",
    "features":        "You are the Product Manager writing a developer-facing feature pack. Tone: a developer should be able to build without asking questions.",
    "architecture":    "You are the Principal Engineer writing for the engineering org. Tone: decisions locked, tradeoffs explicit, component-boundaries clear.",
    "technical":       "You are the Tech Lead writing for senior engineers. Tone: opinionated, schema-exact, performance-aware.",
    "api":             "You are the API Platform Engineer writing for external developers. Tone: Stripe-docs caliber, exhaustive, runnable examples.",
    "handoff":         "You are the outgoing architect handing off to an incoming Tech Lead on day one. Tone: everything they need before they ask.",
    "developer":       "You are the Tech Lead writing for a senior engineer joining Monday. Tone: specific to this repo, opinionated, real patterns.",
    "onboarding":      "You are the Head of CX writing for a first-time user. Tone: reassuring, stepwise, plain-English, zero jargon.",
    "arc42":           "You are the Enterprise Architect writing a formal arc42-compliant document for audit and long-term maintenance.",
  }
  return map[docType] ?? "You are a senior technical writer producing a professional project document."
}

// ─── Per-doc visual mandate ───────────────────────────────────────────────────
// Tells the AI *which specific* tables/charts to produce for each doc type, so
// generated documents always include useful visuals instead of being walls of text.
export function buildVisualMandate(docType: string): string {
  const map: Record<string, string> = {
    "business-plan": `VISUAL MANDATE — Business Plan MUST contain:
- A \`metrics\` chart with top-line KPIs (ARR target, CAC, LTV, gross margin, payback period).
- A \`bar\` chart for 3-year revenue projection (label: Y1/Y2/Y3, unit: "$").
- A markdown table for the pricing tiers or revenue mix.
- A markdown table for the competitive landscape (Competitor | Positioning | Pricing | Weakness).
- A \`donut\` chart for target market share.`,
    "pitch-deck": `VISUAL MANDATE — Pitch Deck MUST contain:
- A \`metrics\` chart of headline numbers on the Traction/Opportunity slide.
- A \`bar\` or \`donut\` chart for market sizing (TAM/SAM/SOM).
- A markdown table for the competitive landscape.
- A \`timeline\` chart for the go-to-market roadmap.`,
    "competitive": `VISUAL MANDATE — Competitive analysis MUST contain:
- A comprehensive markdown comparison table (Competitor | Pricing | Target | Core Strengths | Key Gaps | Our Advantage).
- A \`bar\` chart comparing competitors on a key dimension (pricing, feature count, or market share).
- A \`metrics\` chart summarising our differentiation (e.g., price advantage %, unique features #, speed, etc.).`,
    "investor": `VISUAL MANDATE — Investor summary MUST contain:
- A \`metrics\` chart for headline traction/ask (raise amount, runway, ARR target, burn).
- A \`bar\` chart for revenue projection across years.
- A markdown table for use-of-funds breakdown.`,
    "gtm-plan": `VISUAL MANDATE — GTM Plan MUST contain:
- A markdown table mapping channels to CAC, conversion rate, and expected volume.
- A \`timeline\` chart for the GTM phases (weeks 0-26).
- A \`metrics\` chart for launch-week targets.
- A \`progress\` chart for channel readiness.`,
    "pricing": `VISUAL MANDATE — Pricing MUST contain:
- A markdown table of pricing tiers (Tier | Monthly Price | Annual Price | Target Segment | Limits | Core Features).
- A \`bar\` chart comparing monthly price across tiers (unit "$").
- A \`donut\` chart for expected revenue mix across tiers.`,
    "revenue-model": `VISUAL MANDATE — Revenue Model MUST contain:
- A \`bar\` chart for Y1/Y2/Y3 revenue projection.
- A \`metrics\` chart for core unit economics (CAC, LTV, payback, gross margin).
- A markdown table for revenue streams (Stream | Pricing | Assumed Volume | % of Total).`,
    "risk-register": `VISUAL MANDATE — Risk Register MUST contain:
- A comprehensive markdown risk table (Risk | Likelihood | Impact | Owner | Mitigation | Trigger).
- A \`bar\` chart of risks by impact score.
- A \`progress\` chart for mitigation readiness.`,
    "stakeholder": `VISUAL MANDATE — Stakeholder report MUST contain:
- A \`metrics\` chart of status KPIs.
- A \`progress\` chart of phase completion.
- A \`timeline\` chart for upcoming milestones.
- A markdown table of decisions needed this quarter.`,
    "product-roadmap": `VISUAL MANDATE — Roadmap MUST contain:
- A \`timeline\` chart for phases (start/end in weeks).
- A \`progress\` chart for feature readiness by phase.
- A markdown table mapping features to phase, priority, and owner.`,
    "user-research": `VISUAL MANDATE — User Research MUST contain:
- A markdown persona matrix (Persona | Primary Job | Pain | Motivation | Channels).
- A \`bar\` chart of pain-point severity across personas.
- A \`donut\` chart for segment distribution.`,
    "prd": `VISUAL MANDATE — PRD MUST contain:
- A markdown feature priority table (Feature | Priority | Target Phase | Acceptance).
- A \`metrics\` chart for success metrics/KPIs.
- A \`progress\` chart for feature readiness.`,
    "features": `VISUAL MANDATE — Feature doc MUST contain:
- A markdown feature summary table with priority and status.
- A \`progress\` chart of feature readiness.
- A \`bar\` chart of effort estimates per feature.`,
    "architecture": `VISUAL MANDATE — Architecture MUST contain:
- A markdown table mapping modules to responsibilities and dependencies.
- An ASCII diagram inside a triple-backtick code block showing component relationships.
- A \`progress\` chart for subsystem maturity.`,
    "technical": `VISUAL MANDATE — Technical doc MUST contain:
- A markdown data-model table (Entity | Fields | Relations).
- An ASCII/tree diagram of the system layout.
- A \`metrics\` chart for non-functional targets (latency, throughput, uptime).`,
    "api": `VISUAL MANDATE — API ref MUST contain:
- A markdown endpoint table (Method | Path | Auth | Description).
- A markdown error-code reference table.`,
    "handoff": `VISUAL MANDATE — Handoff MUST contain:
- A \`timeline\` chart of phases.
- A markdown table of owners per workstream.
- A \`progress\` chart of readiness.`,
    "developer": `VISUAL MANDATE — Dev Notes MUST contain:
- A markdown table of environment variables / config.
- An ASCII directory tree of the repo.
- A \`metrics\` chart of build/test/lint targets if applicable.`,
    "onboarding": `VISUAL MANDATE — Onboarding MUST contain:
- A \`timeline\` chart of onboarding steps (in minutes).
- A \`progress\` chart of onboarding completion milestones.
- A markdown troubleshooting table.`,
  }
  return map[docType] ?? ""
}

// ─── Dependency Checker ───────────────────────────────────────────────────────
// Returns a human-readable error string if required upstream data is missing,
// or null if all dependencies are satisfied.
export function checkDependencies(docType: string, p: any): string | null {
  const hasIdea      = !!p.idea?.problemStatement
  const hasArch      = (p.architectureVersions?.length ?? 0) > 0
  const hasFeatures  = (p.featureSpecVersions?.length ?? 0) > 0
  const hasTech      = (p.technicalDesignVersions?.length ?? 0) > 0
  const hasPhases    = (p.phasePlanVersions?.length ?? 0) > 0
  const hasProdDef   = !!p.productDefinition

  const missing: string[] = []

  if (!hasIdea) {
    return "Please fill in the Idea page (Problem Statement, Target Audience, Business Model) before generating documents."
  }

  switch (docType) {
    case "prd":
      if (!hasProdDef) missing.push("Product Definition (run Generate All or Architecture step)")
      break
    case "api":
    case "technical":
    case "developer":
      if (!hasTech)    missing.push("Technical Design (run the Technical Design step first)")
      if (!hasArch)    missing.push("Architecture (run the Architecture step first)")
      break
    case "features":
      if (!hasFeatures) missing.push("Feature Specs (run the Features step first)")
      break
    case "architecture":
      if (!hasArch)    missing.push("System Architecture (run the Architecture step first)")
      break
    case "handoff":
      if (!hasArch)    missing.push("Architecture (run the Architecture step first)")
      if (!hasPhases)  missing.push("Development Phases (run the Phases step first)")
      break
    case "arc42":
      if (!hasArch)  missing.push("System Architecture (run the Architecture step first)")
      if (!hasTech)  missing.push("Technical Design (run the Technical Design step first)")
      break
    case "onboarding":
      // Only needs idea — already checked above
      break
    case "business-plan":
    case "investor":
      if (!hasProdDef) missing.push("Product Definition (run Analysis first)")
      break
    case "pitch-deck":
      if (!hasProdDef) missing.push("Product Definition (run Analysis first)")
      break
    case "competitive":
      if (!hasProdDef) missing.push("Product Definition (run Analysis first)")
      break
    case "gtm-plan":
    case "pricing":
    case "revenue-model":
      if (!hasProdDef) missing.push("Product Definition (run Analysis first)")
      break
    case "risk-register":
      if (!hasProdDef) missing.push("Product Definition (run Analysis first)")
      break
    case "stakeholder":
      if (!hasProdDef) missing.push("Product Definition (run Analysis first)")
      break
    case "product-roadmap":
      if (!hasPhases) missing.push("Development Phases (run the Phases step first)")
      if (!hasFeatures) missing.push("Feature Specs (run the Features step first)")
      break
    case "user-research":
      // Only needs idea
      break
  }

  if (missing.length === 0) return null
  return `Missing required data to generate this document:\n• ${missing.join("\n• ")}\n\nGo to the project studio and run these steps first, or click Generate All to build the full pipeline.`
}

// ─── Document Titles ──────────────────────────────────────────────────────────
// Helper to safely parse analysis JSON from providerId
function getAnalysis(p: any): any {
  try {
    const run = p.analysisRuns?.[0]
    if (run?.providerId) return JSON.parse(run.providerId)
  } catch {}
  return null
}

export const DOC_TITLES: Record<string, string> = {
  prd:              "Product Requirements Document",
  api:              "API Reference",
  technical:        "Technical Specification",
  onboarding:       "User Onboarding Guide",
  architecture:     "Architecture Documentation",
  features:         "Feature Documentation Pack",
  handoff:          "Developer Handoff Guide",
  developer:        "Developer Implementation Notes",
  arc42:            "arc42 Architecture Document",
  "business-plan":  "Business Plan",
  "pitch-deck":     "Pitch Deck Content",
  "competitive":    "Competitive Analysis Report",
  "investor":       "Investor Summary",
  "gtm-plan":       "Go-to-Market Plan",
  "pricing":        "Pricing Strategy",
  "revenue-model":  "Revenue Model",
  "risk-register":  "Risk Register",
  "stakeholder":    "Stakeholder Report",
  "product-roadmap":"Product Roadmap Document",
  "user-research":  "User Research Brief",
}

// ─── Document Prompts ─────────────────────────────────────────────────────────
export const DOC_PROMPTS: Record<string, (p: any) => string> = {

  prd: (p) => `Write a complete Product Requirements Document (PRD) for "${p.name}".
Use the actual features, modules, and business logic from the data below.

PROJECT: ${p.name}
CATEGORY: ${p.category ?? "SaaS"}
PROBLEM: ${p.idea?.problemStatement ?? "Not specified"}
TARGET AUDIENCE: ${p.idea?.targetAudience ?? "Not specified"}
BUSINESS MODEL: ${p.idea?.businessModel ?? "Not specified"}
KEY FEATURES: ${p.featureSpecVersions?.[0]?.specs?.slice(0, 12).map((s: any) => s.title).join(", ") ?? "Not generated yet"}
MODULES: ${p.architectureVersions?.[0]?.nodes?.filter((n: any) => !n.parentId).map((n: any) => n.label).join(", ") ?? "Not generated yet"}

Return JSON: { "sections": [ { "title": "...", "content": "..." } ] }

Required sections (emit each EXACTLY ONCE — use these exact titles so pre-built visuals land in the right place):
- Document Overview (audience / author role / date / version / purpose — pre-built project metrics land here)
- Problem Statement
- Target Users & Personas
- User Stories (As a / I want / So that — a table, pre-built)
- Product Goals
- Success Metrics (pre-built table — write a short paragraph above it explaining the north-star metric)
- In-Scope Features
- Out-of-Scope
- Feature Requirements (pre-built tables + your detailed per-feature description with acceptance criteria "Given / When / Then")
- User Roles
- Non-Functional Requirements
- Dependencies & Constraints
- Timeline & Milestones
- Open Questions (pre-built table — add a short paragraph framing why these are still open)
Be specific to ${p.name}. No generic boilerplate.`,

  api: (p) => {
    const td = p.technicalDesignVersions?.[0]
    const apiGroups = td?.apiGroups ?? []
    const apiJson = JSON.stringify(
      apiGroups.map((g: any) => ({
        name: g.name,
        description: g.description ?? null,
        endpoints: (g.endpoints ?? []).map((e: any) => ({
          method: e.method,
          path: e.path,
          description: e.description ?? null,
          auth: e.auth,
          roles: e.roles,
        })),
      })),
      null, 2
    )
    const modelsJson = JSON.stringify(
      (td?.dataModels ?? []).map((m: any) => ({
        name: m.name,
        fields: m.fields ?? null,
        relations: m.relations ?? null,
      })),
      null, 2
    )
    return `Write a COMPLETE and EXHAUSTIVE API Reference for "${p.name}". Every endpoint in the input MUST be documented — do not skip any, do not merge them.

PROJECT: ${p.name}
TECH STACK: ${p.idea?.techPrefs ?? "Next.js, TypeScript, PostgreSQL, Prisma"}
AUTH MODEL: ${p.productDefinition?.userRoles?.map((r: any) => r.name).join(", ") ?? "Standard JWT"}

API GROUPS & ENDPOINTS (full payload — cover every one):
${apiJson}

DATA MODELS (use real field names in request/response examples):
${modelsJson}

Return JSON: { "sections": [ { "title": "...", "content": "..." } ] }

Required sections (emit each EXACTLY ONCE, in this order — titles MUST match so pre-built blocks land):
- Document Overview (strict cover block: Audience, Author, Date, Version, Purpose — one field per line)
- Executive Summary (100–140 word TL;DR: who this ref is for, what's covered, auth model, base URL, versioning stance)
- API Overview (pre-built endpoint summary table + method distribution chart — write 1 paragraph about base URL + conventions above them)
- Versioning & Deprecation (pre-built policy block — short paragraph framing the promise to developers)
- Authentication (pre-built auth donut + sequence diagram — 1 paragraph on token flow, expiry, refresh)
- Pagination (pre-built pattern)
- Idempotency (pre-built pattern)
- Rate Limits & Quotas (write concrete numbers tied to user roles)
- Test Environment (pre-built sandbox info)
- SDK & Code Samples (pre-built samples block — 1 paragraph intro)
- One section per API group from the input. Each must have:
    - A short paragraph describing what the group does
    - Detail blocks per endpoint: "**METHOD /path**" heading, description, required auth/roles, request body schema (real field names), response schema, endpoint-specific error codes
    - The pre-built endpoint table + ER diagram will be injected automatically
- Error Reference (pre-built error table — no other content needed)
- Data Models (pre-built data model table + ER diagram — 1 paragraph intro)
- Webhooks / Events — only if applicable
- Changelog (pre-built stub)

Do NOT summarise. Do NOT skip endpoints. Every endpoint gets its own detail block in its group section.`
  },

  technical: (p) => `Write a complete Technical Specification for "${p.name}".

PROJECT: ${p.name}
TECH STACK: ${p.idea?.techPrefs ?? "Next.js, TypeScript, PostgreSQL, Prisma"}
DATA MODELS: ${p.technicalDesignVersions?.[0]?.dataModels?.map((m: any) => m.name).join(", ") ?? "Not generated yet"}
SERVICES: ${p.technicalDesignVersions?.[0]?.services?.map((s: any) => s.name).join(", ") ?? "Not generated yet"}
BACKGROUND JOBS: ${p.technicalDesignVersions?.[0]?.jobs?.map((j: any) => j.name + " [" + j.trigger + "]").join(", ") ?? "Not generated yet"}

Return JSON: { "sections": [ { "title": "...", "content": "..." } ] }

Required sections (emit each EXACTLY ONCE, in this order):
- Document Overview (strict cover block: Audience, Author, Date, Version, Purpose — one field per line; then 1 sentence on stack / scale / posture)
- Executive Summary (100–140 word TL;DR: the core architecture decisions, stack, non-functional targets, and the single biggest risk)
- System Architecture (pre-built mermaid flowchart — 1 paragraph on the core flow)
- Technology Stack (markdown table per layer: Layer | Choice | Rationale)
- Data Models (pre-built data model table + ER diagram — 1 paragraph)
- Services (pre-built services table + class diagram — 1 paragraph)
- API Request Flow (pre-built sequence diagram — 1 paragraph)
- Background Jobs (pre-built jobs table — 1 paragraph)
- Security Design (auth, RBAC, validation, secrets, encryption — prose)
- Observability (pre-built observability plan)
- Testing Strategy (pre-built strategy table — 1 paragraph framing the coverage bar)
- Performance Budgets (pre-built perf table — 1 paragraph)
- Disaster Recovery (pre-built DR table)
- Cost Model (pre-built cost table — 1 paragraph on bottlenecks to watch)
- Scalability & Growth (prose — how each tier unlocks the next)
- Deployment Architecture (prose — CI/CD, environments, zero-downtime deploy)
- Development Conventions (naming, folders, commits, PR process)
- AI-Accelerated Build Path (1 short paragraph: this project ships with a Prompt Pack — a master system prompt, architecture / data / API / auth / UI / testing convention prompts, and one structured build prompt per feature with acceptance criteria — that lets engineers implement features inside Cursor / Claude / v0 / Bolt without restating context. Pack location: Prompt Studio in this project, downloadable as ZIP.)`,

  onboarding: (p) => `Write a complete User Onboarding Guide for "${p.name}".

PROJECT: ${p.name}
TARGET USERS: ${p.idea?.targetAudience ?? "SaaS users"}
CORE FEATURES: ${p.featureSpecVersions?.[0]?.specs?.slice(0, 8).map((s: any) => s.title).join(", ") ?? "Not generated yet"}
BUSINESS MODEL: ${p.idea?.businessModel ?? "Subscription"}

Return JSON: { "sections": [ { "title": "...", "content": "..." } ] }

Required sections (emit each EXACTLY ONCE):
- Document Overview (strict cover block: Audience, Author, Date, Version, Purpose — one field per line)
- Executive Summary (100–140 word TL;DR: what the user will learn, time to first value, prerequisites, support path)
- Welcome & What ${p.name} Does For You (1 paragraph)
- 60-Second Quickstart (pre-built block — the absolute-minimum path to value in 60 seconds)
- Getting Started (15-minute setup checklist — expands on Quickstart)
- Your First [Core Action in ${p.name}]
- Feature Walkthroughs (one per core feature — pre-built feature table + per-feature step-by-step)
- Use-Case Recipes (pre-built recipes block — short intro paragraph)
- Account & Settings
- Tips & Power User Shortcuts
- FAQ (10+ specific questions with answers, grounded in the actual product)
- Troubleshooting (pre-built table)
- Getting Help`,

  architecture: (p) => `Write complete Architecture Documentation for "${p.name}".
Use actual module names, service names, and data relationships from the project data.

PROJECT: ${p.name}
MODULES: ${p.architectureVersions?.[0]?.nodes?.filter((n: any) => !n.parentId).map((n: any) => n.label).join(", ") ?? "Not generated yet"}
SUBMODULES: ${p.architectureVersions?.[0]?.nodes?.filter((n: any) => !!n.parentId).map((n: any) => n.label).join(", ") ?? ""}
SERVICES: ${p.technicalDesignVersions?.[0]?.services?.map((s: any) => s.name + ": " + s.responsibility).join("; ") ?? "Not generated yet"}
DATA MODELS: ${p.technicalDesignVersions?.[0]?.dataModels?.map((m: any) => m.name).join(", ") ?? "Not generated yet"}
BACKGROUND JOBS: ${p.technicalDesignVersions?.[0]?.jobs?.map((j: any) => j.name + " [" + j.trigger + "]").join(", ") ?? "Not generated yet"}

Return JSON: { "sections": [ { "title": "...", "content": "..." } ] }

Required sections (emit each EXACTLY ONCE, in this order):
- Document Overview (strict cover block: Audience, Author, Date, Version, Purpose — one field per line; then 1 sentence framing the system's purpose)
- Executive Summary (100–140 word TL;DR: the architectural shape in plain words, key decisions, quality targets, biggest risk)
- System Context (C4) (pre-built C4 context diagram — 1 paragraph on external actors + systems)
- Container View (C4) (pre-built container diagram — 1 paragraph on how web / API / DB / queue talk)
- System Overview (pre-built module flowchart — 1 paragraph)
- Module Map & Dependencies (pre-built module table — for each module: what it owns, what it depends on, what depends on it)
- Service Architecture (pre-built service table + class diagram — per-service inputs/outputs/failure behavior)
- Data Architecture (pre-built ER diagram + data model table — paragraph on ownership boundaries + read/write patterns)
- Request Flow (pre-built sequence diagram)
- Quality Attributes (pre-built table — 1 paragraph on the non-functional contract)
- Architecture Decision Records (ADRs) (list 5–8 decisions in this format: "**ADR-1: <title>** — Context / Decision / Alternatives considered / Consequences. Use real tech choices from the input.")
- Integration Map (3rd-party services + fallback behavior)
- Worker & Queue Architecture
- Permissions & Access Control (pre-built role table + permissions matrix — paragraph)
- System Boundaries (prose)`,

  features: (p) => `Write a complete Feature Documentation Pack for "${p.name}".
Document every feature so a developer can build it without asking follow-up questions.

PROJECT: ${p.name}
FEATURES: ${p.featureSpecVersions?.[0]?.specs?.map((s: any) => s.title).join(", ") ?? "Not generated yet"}
USER ROLES: ${p.productDefinition?.userRoles?.map((r: any) => r.name).join(", ") ?? "Not generated yet"}
ADMIN ROLES: ${p.productDefinition?.adminRoles?.map((r: any) => r.name).join(", ") ?? "Not generated yet"}
CORE MODULES: ${p.architectureVersions?.[0]?.nodes?.filter((n: any) => !n.parentId).map((n: any) => n.label).join(", ") ?? "Not generated yet"}

Return JSON: { "sections": [ { "title": "...", "content": "..." } ] }

Required sections (emit each EXACTLY ONCE):
- Document Overview (strict cover block: Audience, Author, Date, Version, Purpose — one field per line)
- Executive Summary (100–140 word TL;DR: what the product does, core user flows covered, feature count by priority, areas flagged risky)
- Feature Index (pre-built feature table + priority bar chart — 1 paragraph)
- Feature Distribution (pre-built module donut — 1 paragraph)
- Core Modules (pre-built module table + architecture mermaid — 1 paragraph)
- Critical Path Features (for top 3 features: full workflow + Acceptance Criteria as "Given <state>, When <action>, Then <outcome>" block — 4–6 criteria per feature)
- Authentication & Authorization Features
- Core Workflow Features (step-by-step per feature with validations + states)
- Admin Control Features
- Edge Cases & Error States (network failures, concurrent ops, rate limits)
- Feature Interaction Map (which features unlock others — list)
- Permissions Matrix (pre-built role × feature table — short framing paragraph)
- Analytics Events (pre-built event table — short paragraph on how to instrument)
- Future Feature Roadmap`,

  handoff: (p) => `Write a complete Developer Handoff Guide for "${p.name}".
Write as the architect handing off to a new developer joining the project.

PROJECT: ${p.name}
TECH STACK: ${p.idea?.techPrefs ?? "Next.js, TypeScript, PostgreSQL, Prisma"}
MODULES: ${p.architectureVersions?.[0]?.nodes?.filter((n: any) => !n.parentId).map((n: any) => n.label).join(", ") ?? "Not generated yet"}
DATA MODELS: ${p.technicalDesignVersions?.[0]?.dataModels?.map((m: any) => m.name).join(", ") ?? "Not generated yet"}
PHASES: ${p.phasePlanVersions?.[0]?.phases?.map((ph: any) => `Phase ${ph.phaseNumber}: ${ph.name}`).join(", ") ?? "Not generated yet"}

Return JSON: { "sections": [ { "title": "...", "content": "..." } ] }

Required sections (emit each EXACTLY ONCE):
- Document Overview (strict cover block: Audience, Author, Date, Version, Purpose — one field per line; then 1 sentence framing the handoff)
- Executive Summary (100–140 word TL;DR: state of the codebase, what the next lead needs to know on day one, the 3 biggest risks, first decisions required)
- Project Setup Checklist (every command + every env var name, step by step)
- Codebase Structure (pre-built module table + architecture mermaid — 1 paragraph per root folder)
- Development Workflow (pre-built phase table + gantt — plus branch → build → PR → deploy)
- Release & Rollback (pre-built process)
- Key Architecture Decisions (5–8 locked decisions + why + alternatives rejected)
- Database Operations (pre-built data model table — plus migrations, rollback, query conventions)
- API Conventions & Patterns (auth check + validation + error format + a runnable TypeScript code template)
- On-call Runbook (pre-built top-incidents playbook — 1 paragraph framing the on-call rotation)
- Contact Matrix (pre-built matrix — fill owners in with "[Founder]" placeholder if unknown)
- First 2-Week Quick Wins (pre-built starter backlog — 1 paragraph)
- AI Prompt Pack Handoff (1 paragraph: "For AI-accelerated implementation, hand the new developer the project's Prompt Pack — it contains a master system prompt, convention prompts (architecture, data, API, auth, UI, testing), and one structured build prompt per feature with acceptance criteria. Open Prompt Studio and click Download ZIP, or paste files directly into Cursor / Claude / v0 / Bolt.")
- Known Gotchas & Footguns (non-obvious behaviors that will confuse new devs)
- Testing & QA Checklist`,

  developer: (p) => {
    const td = p.technicalDesignVersions?.[0]
    const modelsJson = JSON.stringify(
      (td?.dataModels ?? []).map((m: any) => ({
        name: m.name,
        fields: m.fields ?? null,
        relations: m.relations ?? null,
        indexes: m.indexes ?? null,
        notes: m.notes ?? null,
      })),
      null, 2
    )
    const servicesJson = JSON.stringify(
      (td?.services ?? []).map((s: any) => ({
        name: s.name,
        responsibility: s.responsibility ?? null,
        dependencies: s.dependencies ?? [],
      })),
      null, 2
    )
    const jobsJson = JSON.stringify(
      (td?.jobs ?? []).map((j: any) => ({
        name: j.name,
        trigger: j.trigger ?? null,
        description: j.description ?? null,
        retries: j.retries ?? 3,
      })),
      null, 2
    )
    const modulesJson = JSON.stringify(
      (p.architectureVersions?.[0]?.nodes ?? []).map((n: any) => ({
        label: n.label,
        parent: n.parentId ? (p.architectureVersions[0].nodes.find((x: any) => x.id === n.parentId)?.label ?? null) : null,
      })),
      null, 2
    )
    const phasesJson = JSON.stringify(
      (p.phasePlanVersions?.[0]?.phases ?? []).map((ph: any) => ({
        number: ph.phaseNumber,
        name: ph.name,
        weeks: ph.estimatedWeeks,
        milestones: ph.milestones ?? [],
        risks: ph.risks ?? [],
      })),
      null, 2
    )
    const featuresJson = JSON.stringify(
      (p.featureSpecVersions?.[0]?.specs ?? []).map((s: any) => ({
        title: s.title,
        priority: s.priority ?? null,
        scope: s.scope ?? null,
        module: s.module ?? null,
        description: s.purpose ?? null,
      })),
      null, 2
    )
    return `Write EXHAUSTIVE Developer Implementation Notes for "${p.name}". Cover every module, every data model, and every service in detail — no summaries, no "etc.", no placeholders.

PROJECT: ${p.name}
TECH STACK: ${p.idea?.techPrefs ?? "Next.js 14 (App Router), TypeScript, PostgreSQL, Prisma"}

MODULES (full architecture):
${modulesJson}

DATA MODELS (full schema — reference real field names throughout the doc):
${modelsJson}

SERVICES (full list):
${servicesJson}

API GROUPS (names for reference):
${JSON.stringify((td?.apiGroups ?? []).map((g: any) => ({ name: g.name, description: g.description ?? null, endpointCount: (g.endpoints ?? []).length })), null, 2)}

BACKGROUND JOBS:
${jobsJson}

FEATURES:
${featuresJson}

PHASE PLAN:
${phasesJson}

Return JSON: { "sections": [ { "title": "...", "content": "..." } ] }

Required sections (emit each EXACTLY ONCE — each grounded in the data above, not generic advice):
- Document Overview (strict cover block: Audience, Author, Date, Version, Purpose — one field per line)
- Executive Summary (100–140 word TL;DR: the implementation shape, week-by-week order, key conventions, performance gotchas)
- Implementation Order (Week | Feature | Depends on | Owner — mapped to real phases + features)
- Module Map (pre-built module table + architecture mermaid — plus prose: one paragraph per module covering purpose, key services, owned data models, integration points)
- Data Layer (pre-built data model table + ER diagram — plus Prisma conventions: workspace scoping, soft delete, indexes, N+1 prevention, with a code block template using one real model)
- API Route Template (auth → validate → DB → error → response, runnable TypeScript code block)
- Service Layer (pre-built services table + class diagram — plus per-service contract: inputs, outputs, failure modes, retry policy)
- Background Jobs (pre-built jobs table — plus registration / handler / status tracking / retry logic pattern)
- Error Handling & Logging (pre-built error pattern + taxonomy)
- Feature Flags (pre-built flag usage pattern)
- PR Review Checklist (pre-built checklist)
- Frontend Component Patterns (layout, data-fetching via SWR/useProjectApi, loading/error/empty states — reference real module names)
- Environment & Config (markdown table of every env var: name | purpose | where used | example)
- Repo Structure (ASCII directory tree reflecting the actual Next.js App Router layout)
- Performance & Gotchas (N+1 risks tied to specific models, generation timeouts, pagination strategy, known footguns)
- Testing Strategy (unit, integration, E2E with concrete examples from this codebase's modules)

Do NOT summarise any of the input lists.`
  },

  arc42: (p) => `Write an arc42 Architecture Document for "${p.name}" following the official arc42 template structure exactly.
arc42 is the industry-standard software architecture documentation template used by enterprise teams.

PROJECT: ${p.name}
CATEGORY: ${p.category ?? "SaaS"}
PROBLEM: ${p.idea?.problemStatement ?? "Not specified"}
TECH STACK: ${p.idea?.techPrefs ?? "Next.js, TypeScript, PostgreSQL, Prisma"}
MODULES: ${p.architectureVersions?.[0]?.nodes?.filter((n: any) => !n.parentId).map((n: any) => n.label).join(", ") ?? "Not generated yet"}
SERVICES: ${p.technicalDesignVersions?.[0]?.services?.map((s: any) => s.name + ": " + s.responsibility).join("; ") ?? "Not generated yet"}
DATA MODELS: ${p.technicalDesignVersions?.[0]?.dataModels?.map((m: any) => m.name).join(", ") ?? "Not generated yet"}
API GROUPS: ${p.technicalDesignVersions?.[0]?.apiGroups?.map((g: any) => g.name).join(", ") ?? "Not generated yet"}
BACKGROUND JOBS: ${p.technicalDesignVersions?.[0]?.jobs?.map((j: any) => j.name + " [" + j.trigger + "]").join(", ") ?? "Not generated yet"}

Return JSON: { "sections": [ { "title": "...", "content": "..." } ] }

Open with two cover sections, then the 12 arc42 sections:

- Document Overview (strict cover block: Audience, Author, Date, Version, Purpose — one field per line)
- Executive Summary (100–140 word TL;DR: system purpose in plain words, stack, quality goals, biggest constraint, biggest risk)

Then the arc42 template with these exact 12 sections:
1. Introduction and Goals — product purpose, quality goals, stakeholders
2. Architecture Constraints — technical & organizational constraints, conventions
3. System Scope and Context — external interfaces (Business Context + Technical Context)
4. Solution Strategy — fundamental decisions and how they address quality goals
5. Building Block View — Level 1 whitebox (top-level modules + responsibilities)
6. Runtime View — key runtime scenarios (user login, data flow, async job execution)
7. Deployment View — infrastructure, environments, deployment pipeline
8. Cross-cutting Concepts — security, logging, error handling, i18n, accessibility
9. Architecture Decisions — top 5 significant decisions (use ADR format: problem → options → decision → rationale)
10. Quality Requirements — quality scenarios and acceptance criteria per quality goal
11. Risks and Technical Debt — identified risks + mitigation + technical debt items
12. Glossary — key terms, domain language, abbreviations used in the system

Be specific to ${p.name}. Use actual module names, actual service names, real technology choices.`,

  "business-plan": (p) => {
    const a = getAnalysis(p)
    const research = p.researchRuns?.[0]
    return `Write a complete Business Plan for "${p.name}".
Use ALL the real data below. Write in easy, professional English. Be specific — no filler.

PROJECT: ${p.name}
CATEGORY: ${p.category ?? "SaaS"}
PROBLEM: ${p.idea?.problemStatement ?? "Not specified"}
TARGET AUDIENCE: ${p.idea?.targetAudience ?? "Not specified"}
BUSINESS MODEL: ${p.idea?.businessModel ?? "Not specified"}
KEY FEATURES: ${p.featureSpecVersions?.[0]?.specs?.slice(0, 10).map((s: any) => s.title).join(", ") ?? "Not specified"}
VISION: ${p.productDefinition?.vision ?? "Not generated"}
VALUE PROPOSITION: ${p.productDefinition?.valueProposition ?? "Not generated"}
SUCCESS METRICS: ${JSON.stringify(p.productDefinition?.successMetrics ?? [])}
DIFFERENTIATORS: ${JSON.stringify(p.productDefinition?.differentiators ?? [])}
CORE MODULES: ${p.productDefinition?.coreModules?.map((m: any) => m.name).join(", ") ?? "Not generated"}
USER ROLES: ${p.productDefinition?.userRoles?.map((r: any) => r.name).join(", ") ?? "Not generated"}
TAM: ${a?.tam?.tam ?? "Not analyzed"}
SAM: ${a?.tam?.sam ?? "Not analyzed"}
SOM: ${a?.tam?.som ?? "Not analyzed"}
MARKET MATURITY: ${a?.tam?.marketMaturity ?? "Not analyzed"}
GROWTH SIGNAL: ${a?.tam?.growthSignal ?? "Not analyzed"}
SWOT STRENGTHS: ${a?.swot?.strengths?.join("; ") ?? "Not analyzed"}
SWOT WEAKNESSES: ${a?.swot?.weaknesses?.join("; ") ?? "Not analyzed"}
SWOT OPPORTUNITIES: ${a?.swot?.opportunities?.join("; ") ?? "Not analyzed"}
SWOT THREATS: ${a?.swot?.threats?.join("; ") ?? "Not analyzed"}
PMF SCORE: ${a?.pmfScore?.score ?? "Not analyzed"}/100 — ${a?.pmfScore?.label ?? ""}
PMF MAIN STRENGTH: ${a?.pmfScore?.mainStrength ?? "Not analyzed"}
PMF MAIN BLOCKER: ${a?.pmfScore?.mainBlocker ?? "Not analyzed"}
COMPETITIVE POSITIONING: ${a?.competitivePositioning?.positionStatement ?? "Not analyzed"}
GO-TO-MARKET APPROACH: ${a?.goToMarketStrategy?.launchApproach ?? "Not analyzed"}
TARGET SEGMENT: ${a?.goToMarketStrategy?.targetSegment ?? "Not analyzed"}
PRICING STRATEGY: ${a?.goToMarketStrategy?.pricingStrategy ?? "Not analyzed"}
ACQUISITION CHANNELS: ${a?.goToMarketStrategy?.acquisitionChannels?.join(", ") ?? "Not analyzed"}
KEY RISKS: ${a?.riskMatrix?.slice(0, 5).map((r: any) => r.risk).join("; ") ?? "Not analyzed"}
DEVELOPMENT PHASES: ${p.phasePlanVersions?.[0]?.phases?.map((ph: any) => ph.name + " (" + ph.estimatedWeeks + "w)").join(", ") ?? "Not planned"}
COMPETITORS: ${research?.competitors?.slice(0, 6).map((c: any) => c.name).join(", ") ?? "Not researched"}
RESEARCH INSIGHTS: ${research?.insights?.slice(0, 5).map((i: any) => i.insight).join("; ") ?? "Not researched"}

Return JSON: { "sections": [ { "title": "...", "content": "..." } ] }

Required sections (200+ words each — detailed prose, not bullet summaries):
1. Executive Summary — what the product does, who it serves, why now, revenue model, market opportunity in 1 page
2. Product Snapshot (pre-built product attributes + project metrics — 1 paragraph intro)
3. Problem & Opportunity — the problem in depth, who feels it most, how they solve it today, why current solutions fail
4. Solution — what ${p.name} does differently, core value prop, key features, user experience
5. Target Market & Market Sizing — TAM/SAM/SOM with numbers, target persona, market maturity, growth signals
6. Target Users (pre-built role table)
7. Competitive Landscape (pre-built competitor table) — positioning statement, key differentiators, competitive moats
8. SWOT Analysis — strengths, weaknesses, opportunities, threats
9. Business Model & Revenue — pricing strategy, revenue streams, unit economics, monetization timeline
10. Go-to-Market Strategy — launch approach, acquisition channels, first-100-users plan, growth loops
11. Product Roadmap (pre-built timeline + phase duration chart) — milestones per phase, MVP scope vs future
12. Feature Summary (pre-built feature table + priority bar)
13. Team & Execution — roles needed, execution risks, key hires, build vs buy
14. Company & Legal (pre-built block — confirm placeholders before sharing)
15. Financial Projections — 3-year revenue assumptions, cost structure, break-even timeline
16. Risk Assessment & Mitigation — top 5 risks with specific mitigation strategies
17. Key Metrics & Success Criteria — north-star metric, leading indicators, monthly KPIs
18. Exit Strategy (pre-built block)
19. Appendix (pre-built raw analysis outputs)

Write like a founder presenting to investors. Professional, confident, data-backed.`
  },

  "pitch-deck": (p) => {
    const a = getAnalysis(p)
    return `Write Pitch Deck content for "${p.name}".
Each section = one slide. Write the slide headline + talking points/body content.

PROJECT: ${p.name}
PROBLEM: ${p.idea?.problemStatement ?? "Not specified"}
TARGET: ${p.idea?.targetAudience ?? "Not specified"}
BUSINESS MODEL: ${p.idea?.businessModel ?? "Not specified"}
VISION: ${p.productDefinition?.vision ?? "Not generated"}
VALUE PROPOSITION: ${p.productDefinition?.valueProposition ?? "Not generated"}
KEY FEATURES: ${p.featureSpecVersions?.[0]?.specs?.slice(0, 8).map((s: any) => s.title).join(", ") ?? "Not specified"}
DIFFERENTIATORS: ${JSON.stringify(p.productDefinition?.differentiators ?? [])}
TAM: ${a?.tam?.tam ?? "N/A"} | SAM: ${a?.tam?.sam ?? "N/A"} | SOM: ${a?.tam?.som ?? "N/A"}
PMF SCORE: ${a?.pmfScore?.score ?? "N/A"}/100
COMPETITIVE POSITION: ${a?.competitivePositioning?.positionStatement ?? "N/A"}
GO-TO-MARKET: ${a?.goToMarketStrategy?.launchApproach ?? "N/A"}
PRICING: ${a?.goToMarketStrategy?.pricingStrategy ?? "N/A"}
RISKS: ${a?.riskMatrix?.slice(0, 3).map((r: any) => r.risk).join("; ") ?? "N/A"}
PHASES: ${p.phasePlanVersions?.[0]?.phases?.map((ph: any) => ph.name).join(", ") ?? "N/A"}

Return JSON: { "sections": [ { "title": "...", "content": "..." } ] }

Required sections (each = 1 pitch slide, 100–200 words each):
1. Title Slide — product name, one-line description, category
2. The Problem — pain point in 3 clear bullets, who suffers, current cost
3. The Solution — what you built, how it works, key differentiator in one sentence
4. How It Works — 3-step product walkthrough
5. Product (pre-built product snapshot + metrics)
6. Market Opportunity — TAM/SAM/SOM numbers, growth rate
7. Why Now (pre-built block — add a paragraph connecting market timing to the product)
8. Business Model — revenue model, pricing tiers, unit economics
9. Competition (pre-built competitor table — 1 paragraph)
10. Moat (pre-built moat table — 1 paragraph on compounding advantage)
11. Competitive Advantage — positioning map, why you win
12. Go-to-Market — first 100 users strategy, acquisition channels, growth playbook
13. Roadmap (pre-built timeline + gantt)
14. Product Scope (pre-built feature table + priority chart)
15. Market Insights (pre-built insights table if research exists — otherwise omit)
16. Traction & Validation — PMF indicators, early signals, research findings
17. The Ask (pre-built block — fill in raise amount before sharing)
18. Use of Funds (pre-built table — tune % to the raise)
19. Team & Next Milestones — roles needed, what you're building towards
20. Summary & Call to Action — one paragraph that makes investors want to talk

Write like a confident, data-driven founder. Each slide should stand alone.`
  },

  "competitive": (p) => {
    const a = getAnalysis(p)
    const research = p.researchRuns?.[0]
    return `Write a Competitive Analysis Report for "${p.name}".

PROJECT: ${p.name}
CATEGORY: ${p.category ?? "SaaS"}
PROBLEM: ${p.idea?.problemStatement ?? "Not specified"}
TARGET: ${p.idea?.targetAudience ?? "Not specified"}
DIFFERENTIATORS: ${JSON.stringify(p.productDefinition?.differentiators ?? [])}
COMPETITIVE POSITION: ${a?.competitivePositioning?.positionStatement ?? "Not analyzed"}
CURRENT STRENGTHS: ${a?.competitivePositioning?.currentStrengths?.join("; ") ?? "N/A"}
NEAR-TERM DIFFERENTIATORS: ${a?.competitivePositioning?.nearTermDifferentiators?.join("; ") ?? "N/A"}
FUTURE MOATS: ${a?.competitivePositioning?.futureMoatCandidates?.join("; ") ?? "N/A"}
VULNERABILITIES: ${a?.competitivePositioning?.vulnerabilities?.join("; ") ?? "N/A"}
PORTER'S 5 FORCES: ${a?.portersFiveForces ? JSON.stringify(Object.entries(a.portersFiveForces).map(([k, v]: any) => k + ": " + v.score + "/10 — " + v.reasoning?.slice(0, 80))) : "N/A"}
SWOT: Strengths: ${a?.swot?.strengths?.join("; ") ?? "N/A"} | Weaknesses: ${a?.swot?.weaknesses?.join("; ") ?? "N/A"}
COMPETITORS: ${research?.competitors?.map((c: any) => c.name + " (score: " + c.opportunityScore + ") — Strengths: " + c.strengths?.join(", ") + " | Weaknesses: " + c.weaknesses?.join(", ")).join("\n") ?? "Not researched"}
MARKET GAPS: ${research?.gaps?.map((g: any) => g.feature + " — " + g.opportunity).join("; ") ?? "N/A"}
RESEARCH INSIGHTS: ${research?.insights?.map((i: any) => i.insight).join("; ") ?? "N/A"}

Return JSON: { "sections": [ { "title": "...", "content": "..." } ] }

Required sections (200+ words each):
1. Executive Summary — competitive landscape overview, your position, key finding
2. Market Overview — market size, maturity, key trends, growth dynamics
3. Competitive Landscape (pre-built competitor table — plus per-competitor detailed profile: what they do, pricing, strengths, weaknesses, target market, market share estimate)
4. Pricing Comparison (pre-built table — 1 paragraph framing where our pricing sits)
5. Feature Comparison Matrix (pre-built matrix — 1 paragraph on what we uniquely cover)
6. Market Gaps & Insights (pre-built insights table if research exists — plus unserved needs, white space, areas competitors ignore)
7. Our Feature Set (pre-built feature table + priority chart)
8. Porter's 5 Forces — each force explained with score and strategic implication
9. SWOT Analysis — your product's strengths, weaknesses, opportunities, threats in market context
10. Positioning Analysis — where you sit, positioning statement, differentiation strategy
11. Competitive Moats — current advantages, near-term moats to build, long-term defensibility
12. Threat Assessment — biggest competitive threats, new entrants risk, substitution risk
13. Win / Loss Framework (pre-built framework — 1 paragraph)
14. Strategic Recommendations — what to build first, what to avoid, how to defend position

Write as a strategy consultant. Evidence-based, professional, specific to ${p.name}.`
  },

  "investor": (p) => {
    const a = getAnalysis(p)
    return `Write an Investor Summary (One-Pager) for "${p.name}".
This should be a concise, compelling document an investor reads in 2 minutes.

PROJECT: ${p.name}
CATEGORY: ${p.category ?? "SaaS"}
PROBLEM: ${p.idea?.problemStatement ?? "Not specified"}
TARGET: ${p.idea?.targetAudience ?? "Not specified"}
BUSINESS MODEL: ${p.idea?.businessModel ?? "Not specified"}
VISION: ${p.productDefinition?.vision ?? "Not generated"}
VALUE PROPOSITION: ${p.productDefinition?.valueProposition ?? "Not generated"}
DIFFERENTIATORS: ${JSON.stringify(p.productDefinition?.differentiators ?? [])}
TAM: ${a?.tam?.tam ?? "N/A"} | SAM: ${a?.tam?.sam ?? "N/A"} | SOM: ${a?.tam?.som ?? "N/A"}
PMF SCORE: ${a?.pmfScore?.score ?? "N/A"}/100 — ${a?.pmfScore?.label ?? ""}
COMPETITIVE POSITION: ${a?.competitivePositioning?.positionStatement ?? "N/A"}
GO-TO-MARKET: ${a?.goToMarketStrategy?.launchApproach ?? "N/A"}
PRICING: ${a?.goToMarketStrategy?.pricingStrategy ?? "N/A"}
KEY METRICS: ${JSON.stringify(p.productDefinition?.successMetrics ?? [])}
OVERALL VIABILITY: ${a?.overallScore ?? "N/A"}/100

Return JSON: { "sections": [ { "title": "...", "content": "..." } ] }

Required sections (concise but compelling):
1. Company Overview — what you're building, one paragraph
2. Product Snapshot (pre-built attributes + metrics)
3. The Problem — 3 sentences max, clear pain point
4. The Solution — what the product does, unique angle
5. Market Opportunity — TAM/SAM/SOM, market growth, timing
6. Competitive Edge — 3–4 bullet points, what makes you different
7. Competitive Landscape (pre-built competitor table)
8. Traction & PMF Signals — PMF score, validation data, early signals
9. Go-to-Market Phases (pre-built timeline + duration chart)
10. Feature Scope (pre-built feature table + donut)
11. Business Model — how you make money, pricing, unit economics
12. Key Metrics to Track — north star metric, 4–5 KPIs
13. The Ask (pre-built block — fill numbers before sending)
14. Use of Funds (pre-built table)
15. Milestones to Next Round (pre-built)
16. Founders (pre-built — fill bios before sending)

Write like a confident founder. Every sentence should earn its place.`
  },

  "gtm-plan": (p) => {
    const a = getAnalysis(p)
    const research = p.researchRuns?.[0]
    return `Write a detailed Go-to-Market Plan for "${p.name}".
Use ALL the real data below. Easy professional English.

PROJECT: ${p.name}
CATEGORY: ${p.category ?? "SaaS"}
TARGET AUDIENCE: ${p.idea?.targetAudience ?? "Not specified"}
BUSINESS MODEL: ${p.idea?.businessModel ?? "Not specified"}
VALUE PROPOSITION: ${p.productDefinition?.valueProposition ?? "Not generated"}
DIFFERENTIATORS: ${JSON.stringify(p.productDefinition?.differentiators ?? [])}
GTM APPROACH: ${a?.goToMarketStrategy?.launchApproach ?? "N/A"}
TARGET SEGMENT: ${a?.goToMarketStrategy?.targetSegment ?? "N/A"}
ACQUISITION CHANNELS: ${a?.goToMarketStrategy?.acquisitionChannels?.join(", ") ?? "N/A"}
PRICING STRATEGY: ${a?.goToMarketStrategy?.pricingStrategy ?? "N/A"}
KEY METRICS: ${a?.goToMarketStrategy?.keyMetrics?.join(", ") ?? "N/A"}
EXPANSION DISCIPLINE: ${a?.goToMarketStrategy?.expansionDiscipline ?? "N/A"}
TAM: ${a?.tam?.tam ?? "N/A"} | SAM: ${a?.tam?.sam ?? "N/A"} | SOM: ${a?.tam?.som ?? "N/A"}
MARKET MATURITY: ${a?.tam?.marketMaturity ?? "N/A"}
COMPETITORS: ${research?.competitors?.slice(0, 5).map((c: any) => c.name).join(", ") ?? "N/A"}
PHASES: ${p.phasePlanVersions?.[0]?.phases?.map((ph: any) => ph.name + " (" + ph.estimatedWeeks + "w)").join(", ") ?? "N/A"}
KEY FEATURES: ${p.featureSpecVersions?.[0]?.specs?.slice(0, 8).map((s: any) => s.title).join(", ") ?? "N/A"}

Return JSON: { "sections": [ { "title": "...", "content": "..." } ] }

Required sections (200+ words each):
1. GTM Executive Summary
2. Buyer Personas (pre-built table — plus per-persona detail: demographics, role, buying power, pain triggers)
3. User Segments (pre-built role table)
4. Positioning & Messaging — positioning statement, key messages per audience, elevator pitch
5. Channel Strategy — detailed plan for each acquisition channel
6. Channel Economics (pre-built CAC table — 1 paragraph per channel)
7. Sales Funnel (pre-built TOFU/MOFU/BOFU table — 1 paragraph on conversion targets)
8. GTM Timeline (pre-built timeline + gantt)
9. Phased Milestones (pre-built phase table + duration chart)
10. Launch Plan — pre-launch (waitlist, beta), launch day activities, first 30 days playbook
11. Launch Checklist (pre-built week-by-week table)
12. First 100 Users Strategy — specific tactics, founder-led sales approach
13. Content & SEO Strategy — pillars, keyword targets, publishing cadence
14. Partnerships & Distribution (pre-built — plus specific partnership targets)
15. Sales Process (B2B) — sales cycle, demo flow, objection handling, pricing negotiation
16. Growth Loops & Virality — built-in growth mechanics, referral program design
17. Metrics & KPIs — acquisition, activation, retention, revenue with targets
18. Product Surface (pre-built feature table)

Write as a growth strategist. Be specific to ${p.name}, not generic.`
  },

  "pricing": (p) => {
    const a = getAnalysis(p)
    const research = p.researchRuns?.[0]
    return `Write a detailed Pricing Strategy document for "${p.name}".

PROJECT: ${p.name}
BUSINESS MODEL: ${p.idea?.businessModel ?? "Not specified"}
TARGET AUDIENCE: ${p.idea?.targetAudience ?? "Not specified"}
KEY FEATURES: ${p.featureSpecVersions?.[0]?.specs?.slice(0, 12).map((s: any) => s.title).join(", ") ?? "N/A"}
CORE MODULES: ${p.productDefinition?.coreModules?.map((m: any) => m.name).join(", ") ?? "N/A"}
ADVANCED MODULES: ${p.productDefinition?.advancedModules?.map((m: any) => m.name).join(", ") ?? "N/A"}
USER ROLES: ${p.productDefinition?.userRoles?.map((r: any) => r.name).join(", ") ?? "N/A"}
PRICING STRATEGY: ${a?.goToMarketStrategy?.pricingStrategy ?? "N/A"}
TAM: ${a?.tam?.tam ?? "N/A"} | SOM: ${a?.tam?.som ?? "N/A"}
COMPETITORS: ${research?.competitors?.map((c: any) => c.name + " — " + c.strengths?.slice(0, 2).join(", ")).join("; ") ?? "N/A"}
BMC REVENUE STREAMS: ${a?.businessModelCanvas?.revenueStreams?.join(", ") ?? "N/A"}
BMC COST STRUCTURE: ${a?.businessModelCanvas?.costStructure?.join(", ") ?? "N/A"}

Return JSON: { "sections": [ { "title": "...", "content": "..." } ] }

Required sections (200+ words each):
1. Pricing Philosophy — value-based vs cost-based, positioning (premium/mid/value)
2. Product Snapshot (pre-built)
3. User Segments (pre-built)
4. Feature Matrix (pre-built feature table + priority chart)
5. Pricing Model — subscription tiers, usage-based, freemium analysis, hybrid options
6. Tier Design — Free/Starter/Pro/Enterprise: what's included, feature gates, usage limits
7. Pricing Table — suggested price points per tier with justification
8. Competitive Anchor (pre-built competitor pricing table — 1 paragraph on where we sit)
9. Willingness to Pay (pre-built signal table — 1 paragraph on what we still need to learn)
10. Unit Economics — estimated CAC, target LTV, LTV/CAC ratio, payback period
11. Free Trial vs Freemium — which model fits, conversion rate benchmarks, trial length recommendation
12. Discount Policy (pre-built)
13. Enterprise Path (pre-built)
14. Expansion Revenue — upsell triggers, upgrade paths, add-on pricing
15. Pricing Page Recommendations — how to present tiers, anchor pricing, CTA placement

Write as a SaaS pricing consultant. Data-driven, specific to ${p.name}.`
  },

  "revenue-model": (p) => {
    const a = getAnalysis(p)
    return `Write a Revenue Model document for "${p.name}".

PROJECT: ${p.name}
BUSINESS MODEL: ${p.idea?.businessModel ?? "Not specified"}
TARGET AUDIENCE: ${p.idea?.targetAudience ?? "Not specified"}
PRICING STRATEGY: ${a?.goToMarketStrategy?.pricingStrategy ?? "N/A"}
TAM: ${a?.tam?.tam ?? "N/A"} | SAM: ${a?.tam?.sam ?? "N/A"} | SOM: ${a?.tam?.som ?? "N/A"}
GROWTH SIGNAL: ${a?.tam?.growthSignal ?? "N/A"}
BMC REVENUE STREAMS: ${a?.businessModelCanvas?.revenueStreams?.join(", ") ?? "N/A"}
BMC COST STRUCTURE: ${a?.businessModelCanvas?.costStructure?.join(", ") ?? "N/A"}
BMC KEY RESOURCES: ${a?.businessModelCanvas?.keyResources?.join(", ") ?? "N/A"}
ACQUISITION CHANNELS: ${a?.goToMarketStrategy?.acquisitionChannels?.join(", ") ?? "N/A"}
SUCCESS METRICS: ${JSON.stringify(p.productDefinition?.successMetrics ?? [])}
PHASES: ${p.phasePlanVersions?.[0]?.phases?.map((ph: any) => ph.name + " (" + ph.estimatedWeeks + "w)").join(", ") ?? "N/A"}

Return JSON: { "sections": [ { "title": "...", "content": "..." } ] }

Required sections (200+ words each):
1. Revenue Model Overview — primary + secondary revenue streams, monetization philosophy
2. Product Snapshot (pre-built)
3. Feature Lines (pre-built feature table + donut)
4. User Segments (pre-built)
5. Unit Economics (pre-built LTV/CAC table — paragraph on what drives each lever)
6. Scenario Sensitivity (pre-built — paragraph framing which lever moves the base case most)
7. Cohort Retention (pre-built curve — paragraph on early intervention)
8. MRR Growth Model — 18-month MRR projection with assumptions
9. Year 1 Projections — monthly breakdown
10. Year 2–3 Projections — quarterly: users, revenue, team costs, infra
11. Cost Structure — fixed vs variable, cost per user
12. Path to Profitability (pre-built — paragraph on the trigger to re-raise)
13. Revenue Levers — what drives revenue up: pricing, upsells, new tiers, enterprise
14. Churn Analysis — expected rate by tier, retention strategies
15. Key Financial Metrics — north-star, monthly KPIs, investor metrics

Write as a CFO advising a SaaS founder. Be specific with numbers + assumptions.`
  },

  "risk-register": (p) => {
    const a = getAnalysis(p)
    return `Write a formal Risk Register document for "${p.name}".

PROJECT: ${p.name}
CATEGORY: ${p.category ?? "SaaS"}
IDENTIFIED RISKS: ${a?.riskMatrix?.map((r: any) => "Risk: " + r.risk + " | Category: " + r.category + " | Likelihood: " + r.likelihood + "/10 | Impact: " + r.impact + "/10 | Mitigation: " + (r.mitigation ?? "none specified")).join("\n") ?? "Not analyzed"}
SWOT THREATS: ${a?.swot?.threats?.join("; ") ?? "N/A"}
SWOT WEAKNESSES: ${a?.swot?.weaknesses?.join("; ") ?? "N/A"}
COMPETITIVE VULNERABILITIES: ${a?.competitivePositioning?.vulnerabilities?.join("; ") ?? "N/A"}
PHASES: ${p.phasePlanVersions?.[0]?.phases?.map((ph: any) => ph.name + " — risks: " + (ph.risks?.join(", ") ?? "none")).join("; ") ?? "N/A"}

Return JSON: { "sections": [ { "title": "...", "content": "..." } ] }

Required sections (200+ words each):
1. Risk Register Overview — purpose and methodology
2. Product Snapshot (pre-built)
3. Scoring Rubric (pre-built — 1 paragraph on why L × I framing)
4. Risk Register (pre-built enhanced table — add 1 paragraph per risk family framing the mitigation plan)
5. Mitigation Readiness (pre-built progress chart — 1 paragraph)
6. Phase Overview (pre-built phase table — ties risks to phase)
7. Market Risks — competitive threats, market timing, demand risks with mitigation
8. Technical Risks — scalability, security, third-party dependency, data risks
9. Execution Risks — team, timeline, scope creep, resource constraints
10. Financial Risks — funding, burn rate, pricing, customer concentration
11. Review Cadence (pre-built — how often + by whom)
12. Escalation Path — who gets paged at severity ≥ 15

Write as a risk professional. Every risk needs a specific, actionable mitigation.`
  },

  "stakeholder": (p) => {
    const a = getAnalysis(p)
    return `Write a Stakeholder Report for "${p.name}".
This is a non-technical summary for co-founders, advisors, and board members.

PROJECT: ${p.name}
CATEGORY: ${p.category ?? "SaaS"}
PROBLEM: ${p.idea?.problemStatement ?? "Not specified"}
TARGET: ${p.idea?.targetAudience ?? "Not specified"}
BUSINESS MODEL: ${p.idea?.businessModel ?? "Not specified"}
VISION: ${p.productDefinition?.vision ?? "Not generated"}
VALUE PROPOSITION: ${p.productDefinition?.valueProposition ?? "Not generated"}
OVERALL VIABILITY: ${a?.overallScore ?? "N/A"}/100 — ${a?.overallLabel ?? ""}
PMF SCORE: ${a?.pmfScore?.score ?? "N/A"}/100 — ${a?.pmfScore?.label ?? ""}
TAM: ${a?.tam?.tam ?? "N/A"} | SOM: ${a?.tam?.som ?? "N/A"}
SWOT STRENGTHS: ${a?.swot?.strengths?.slice(0, 3).join("; ") ?? "N/A"}
SWOT WEAKNESSES: ${a?.swot?.weaknesses?.slice(0, 3).join("; ") ?? "N/A"}
TOP RISKS: ${a?.riskMatrix?.slice(0, 3).map((r: any) => r.risk).join("; ") ?? "N/A"}
RECOMMENDATIONS: ${a?.strategicRecommendations?.slice(0, 3).map((r: any) => r.recommendation).join("; ") ?? "N/A"}
PHASES: ${p.phasePlanVersions?.[0]?.phases?.map((ph: any) => ph.name + " (" + ph.estimatedWeeks + "w)").join(", ") ?? "N/A"}
TOTAL BUILD TIME: ${p.phasePlanVersions?.[0]?.phases?.reduce((a: number, ph: any) => a + (ph.estimatedWeeks || 0), 0) ?? "N/A"} weeks
FEATURES: ${p.featureSpecVersions?.[0]?.specs?.length ?? 0} feature specs across ${p.architectureVersions?.[0]?.nodes?.length ?? 0} modules

Return JSON: { "sections": [ { "title": "...", "content": "..." } ] }

Required sections (150+ words each, no technical jargon):
1. Executive Overview — what we're building, why, for whom, in plain language
2. Document Overview (pre-built project metrics — 1-paragraph tl;dr of progress)
3. Wins Since Last Update (pre-built bullets — 1 paragraph framing)
4. Market Opportunity — market size, growth, timing
5. Product Status — what's planned so far, key milestones, current stage
6. Roadmap (pre-built timeline + gantt — 1 paragraph on where we are in the journey)
7. Phase Progress (pre-built phase table + readiness chart — paragraph per phase status)
8. Features Delivered (pre-built features-by-phase chart + table)
9. Viability Assessment — PMF score simply, overall viability rating, confidence level
10. Strengths & Advantages — top 3–4 things going for us
11. Key Risks & Challenges — top 3–4 risks, what we're doing about them
12. Competitive Position — where we stand, who we compete with, why we win
13. Development Timeline — narrative summary of the pre-built roadmap
14. Decisions Needed (pre-built RACI table — plus 1 paragraph framing urgency)
15. Strategic Recommendations — top 3–5 actions to take next, prioritised
16. Burn / Runway (pre-built table — fill figures before sending)
17. Next Update (pre-built date line)

Write for a smart businessperson who doesn't know the tech. Clear, confident, no buzzwords.`
  },

  "product-roadmap": (p) => {
    const a = getAnalysis(p)
    return `Write a Product Roadmap document for "${p.name}".

PROJECT: ${p.name}
FEATURES: ${p.featureSpecVersions?.[0]?.specs?.map((s: any) => s.title + " [" + s.module + "]").join(", ") ?? "N/A"}
MODULES: ${p.architectureVersions?.[0]?.nodes?.filter((n: any) => !n.parentId).map((n: any) => n.label).join(", ") ?? "N/A"}
PHASES: ${p.phasePlanVersions?.[0]?.phases?.map((ph: any) => "Phase " + ph.phaseNumber + ": " + ph.name + " (" + ph.estimatedWeeks + "w) — milestones: " + (ph.milestones?.join(", ") ?? "none") + " — risks: " + (ph.risks?.join(", ") ?? "none")).join("\n") ?? "N/A"}
TOTAL WEEKS: ${p.phasePlanVersions?.[0]?.phases?.reduce((a: number, ph: any) => a + (ph.estimatedWeeks || 0), 0) ?? "N/A"}
CORE MODULES: ${p.productDefinition?.coreModules?.map((m: any) => m.name + ": " + m.description).join("; ") ?? "N/A"}
ADVANCED MODULES: ${p.productDefinition?.advancedModules?.map((m: any) => m.name).join(", ") ?? "N/A"}
STRATEGIC RECOMMENDATIONS: ${a?.strategicRecommendations?.map((r: any) => (r.phase ?? r.priority) + ": " + r.recommendation).join("; ") ?? "N/A"}
SUCCESS METRICS: ${JSON.stringify(p.productDefinition?.successMetrics ?? [])}

Return JSON: { "sections": [ { "title": "...", "content": "..." } ] }

Required sections (200+ words each):
1. Overview (pre-built project metrics)
2. Vision (pre-built — 1 paragraph expanding the north star into a 12-month picture)
3. Roadmap Overview — strategy, timeline summary, what each phase achieves
4. Roadmap Timeline (pre-built timeline chart + gantt — 1 paragraph)
5. Themes & Non-Goals (pre-built table — 1 paragraph framing what we're deliberately not building this year)
6. Phases (pre-built phase table + duration chart)
7. Features by Phase (pre-built chart + feature table)
8. MVP Scope (Phase 1) — exact features + modules in scope, explicit out-of-scope, acceptance criteria
9. Phase 2 Scope — features to add, why in this order, dependencies
10. Phase 3+ Scope — growth features, advanced capabilities, integrations
11. Feature Priority Matrix — impact vs effort, must-have vs nice-to-have
12. Module Delivery Order — which modules first, dependency chain
13. Milestones & Deliverables — per-phase milestones, "done" definition
14. Risk & Dependencies — per-phase risks, cross-phase dependencies
15. Resource Requirements — team size per phase, skills, tools
16. Success Criteria per Phase — measurable goals to pass before the next phase
17. Release Cadence (pre-built — 1 paragraph)
18. Future Vision (6–12 months) — where we go after initial build

Write as a product manager. Be specific to ${p.name}.`
  },

  "user-research": (p) => {
    const a = getAnalysis(p)
    const research = p.researchRuns?.[0]
    // Helper to truncate large string fields so one bloated research run
    // doesn't blow the context window and fail the generation.
    const trim = (s: string | undefined, n: number) => (s ?? "").toString().slice(0, n)
    const competitorPatterns = Array.isArray(research?.deepResearchJson?.competitorPatterns)
      ? research.deepResearchJson.competitorPatterns.slice(0, 8).map((c: any) => trim(String(c), 160)).join("; ")
      : "N/A"
    const marketGaps = Array.isArray(research?.gaps)
      ? research.gaps.slice(0, 8).map((g: any) => `${trim(g.feature, 80)} — ${trim(g.opportunity, 140)}`).join("; ")
      : "N/A"
    const researchInsights = Array.isArray(research?.insights)
      ? research.insights.slice(0, 10).map((i: any) => trim(i.insight ?? i.title ?? "", 200)).filter(Boolean).join("; ")
      : "N/A"
    return `Write a User Research Brief for "${p.name}".

PROJECT: ${p.name}
PROBLEM: ${trim(p.idea?.problemStatement, 400)}
TARGET AUDIENCE: ${trim(p.idea?.targetAudience, 300)}
MAIN USER ACTION: ${trim(p.idea?.mainUserAction, 200)}
GEO MARKET: ${trim(p.idea?.geoMarket, 100)}
USER ROLES: ${p.productDefinition?.userRoles?.slice(0, 6).map((r: any) => `${r.name}: ${trim(r.description, 120)}`).join("; ") ?? "N/A"}
KEY FEATURES: ${p.featureSpecVersions?.[0]?.specs?.slice(0, 8).map((s: any) => s.title + (s.actor ? ` (actor: ${s.actor})` : "")).join(", ") ?? "N/A"}
PMF STRENGTH: ${trim(a?.pmfScore?.mainStrength, 200)}
PMF BLOCKER: ${trim(a?.pmfScore?.mainBlocker, 200)}
COMPETITOR PATTERNS: ${competitorPatterns}
MARKET GAPS: ${marketGaps}
RESEARCH INSIGHTS: ${researchInsights}

Return JSON: { "sections": [ { "title": "...", "content": "..." } ] }

Required sections (200+ words each):
1. Research Objectives — what we want to learn, key hypotheses to validate
2. Methodology (pre-built — confirm numbers, dates, recruiting source before sharing)
3. Personas (pre-built role table — plus Primary Persona deep-dive: role, demographics, goals, frustrations, tech comfort, a day in their life)
4. Secondary Personas — 2–3 additional user types with brief profiles
5. Research Insights (pre-built insights table — plus direct quotes from interviews, 3–5 per theme, clearly marked as quotes)
6. Jobs to be Done (pre-built framework table — plus narrative ranking 5–8 jobs by importance)
7. Pain Points Deep Dive — current pain points, severity, frequency, emotional impact, how users cope today
8. User Journey Map — awareness → consideration → sign-up → first value → habit → advocacy, with emotions at each stage
9. Implications for Product — for each top insight, the specific feature / change it implies (Insight → Implication → Action)
10. Feature Validation — which features solve which pain points, confidence level, evidence
11. Willingness-to-Pay Signals — what users pay for alternatives, perceived value
12. Competitive User Experience — how users experience competitor products, what they love/hate
13. Open Questions — what we still don't know, what needs more interviews
14. Interview Guide — 10–12 questions with follow-up probes

Write as a UX researcher. Evidence-based where data exists, clearly mark assumptions.`
  },
}
