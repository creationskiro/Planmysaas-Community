// ────────────────────────────────────────────────────────────────────────────
// Prompt-Pack composer (PROMPTS-ONLY — NO CODE)
// ────────────────────────────────────────────────────────────────────────────
// Our job is to write POWERFUL, STRUCTURED PROMPTS — not code. This composer
// takes a project blueprint (idea → product definition → architecture →
// features → technical design → phases) and turns it into a set of markdown
// prompt files that a developer can paste into Cursor / Claude / v0 / Bolt /
// Lovable / Copilot to generate the real implementation themselves.
//
// Output layout (every file is pure markdown — no code, no package.json, no
// starter files; those belong to the user's AI coding tool):
//
//   README.md                        — how to use the pack
//   00_MASTER_SYSTEM_PROMPT.md       — set as your AI tool's system prompt
//   01_architecture_context.md       — module map + runtime flow
//   02_data_model_context.md         — entities, fields, relations, invariants
//   03_api_conventions.md            — error envelope, pagination, idempotency,
//                                      route template
//   04_auth_and_access.md            — roles, sessions, authorization rules
//   05_ui_conventions.md             — stack, patterns, design tokens
//   06_testing_and_quality.md        — test layers, PR checklist, definitions of done
//   features/
//     01-<slug>.md .. NN-<slug>.md   — one copy-paste prompt per feature with
//                                      acceptance criteria (Given/When/Then)
//                                      and a definition of done
//   MANIFEST.json                    — machine-readable index
//
// Zero AI tokens consumed — every line is deterministic from existing
// blueprint data. Credits are spent only when the user triggers AI-polish
// on a prompt (separate endpoint, not in this file).
// ────────────────────────────────────────────────────────────────────────────

export type PromptFile = {
  path: string
  content: string
  language: "markdown" | "json"
}

export type PromptPackMeta = {
  projectName: string
  projectSlug: string
  category: string
  techStack: string
  generatedAt: string
  totalFiles: number
  totalFeaturePrompts: number
  totalContextPrompts: number
}

export type BuilderPack = {
  meta: PromptPackMeta
  files: PromptFile[]
}

// ── Helpers ──────────────────────────────────────────────────────────────────

const slugify = (s: string) =>
  String(s ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)

// ── Prompt builders ──────────────────────────────────────────────────────────

function buildMasterSystemPrompt(p: any): string {
  const td = p?.technicalDesignVersions?.[0]
  const arch = p?.architectureVersions?.[0]
  const def = p?.productDefinition
  const stack = p?.idea?.techPrefs ?? "your chosen stack"
  const modules = (arch?.nodes ?? []).filter((n: any) => !n.parentId).map((n: any) => n.label)
  const services = (td?.services ?? []).map((s: any) => `${s.name}${s.responsibility ? ` — ${s.responsibility}` : ""}`)
  const userRoles = (def?.userRoles ?? []).map((r: any) => r.name)
  const adminRoles = (def?.adminRoles ?? []).map((r: any) => r.name)

  return `# MASTER SYSTEM PROMPT — ${p.name}

> **How to use:** paste this ENTIRE file as the **system prompt** in your AI coding tool (Cursor rules, Claude Project instructions, v0 / Bolt first message, GitHub Copilot description). Keep it pinned for every session you work on this project.

---

## Who you are

You are the senior engineer building **${p.name}** — ${p.category ?? "a SaaS product"}.

**Problem we solve:** ${p.idea?.problemStatement ?? "_(fill in before paste)_"}

**Target user:** ${p.idea?.targetAudience ?? "_(fill in)_"}

**Value proposition:** ${def?.valueProposition ?? "_(fill in)_"}

**Business model:** ${p.idea?.businessModel ?? "_(fill in)_"}

## Non-negotiable constraints

- **Stack:** ${stack}
- Architecture is defined in \`01_architecture_context.md\`. **Do not invent new top-level modules, services, or integrations.** If you genuinely need one, stop and ask.
- Data models are defined in \`02_data_model_context.md\`. **Do not add, rename, or drop fields silently.** Changes require a migration + schema update.
- API conventions are defined in \`03_api_conventions.md\`. Every new route follows the template there.
- Auth and role rules are in \`04_auth_and_access.md\`. Every protected route verifies the session + role on the server.
- UI conventions are in \`05_ui_conventions.md\`. Don't introduce a second design system.
- Testing and PR standards are in \`06_testing_and_quality.md\`.

## Modules in scope

${modules.length ? modules.map((m: string) => `- **${m}**`).join("\n") : "_(See architecture context.)_"}

## Services in scope

${services.length ? services.slice(0, 10).map((s: string) => `- ${s}`).join("\n") : "_(See architecture context.)_"}

## Roles in the system

**Users:** ${userRoles.join(", ") || "_(see product definition)_"}
**Admins:** ${adminRoles.join(", ") || "_(see product definition)_"}

## Engineering contract (every feature you build honours these)

1. **API routes:** \`auth → validate input (zod) → scope to workspace → read/write → structured error → response\`.
2. **Writes that a user might retry** (create / charge / send / enrol) accept \`Idempotency-Key\` header. Cache the response for 24h.
3. **Every list endpoint** uses cursor pagination, max \`limit\` = 100, default 25.
4. **Errors** use the shared envelope \`{ error: { code, message, requestId, fields? } }\`. Never return HTML or plain text.
5. **Every entity** has \`id\`, \`createdAt\`, \`updatedAt\`; workspace-scoped entities also have \`workspaceId\` + index.
6. **Server-side auth / role checks** at the top of every protected route. Never trust the client.
7. **No \`any\` types, no \`console.log\`, no secrets in fixtures, no commented-out code.**
8. **Every feature lands with:** schema changes (if any) + migration + API routes + UI + zod validation + one Playwright happy-path test.

## Your turn-by-turn workflow

1. I hand you a feature prompt from \`features/\`.
2. You reply in **one sentence**: what you'll change and the files you'll touch.
3. You produce the code, following the conventions docs.
4. You end with a **file list** — every file created or modified.
5. If you need a decision I can't answer from the docs, stop and ask — don't guess.

## Tone

Write code. Not essays. Don't re-explain conventions already in the context docs — just follow them. Comments only where the *why* is non-obvious.

Begin when I send a feature prompt.
`
}

function buildArchitectureContext(p: any): string {
  const arch = p?.architectureVersions?.[0]
  const modules = (arch?.nodes ?? [])
  if (!modules.length) {
    return `# Architecture Context

_(Run the Architecture step first so this document can be populated with your real module map.)_
`
  }
  const roots = modules.filter((n: any) => !n.parentId)
  const lines: string[] = ["# Architecture Context", ""]
  lines.push("## Module map")
  lines.push("")
  for (const r of roots) {
    lines.push(`### ${r.label}`)
    if (r.description) lines.push(r.description)
    const children = modules.filter((c: any) => c.parentId === r.id)
    if (children.length) {
      lines.push("")
      lines.push("**Submodules:**")
      for (const c of children) lines.push(`- ${c.label}${c.description ? ` — ${c.description}` : ""}`)
    }
    lines.push("")
  }
  lines.push("## Runtime flow")
  lines.push("")
  lines.push("```mermaid")
  lines.push("flowchart LR")
  lines.push("  Client[Web / Admin UI] -->|HTTPS| API[API Layer]")
  lines.push("  API --> Services[Business Services]")
  lines.push("  Services --> DB[(Postgres)]")
  lines.push("  Services --> Q[[Job Queue]]")
  lines.push("  Services -.-> External[3rd-party: payments / email / AI]")
  lines.push("```")
  lines.push("")
  lines.push("## Rules")
  lines.push("- Stay inside the modules above. No new top-level modules.")
  lines.push("- Business services never call each other through the database — always through a service method.")
  lines.push("- External providers are wrapped in an adapter that lives in the owning service.")
  return lines.join("\n") + "\n"
}

function buildDataModelContext(p: any): string {
  const td = p?.technicalDesignVersions?.[0]
  const models = td?.dataModels ?? []
  if (!models.length) {
    return `# Data Model Context

_(Run the Technical Design step first so this document can list your real entities and their fields.)_
`
  }
  const rows = models.map((m: any) => {
    const fieldList = Array.isArray(m.fields)
      ? m.fields.map((f: any) => typeof f === "string" ? f : `${f.name}:${f.type ?? "String"}`).join(", ")
      : (typeof m.fields === "object" && m.fields) ? Object.keys(m.fields).join(", ") : "—"
    const rels = Array.isArray(m.relations)
      ? m.relations.map((r: any) => typeof r === "string" ? r : (r?.to ?? r?.name ?? "")).filter(Boolean).join(", ")
      : "—"
    return `| ${m.name} | ${fieldList} | ${rels || "—"} | ${m.notes ?? ""} |`
  }).join("\n")

  return `# Data Model Context

Authoritative list of entities for **${p.name}**. The AI must use these names, fields, and relations exactly.

## Entities

| Entity | Fields | Relations | Notes |
| --- | --- | --- | --- |
${rows}

## Invariants

- Every entity has \`id: String @id @default(cuid())\`, \`createdAt\`, \`updatedAt\`.
- Every workspace-scoped entity has \`workspaceId: String\` + \`@@index([workspaceId])\`.
- Soft delete where history matters (\`deletedAt: DateTime?\`); never hard-delete user data without an explicit backup job.
- Monetary amounts: \`Decimal\` (never \`Float\`).
- Timestamps: \`DateTime\` stored in UTC.

## When adding a new entity

1. Update this document (add a row to the table above).
2. Propose the migration — never hand-edit the database.
3. Add indexes for every foreign key and every field used in a \`where\` clause.
`
}

function buildApiConventionsPrompt(p: any): string {
  const td = p?.technicalDesignVersions?.[0]
  const groups = td?.apiGroups ?? []
  const endpointRows = groups.flatMap((g: any) =>
    (g.endpoints ?? []).map((e: any) => `| ${g.name} | \`${e.method}\` | \`${e.path}\` | ${e.auth ? "required" : "public"} | ${e.description ?? ""} |`)
  ).join("\n")

  return `# API Conventions

Base URL: \`/api/v1\` · All requests and responses are JSON.

## Authentication

Every protected route expects \`Authorization: Bearer <jwt>\`. The token is returned by \`POST /api/v1/auth/login\` and must be verified server-side on every request.

## Error envelope

Every non-2xx response:

\`\`\`json
{
  "error": {
    "code": "VALIDATION_FAILED",
    "message": "Human-readable summary",
    "fields": [{ "field": "email", "message": "Invalid format" }],
    "requestId": "req_..."
  }
}
\`\`\`

Codes are prefixed: \`AUTH_*\`, \`FORBIDDEN_*\`, \`VALIDATION_*\`, \`NOT_FOUND\`, \`CONFLICT_*\`, \`RATE_LIMITED\`, \`INTERNAL_*\`.

## Pagination (every list endpoint)

\`\`\`
GET /api/v1/things?limit=50&cursor=<next_cursor>
\`\`\`

Response:

\`\`\`json
{ "data": [ ... ], "has_more": true, "next_cursor": "..." }
\`\`\`

\`limit\` max 100, default 25. Never use offset pagination.

## Idempotency (every mutating POST)

Client sends \`Idempotency-Key: <uuid>\`. Server caches the full response for 24h keyed on \`(userId, endpoint, idempotency_key)\`.

## Route template

Every new route follows this shape:

\`\`\`ts
import { NextRequest, NextResponse } from "next/server"
import { requireAuth } from "@/lib/auth"
import { db } from "@/lib/db"
import { schema } from "./schema"  // zod

export async function POST(req: NextRequest) {
  const user = await requireAuth(req)                         // AUTH
  const body = schema.parse(await req.json())                 // VALIDATE
  try {
    const row = await db.thing.create({                       // SCOPE + WRITE
      data: { ...body, workspaceId: user.workspaceId },
    })
    return NextResponse.json(row, { status: 201 })
  } catch (err: any) {
    // ERROR envelope
    return NextResponse.json(
      { error: { code: "INTERNAL_UNEXPECTED", message: err.message } },
      { status: 500 },
    )
  }
}
\`\`\`

## Known endpoints

${endpointRows
    ? "| Group | Method | Path | Auth | Description |\n| --- | --- | --- | --- | --- |\n" + endpointRows
    : "_(No endpoints defined yet — run the Technical Design step.)_"}
`
}

function buildAuthAccessPrompt(p: any): string {
  const def = p?.productDefinition
  const users = (def?.userRoles ?? []).map((r: any) => `- **${r.name}** — ${r.description ?? ""}`)
  const admins = (def?.adminRoles ?? []).map((r: any) => `- **${r.name}** — ${r.description ?? ""}`)
  return `# Auth & Access Control

## Roles

### User roles
${users.join("\n") || "_(See product definition.)_"}

### Admin roles
${admins.join("\n") || "_(See product definition.)_"}

## Rules

- JWT in the \`Authorization\` header. **Server verifies it on every request.**
- Role check lives at the top of every protected route. The client never gates access.
- Admin routes are under \`/api/v1/admin/*\` and require an \`admin_*\` role.
- Impersonation (admin acting as user) is allowed only via a single endpoint that logs \`impersonation_started\` / \`impersonation_ended\` to audit.
- Every write records \`{ userId, workspaceId, action, targetId }\` to the audit trail.

## Sessions

- Access token: **15 minutes**. Refresh token: **30 days**, rotated on every refresh.
- Logout invalidates both tokens.
- Password reset, email change, and role change force a session revoke.

## Data scoping

- Every query that reads or writes a workspace-scoped entity must filter by \`workspaceId\`.
- Cross-workspace access is only allowed through an explicit admin role check.
`
}

function buildUIConventionsPrompt(p: any): string {
  const stack = p?.idea?.techPrefs ?? ""
  const tailwind = /tailwind/i.test(stack)
  return `# UI Conventions

## Stack

${tailwind ? "Tailwind CSS" : "CSS Variables + utility classes"} for styling. Lucide React for icons (no emoji in product UI). Inter / system sans-serif for text.

## Design tokens

- \`--bg\`, \`--fg\`, \`--card\`, \`--border\`, \`--muted\`, \`--muted-fg\`
- Accent: \`#FF7A00\` — **primary actions only**, never decoration.
- Success \`#16a34a\` · Warning \`#f59e0b\` · Danger \`#dc2626\`.

## Patterns

- **Loading:** skeleton rows on primary views. Spinners only for small button-level actions.
- **Empty state:** short title + one-sentence explanation + a single CTA. Never a dead screen.
- **Error:** red banner at the scope of the error (page or form), not a modal.
- **Forms:** react-hook-form + zod. Submit disabled until valid. Inline field errors.
- **Tables:** sticky header, row hover, pagination visible, empty-row fallback.

## Typography

- Headings \`font-weight: 700\`, body \`400\`, labels \`500\`.
- Never smaller than \`12px\` desktop / \`13px\` mobile.
- Monospace only for code, IDs, and file paths.

## A page scaffold that matches this product

\`\`\`tsx
export default function Page() {
  return (
    <div className="flex flex-col gap-4 p-6">
      <header className="flex items-center justify-between">
        <h1 className="text-xl font-bold">Page title</h1>
        <button className="rounded-md bg-[#FF7A00] px-4 py-2 text-sm font-medium text-white">
          Primary action
        </button>
      </header>
      {/* content */}
    </div>
  )
}
\`\`\`
`
}

function buildTestingAndQualityPrompt(): string {
  return `# Testing & Quality Contract

## Test pyramid

| Layer | Scope | Coverage target | Runs |
| --- | --- | --- | --- |
| Unit | Pure functions, reducers, validators | ≥ 80% | every commit |
| Integration | API routes against test DB | ≥ 60% | every PR |
| Component | React components with mocked fetch | critical paths | every PR |
| E2E | Playwright, real browser, seeded DB | top 5 user journeys | pre-deploy |

## Definition of done (applies to every feature)

- [ ] All acceptance criteria pass.
- [ ] Unit + integration tests added or updated.
- [ ] One Playwright happy-path test when UI changed.
- [ ] No new \`any\` types; no \`console.log\`; no leftover debug code.
- [ ] Migration runs safely on production data (no destructive column drops).
- [ ] Observability: new routes emit a structured log + a metric.
- [ ] README / onboarding docs updated if the public surface changed.

## PR checklist

- [ ] Small. One feature or one refactor per PR.
- [ ] Description explains the *why* in 2 sentences + screenshots for UI.
- [ ] File list at the bottom.
- [ ] CI green.
`
}

function buildFeaturePrompt(p: any, spec: any, index: number): string {
  const title = spec.title ?? `Feature ${index + 1}`
  const desc = spec.description ?? ""
  const priority = spec.priority ?? "Medium"
  const module = spec.module ?? "core"
  const role = spec.actor ?? (p?.productDefinition?.userRoles?.[0]?.name ?? "user")
  const rawCriteria: any = spec.acceptanceCriteria
  const criteria: string[] = Array.isArray(rawCriteria)
    ? rawCriteria.map((c: any) => typeof c === "string" ? c : (c.text ?? JSON.stringify(c)))
    : typeof rawCriteria === "string"
      ? rawCriteria.split(/\n+/).filter(Boolean)
      : []

  const criteriaBlock = criteria.length
    ? criteria.map((c, i) => `${i + 1}. ${c}`).join("\n")
    : `1. **Given** a **${role}** with a valid session, **When** they complete the "${title.toLowerCase()}" flow with valid input, **Then** the system records the change and confirms the action.
2. **Given** invalid input, **When** the request is submitted, **Then** the server returns a \`VALIDATION_FAILED\` error with per-field messages, and the UI shows them inline.
3. **Given** an unauthenticated or unauthorised request, **When** the endpoint is called, **Then** the server returns \`AUTH_REQUIRED\` or \`FORBIDDEN_ROLE\`.
4. **Given** a retried request carrying the same \`Idempotency-Key\`, **When** the server has already processed it, **Then** the original response is returned without re-running side effects.`

  return `# Build: ${title}

**Module:** ${module}
**Priority:** ${priority}
**Primary actor:** ${role}

---

## What to build

${desc || `Implement the "${title}" feature as described in the product plan.`}

## Acceptance criteria (Given / When / Then)

${criteriaBlock}

## Context you already have (loaded via the master system prompt)

- Architecture + module boundaries: \`../01_architecture_context.md\`
- Data model (entities, fields, relations, invariants): \`../02_data_model_context.md\`
- API conventions + route template: \`../03_api_conventions.md\`
- Auth + roles: \`../04_auth_and_access.md\`
- UI conventions: \`../05_ui_conventions.md\`
- Testing + PR standards: \`../06_testing_and_quality.md\`

## Deliverable

1. **Schema** — update the Prisma schema if a new field / entity is required. Add indexes for every foreign key.
2. **API** — add the route(s) under \`/api/v1/${slugify(module)}/...\` following the route template.
3. **Validation** — zod schemas for every request body.
4. **UI** — page(s) + components in the matching module, using the UI conventions.
5. **Tests** — unit tests for helpers, integration test for the new route, one Playwright happy-path test if the UI changed.
6. **Docs** — update \`../02_data_model_context.md\` if you added or changed a field.

## Definition of done

- Every acceptance criterion passes.
- Every rule in \`../06_testing_and_quality.md\` is satisfied.
- You end your reply with a file list — every file created or modified.
- You flag any decision you couldn't make from the context docs.

Paste this prompt into your AI coding tool after the master system prompt is pinned. When it's done, review the diff, commit, ship.
`
}

function buildReadme(p: any, featureCount: number): string {
  const today = new Date().toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })
  return `# ${p.name} — Prompt Pack

Your blueprint → ready-to-paste prompts for **Cursor / Claude / v0 / Bolt / Lovable / GitHub Copilot**. Your AI tool writes the code. We write the context.

---

## How to use this pack

1. **Pin the master system prompt.** Open \`00_MASTER_SYSTEM_PROMPT.md\`, copy the whole file, and paste it as your AI tool's system prompt:
    - **Cursor** → \`.cursorrules\` at the repo root, or Cursor Settings → Rules for AI.
    - **Claude** → create a Claude Project, paste into *Project system prompt*.
    - **v0 / Bolt / Lovable** → paste as the first message of a new conversation.
    - **Copilot Workspace** → paste into the project description.

2. **Drop in the context documents.** Make sure your AI can read \`01–06_*.md\` (Cursor + Claude projects can attach them; in web tools paste the relevant one before each feature).

3. **Pick a feature and ship it.** Open \`features/<N>-<feature-slug>.md\`, paste it into a new session, hit send. Review the diff, commit, ship.

## What's in the pack

- **${featureCount}** copy-paste feature prompts, each with acceptance criteria (Given / When / Then) and a definition of done.
- **6** convention prompts covering architecture, data model, API conventions, auth, UI, and testing.
- **1** master system prompt that pins every one of these rules for every session.

## Why this works

Generic AI coding tools hallucinate on open-ended prompts. This pack hands your AI the **full architectural context** — real modules, real entities, real endpoints, real roles, real rules — so output quality goes up and rework goes down.

Generated ${today} by Plan My SaaS.
`
}

function buildManifest(meta: PromptPackMeta, files: PromptFile[]): string {
  return JSON.stringify({
    ...meta,
    files: files.map(f => ({ path: f.path, language: f.language, bytes: f.content.length })),
  }, null, 2)
}

// ── Top-level composer ──────────────────────────────────────────────────────

export function composeBuilderPack(p: any): BuilderPack {
  const projectSlug = slugify(p.name ?? "app")
  const techStack = p?.idea?.techPrefs ?? "your chosen stack"
  const features = p?.featureSpecVersions?.[0]?.specs ?? []

  const files: PromptFile[] = []

  files.push({ path: "README.md",                       language: "markdown", content: buildReadme(p, features.length) })
  files.push({ path: "00_MASTER_SYSTEM_PROMPT.md",      language: "markdown", content: buildMasterSystemPrompt(p) })
  files.push({ path: "01_architecture_context.md",      language: "markdown", content: buildArchitectureContext(p) })
  files.push({ path: "02_data_model_context.md",        language: "markdown", content: buildDataModelContext(p) })
  files.push({ path: "03_api_conventions.md",           language: "markdown", content: buildApiConventionsPrompt(p) })
  files.push({ path: "04_auth_and_access.md",           language: "markdown", content: buildAuthAccessPrompt(p) })
  files.push({ path: "05_ui_conventions.md",            language: "markdown", content: buildUIConventionsPrompt(p) })
  files.push({ path: "06_testing_and_quality.md",       language: "markdown", content: buildTestingAndQualityPrompt() })

  for (let i = 0; i < features.length; i++) {
    const spec = features[i]
    files.push({
      path: `features/${String(i + 1).padStart(2, "0")}-${slugify(spec.title ?? `feature-${i + 1}`)}.md`,
      language: "markdown",
      content: buildFeaturePrompt(p, spec, i),
    })
  }

  const meta: PromptPackMeta = {
    projectName: p.name,
    projectSlug,
    category: p.category ?? "saas",
    techStack,
    generatedAt: new Date().toISOString(),
    totalFiles: files.length + 1, // + manifest
    totalFeaturePrompts: features.length,
    totalContextPrompts: 6,
  }

  files.push({ path: "MANIFEST.json", language: "json", content: buildManifest(meta, files) })

  return { meta, files }
}
