/**
 * generate-technical-design.ts
 * ─────────────────────────────────────────────────────────────────────────────
 * STEP 5 OF THE GENERATION PIPELINE — data models, services, API, jobs.
 *
 * The one technical-design generator (the studio route persists what it
 * returns). The inline prompt it replaced saw eight feature titles, node
 * labels and the idea's tech preference (or a hard-coded "Next.js 14") — no
 * roles, plans, scope or feature content — and invented owner/admin/member/
 * analyst roles and free/pro/enterprise plans. It now takes the full upstream
 * block (lib/blueprint/context.ts → renderUpstream(ctx, "tech_design")), uses
 * the spine's roles and plans as the only enum values, takes the stack from
 * the architecture, and runs critique → refine with the role/plan enum checks
 * as must-fix issues.
 * ─────────────────────────────────────────────────────────────────────────────
 */

import { generate, safeParseJSON } from "../router"
import { MODELS } from "@/lib/ai/models"
import { critiqueAndRefine } from "./critique-refine"
import { buildSystemPrompt, type GroundingBlocks } from "../build-project-context"
import type { BlueprintSpine } from "@/lib/blueprint/spine"
import { checkTechDesign, toRefineIssues } from "@/lib/blueprint/consistency"

export interface TechDesignOutput {
  dataModels: Array<{ name: string; fields: string[]; relations?: string[]; indexes?: string[]; notes?: string }>
  services:   Array<{ name: string; responsibility: string; inputs?: string[]; outputs?: string[]; dependencies?: string[]; cacheStrategy?: string }>
  apiGroups:  Array<{ name: string; description: string; endpoints: Array<{ method: string; path: string; description: string; auth?: boolean; roles?: string[] }> }>
  jobs:       Array<{ name: string; trigger: string; description: string; retries?: number }>
}

export interface TechnicalDesignInput {
  projectName: string
  category:    string | null
  idea:        { problemStatement?: string | null; targetAudience?: string | null; techPrefs?: string | null } | null
  /** renderUpstream(ctx, "tech_design") — spine, product definition, architecture, every feature (MVP and later releases), founder notes, validation. */
  upstream:    string
  spine:       BlueprintSpine
  /** The architecture's decided stack (ArchitectureVersion.meta.techStack). */
  techStack:   string[]
  grounding?:  GroundingBlocks
}

const slug = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "")

export async function generateTechnicalDesign(input: TechnicalDesignInput): Promise<TechDesignOutput> {
  const { projectName, spine, upstream, grounding } = input
  const idea = input.idea ?? {}
  const stack = input.techStack
  const roleSlugs = [...spine.userRoles, ...spine.adminRoles].map(slug)
  const planSlugs = spine.plans.map(p => slug(p.name))

  const systemPrompt = buildSystemPrompt(
    `You are a principal backend engineer designing the data model, services, API and background jobs that implement a decided product plan. You design the COMPLETE product in front of you — the MVP and every later release — so every model, endpoint and job traces to a feature or an architecture component, and the MVP is built on the schema the whole product needs.
Be specific to ${projectName}. Return ONLY valid JSON. No markdown, no explanation.`,
    grounding,
  )

  const userPrompt = `${upstream}

PRODUCT: ${projectName} (${input.category ?? "SaaS"})
Problem: ${idea.problemStatement ?? "N/A"}
Audience: ${idea.targetAudience ?? "N/A"}
Tech stack (decided by the architecture — use it): ${stack.length ? stack.join(", ") : (idea.techPrefs ?? "not decided — choose a conventional TypeScript + PostgreSQL stack and say so in a model note")}

Design the technical layer for every feature above — MVP and later releases. Return JSON:
{
  "dataModels": [
  {
    "name": "PrismaModelName",
    "fields": ["id: String — cuid primary key", "status: String — active|paused|deleted"],
    "relations": ["HasMany: RelatedModel", "BelongsTo: ParentModel"],
    "indexes": ["@@unique([workspaceId, slug])"],
    "notes": "Which feature(s) this model serves, which release it ships in (MVP or release N), and any business rule it enforces"
  }
  ],
  "services": [
  {
    "name": "ServiceName",
    "responsibility": "What this service does — name the architecture component it lives in",
    "inputs": ["paramName: Type"],
    "outputs": ["ReturnType"],
    "dependencies": ["OtherService"],
    "cacheStrategy": "Only if the architecture has a cache; otherwise 'none'"
  }
  ],
  "apiGroups": [
  {
    "name": "Group Name (one per module)",
    "description": "What this group handles",
    "endpoints": [
      { "method": "GET", "path": "/api/path/:id", "description": "Purpose — which feature calls it", "auth": true, "roles": ["role_slug"] }
    ]
  }
  ],
  "jobs": [
  { "name": "JobName", "trigger": "0 0 * * *", "description": "Purpose — which component runs it", "retries": 3 }
  ]
}

RULES:
- Size by the complete product, not a quota: a model for every entity any feature creates, reads or changes, one API group per module (MVP and later releases), and at least one endpoint for every step of every feature's workflow that touches the server. Group descriptions and model notes say which release they ship in, so the MVP subset is clear.
- Model names PascalCase (Prisma style). Every field "name: Type — short description"; enums written as a|b|c.
- Model the data as the features describe it: if a feature captures free text (comments, notes, messages), store the text; if it ranks, store the score AND the inputs that explain it. Keep "what we might sell" and "what we sell" as separate models when the features treat them separately.
- ROLES: any role / membership-role field uses exactly ${roleSlugs.length ? roleSlugs.join("|") : "a single 'member' value (roles are not decided)"}. Endpoint "roles" use the same slugs${spine.adminRoles.length ? "" : " — there are no admin roles in this version, so no admin-only endpoints"}.
- PLANS: ${planSlugs.length ? `any plan / tier field uses exactly ${planSlugs.join("|")}.` : "plans are NOT decided — do not add a plan enum; use a nullable planKey: String — set when pricing is decided."}
- Public endpoints use ONE URL scheme for public pages, consistent with the architecture's public components.
- Jobs come from the architecture's workers / async components; name the component.
- Services are the backend responsibilities of the architecture's components — do not invent components.
- THIRD-PARTY SERVICES: implement every "security" and "data_policy" obligation listed under THIRD-PARTY SERVICES in the spine (e.g. verify webhook signatures on a dedicated endpoint, keep secret keys server-side, honour retention and deletion rules), and give every "required_feature" obligation its endpoints (e.g. account deletion, a data-deletion callback URL). Name the obligation id in the model note or endpoint description that implements it.
- PLATFORM BASELINE (mandatory):
  · StaffUser and StaffSession are separate from the customer User and its sessions (own credentials, mfaSecret, staff role from the staff roles above, status, lastSignInAt). No isAdmin/isStaff flag or staff role on any customer model.
  · ActivityEvent is append-only: actorType (user|staff|system), actorId, action, targetType, targetId, metadata, ip, userAgent, createdAt — indexed by actor and by target so Customer 360 can show one user's whole timeline.
  · AuditLog keeps before/after for sensitive changes (roles, billing, credentials, exports, deletions) with the staff or user who made them and a reason.
  · Sign-in history: every success and failure with method, MFA, ip, device.
  · Staff endpoints live under their own prefix (e.g. /api/staff/...), accept only staff sessions, and include the Customer 360 read endpoint plus one endpoint per Customer 360 action (suspend, reactivate, sign out everywhere, reset MFA/password, change role, change plan or credits, refund, impersonate, export, delete) — each requiring a reason where sensitive.
  · Every endpoint's "roles" come from the PERMISSION MATRIX; customer endpoints never list staff roles and staff endpoints never list customer roles.`

  const result = await generate({
    // Inside the studio route's maxDuration. Without it the provider call
    // inherits a 300s default, and a killed request surfaces as a stuck run
    // rather than a timeout anyone can act on.
    timeoutMs: 290000,
    provider: "openai",
    model: MODELS.openai.chat,
    systemPrompt,
    userPrompt,
    // Sized for the complete product (20-40 models, 60-120 endpoints). On the
    // Stode MVP alone 16K and then 28.8K truncated and the router's escalating
    // retries cost ~5 minutes. Starting large costs nothing — only generated
    // tokens are billed.
    maxTokens: 64000,
    temperature: 0.25,
    jsonMode: true,
    // Structured output from a fully specified upstream: the decisions are
    // already made, so heavy reasoning mostly burns the token budget.
    reasoningEffort: "low",
  })

  const draft = await safeParseJSON<TechDesignOutput>(result.content, "openai")
  if (!draft?.dataModels?.length && !draft?.services?.length) {
    throw new Error("AI returned empty technical design")
  }

  return critiqueAndRefine<TechDesignOutput>({
    artifactName: "Technical Design",
    artifact:     draft,
    contextBlock: upstream,
    critiqueFocus: `TECHNICAL-DESIGN SPECIFIC:
- Every feature — MVP and later release — must be implementable: flag a feature whose data has no model or whose workflow has no endpoint, and a module with no API group.
- Flag fields that cannot hold what the feature captures (e.g. signals modelled as click events when the feature ingests free-text comments) and models that merge two concepts the features keep separate.
- Flag role or plan values that are not the spine's, and a tech stack that differs from the architecture's.
- Flag the same method + path defined in two API groups (one endpoint, one owner group).
- Flag any security, data_policy or required_feature obligation from THIRD-PARTY SERVICES with no model, endpoint or job implementing it.
- Flag a staff realm that is not separate (staff on the customer User model, shared sessions, staff endpoints without their own prefix/auth), a missing ActivityEvent/AuditLog, and Customer 360 actions with no endpoint.`,
    schemaHint: `the same JSON object: { dataModels[], services[], apiGroups[{ name, description, endpoints[] }], jobs[] }`,
    refineMaxTokens: 64000,
    refineReasoningEffort: "low",
    mustFix: (td) => toRefineIssues(checkTechDesign(
      (td?.dataModels ?? []).map(m => ({ name: m.name, fields: Array.isArray(m.fields) ? m.fields : [] })),
      spine,
    )),
  })
}
