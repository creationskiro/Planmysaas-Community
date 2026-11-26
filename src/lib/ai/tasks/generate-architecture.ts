/**
 * generate-architecture.ts
 * ─────────────────────────────────────────────────────────────────────────────
 * STEP 2 OF THE GENERATION PIPELINE
 *
 * Generates a complete, production-grade system architecture based on
 * the product definition. Produces specific, named nodes with clear
 * data flow edges, security boundaries, worker topology, and tech stack.
 *
 * Expert Role: Principal SaaS Architect at a senior engineering firm
 * ─────────────────────────────────────────────────────────────────────────────
 */

import { generate, safeParseJSON } from "../router"
import { buildProjectContext, buildSystemPrompt, type GroundingBlocks } from "../build-project-context"
import { critiqueAndRefine } from "./critique-refine"
import type { ProductDefinitionOutput } from "./generate-product-definition"
import { MODELS } from "@/lib/ai/models"
import type { ExistingAppFacts } from "@/lib/upgrade-mode/existing-app-facts"
import { formatExistingAppForPrompt } from "@/lib/upgrade-mode/existing-app-facts"
import type { InformalSource } from "@/lib/informal-sources/types"
import { formatInformalSourcesForPrompt } from "@/lib/informal-sources/format-for-prompt"
import type { BlueprintSpine } from "@/lib/blueprint/spine"
import { checkArchitecture, toRefineIssues } from "@/lib/blueprint/consistency"

// Upgrade-Mode change semantics. Greenfield outputs leave this null —
// it's purely additive metadata so no consumer breaks.
//   · KEEP       → exists today, fits the v2 goal as-is, no work
//   · MODIFY     → exists today, evolve it (description includes how)
//   · ADD        → genuinely new for v2
//   · DEPRECATE  → exists today but should be removed before v2 ships
export type ChangeMode = "KEEP" | "MODIFY" | "ADD" | "DEPRECATE"

export interface ArchNode {
  label: string
  type: "frontend" | "backend" | "database" | "auth" | "external" | "queue" | "storage" | "ai" | "cache" | "worker" | "gateway" | "monitoring"
  description: string
  tech?: string
  layer: "presentation" | "application" | "infrastructure" | "external"
  responsibilities: string[]
  scalingStrategy?: string
  /** Exact MVP module names (ProductDefinition.coreModules) this component
   *  implements; [] for pure infrastructure. The link that lets later stages
   *  — and the consistency checks — trace a module to what builds it. */
  servesModules?: string[]
  changeMode?: ChangeMode | null    // populated only in upgrade mode
  changeRationale?: string | null   // why this changeMode (for MODIFY / DEPRECATE)
}

export interface ArchEdge {
  fromLabel: string
  toLabel: string
  label?: string
  protocol?: string
  direction?: "unidirectional" | "bidirectional"
}

export interface SecurityBoundary {
  name: string
  description: string
  protectedResources: string[]
  authMechanism: string
}

export interface ArchitectureOutput {
  nodes: ArchNode[]
  edges: ArchEdge[]
  summary: string
  techStack: string[]
  securityBoundaries: SecurityBoundary[]
  workerTopology: {
    workers: { name: string; trigger: string; purpose: string }[]
    queueSystem: string
  }
  cacheStrategy: {
    layers: { layer: string; technology: string; ttl: string; purpose: string }[]
  }
  infraStack: string[]
  scalabilityNotes: string[]
  integrationMap: { service: string; purpose: string; protocol: string }[]
}

export async function generateArchitecture(
  projectName: string,
  def: ProductDefinitionOutput,
  techPrefs?: string,
  targetPlatform?: string[],
  existingApp?: ExistingAppFacts | null,
  informalSources?: InformalSource[] | null,
  /** Optional retrieval grounding from the Nova v3 pipeline. When passed,
   *  validated patterns + exemplars + anti-patterns + workspace lessons
   *  splice into the system prompt right after the role description.
   *  Backward-compatible: legacy non-pipeline callers omit this. */
  grounding?: GroundingBlocks,
  /** Validation-findings briefing from the source Idea (Sprint 7 handoff).
   *  Pre-formatted by formatValidationContextForPrompt(). When present,
   *  the architecture grounds component decisions in validated personas,
   *  TAM/SAM/SOM, competitor weaknesses, primary channel, and top risks
   *  instead of greenfield assumptions. Pass null/empty for legacy. */
  validationContextPromptBlock?: string | null,
  /** The blueprint spine (scope, roles, plans, founder rules) — rendered into
   *  the prompt as binding and used to check the output. See lib/blueprint. */
  spine?: { block: string; spine: BlueprintSpine } | null,
): Promise<ArchitectureOutput> {
  const context = buildProjectContext({
    name: projectName,
    problem: def.vision,
    audience: def.userRoles.map(r => r.name).join(", "),
    businessModel: def.monetizationNotes,
    techPrefs,
    targetPlatform,
    coreModules: def.coreModules.map(m => m.name),
    advancedModules: def.advancedModules.map(m => m.name),
    userRoles: def.userRoles.map(r => r.name),
    adminRoles: def.adminRoles.map(r => r.name),
    differentiators: def.differentiators,
    informalSourcesPromptBlock: formatInformalSourcesForPrompt(informalSources ?? null),
    existingAppPromptBlock: formatExistingAppForPrompt(existingApp ?? null),
    validationContextPromptBlock,
  }) + (spine?.block ? `\n\n${spine.block}` : "")

  const isUpgrade = !!existingApp

  const systemPrompt = buildSystemPrompt(
    `You are a Principal Software Architect with deep expertise in SaaS platform design. You have architected production systems serving millions of users across B2B SaaS, multi-tenant platforms, real-time applications, and AI-powered products.

Your architectures are:
- Production-grade from day one (not prototype thinking)
- Security-first with explicit boundaries and auth flows
- Scalable by design with explicit scaling strategies per component
- Async-aware with proper worker and queue topology for long-running operations
- Integration-ready with clearly defined external service contracts

You think in layers: Presentation → Application → Infrastructure → External Services.
You name every component specifically — never generic names like "API Server" or "Database".
You always include: CDN, load balancing, caching layers, worker processes, monitoring, and security boundaries.
You know the difference between what belongs in a microservice vs. a modular monolith vs. edge functions.`,
    grounding,
  )

  const userPrompt = `${context}

Generate the COMPLETE SYSTEM ARCHITECTURE for ${projectName}.

This is STEP 2 of the pipeline. The architecture must be specific enough that a senior engineer can design the infrastructure and begin scaffolding immediately.
${validationContextPromptBlock ? `
VALIDATION-GROUNDED ARCHITECTURE (priority directive):
- Treat the VALIDATION CONTEXT block above as ground truth — components and scaling decisions MUST reflect the validated SAM/SOM (don't over-architect for users you won't have for years), the personas (their device + bandwidth realities), the primary channel (auth/onboarding flow tuned to it), competitor weaknesses (where YOUR architecture should be objectively better), and top risks (architectural mitigations belong in the design, not in a "future work" note).
- If the validation calls out compliance industries (legalIndustries), bake the relevant audit logs / RBAC / data-residency boundaries into nodes + securityBoundaries from day one.
- Cite specific validation findings inside node descriptions where they justify the choice ("sized for SOM of $X by year 2", "RBAC required by validated industry X").
` : ""}

This is the architecture of the COMPLETE product. Every module below — MVP and later releases — must be implemented by at least one component, and every component that implements one lists it in "servesModules" by its exact name.

MVP MODULES — release 1, ship first:
${def.coreModules.map(m => `  • ${m.name}: ${m.description} (primary actor: ${m.primaryActor})`).join("\n")}

LATER-RELEASE MODULES — part of the complete product, built after the MVP. Architect them fully now so the MVP is built on the right foundations; say in each such component's description which release it ships in:
${def.advancedModules.length ? def.advancedModules.map(m => `  • [release ${m.release ?? 2}] ${m.name}: ${m.description || m.rationale}`).join("\n") : "  (none)"}

Tech Preferences: ${techPrefs || "Next.js 15 App Router, TypeScript, PostgreSQL, Prisma, Supabase Auth"}

${isUpgrade ? `UPGRADE-MODE ARCHITECTURE RULES (override greenfield defaults below):
- Every node MUST have a "changeMode" field: "KEEP" | "MODIFY" | "ADD" | "DEPRECATE"
- "KEEP" = exists in the live app + already serves the v2 goal — don't restate, just confirm
- "MODIFY" = exists today but evolves for v2 — "changeRationale" must cite the SPECIFIC pain point this addresses (from problem statement) AND the existing folder/file the user will edit (from EXISTING APP CONTEXT above)
- "ADD" = genuinely new for v2 — only propose ADD nodes when the existing app demonstrably lacks them
- "DEPRECATE" = exists today but should be removed before v2 ships — "changeRationale" must justify the removal (e.g. "v1 had separate billing service; v2 consolidates into Stripe Customer Portal")
- DO NOT propose technologies the existing app already uses as if they were new (check EXISTING APP CONTEXT.framework, .packageManager, .hasPrisma, .hasTailwind first)
- When recommending data models, REUSE existing Prisma model names where the v2 use-case overlaps; only ADD a new model when the v2 goal genuinely requires a new entity
- Aim for 30-50% KEEP, 20-40% MODIFY, 10-20% ADD, ≤10% DEPRECATE. A v2 plan that's 100% ADD is a tell that the model didn't read the existing context.

` : ""}ARCHITECTURE RULES:

NODES (sized to the complete product — no quota):
- As many components as all the modules and their cross-cutting needs require (a complete product is typically 16-30). Every component must earn its place by serving a module or a real cross-cutting need, and its description says whether it ships in the MVP or a later release.
- Every node label must be specific to ${projectName} — NEVER "Backend", "Database", "Frontend"
- CORRECT examples: "${projectName} Next.js App Shell", "${projectName} Project DB (PostgreSQL 15)", "${projectName} Research Queue (BullMQ)"
- Every node must have: label, type, layer, description (specific sentence), tech (real technology), responsibilities (2-4 items), servesModules (exact module names, MVP or later release; [] for infrastructure)
- Cover each layer the product needs — app shell, API, auth, primary database, error tracking, and the external services the modules call. Add a cache, a queue, workers, read replicas, a CDN or a separate AI gateway when a module's load or async work requires it, and say which module and which release in the description.
- Labels are canonical: the phase plan, technical design and every document will reference components by these exact labels.
- PLATFORM BASELINE components (always present): a STAFF auth component of its own (type "auth", servesModules ["Staff Console", "Customer 360"]) — separate staff accounts, its own login URL, its own session cookie and secret, mandatory MFA — distinct from the customer auth component, which never lists "Staff Console"; a Staff Console frontend; an activity/audit event store (append-only) that every product component writes to, serving "Activity & Audit Trail"; and server-side permission enforcement serving "Access & Permissions".

EDGES (every real data flow — no quota):
- Every edge must represent a REAL data flow, not just "connects to"
- "label" must describe what flows: "JWT access token", "SQL query + results", "PDF export blob", "prompt + completion JSON"
- "protocol" must be specific: "HTTPS REST", "PostgreSQL wire protocol", "Redis RESP", "BullMQ job", "WebSocket"
- "direction" must be explicit: "unidirectional" or "bidirectional"

SECURITY BOUNDARIES (minimum 3 required):
- Define explicit auth/authorization boundaries
- Each boundary must name the auth mechanism (JWT, session cookie, API key, etc.)
- Include: public boundary, authenticated boundary, admin boundary, optional API boundary

WORKER TOPOLOGY:
- List every background process ${projectName} needs (at minimum 1 per major async generation task)
- Specific trigger types: "HTTP POST to /api/...", "BullMQ job event", "Cron schedule", "Webhook"
- queueSystem must be specific: "BullMQ with Redis 7.x via Upstash"

CACHE STRATEGY:
- Layer 1: CDN/Edge cache (static assets)
- Layer 2: Redis application cache (sessions, generation results, rate limits)
- Layer 3: Database query cache (if applicable)
- Each layer must have technology, TTL, and specific purpose for ${projectName}

INTEGRATION MAP:
- Every external service ${projectName} depends on
- Purpose must be specific to ${projectName}'s use case
- Protocol must be exact: "Stripe SDK over HTTPS", "Resend REST API", etc.

Return this exact JSON schema:
{
  "nodes": [
    {
      "label": "Specific node name for ${projectName}",
      "type": "frontend|backend|database|auth|external|queue|storage|ai|cache|worker|gateway|monitoring",
      "layer": "presentation|application|infrastructure|external",
      "description": "One specific sentence about what this does in ${projectName}",
      "tech": "Exact technology + version",
      "responsibilities": ["Specific responsibility 1", "Specific responsibility 2"],
      "servesModules": ["Exact MVP module name(s) this component implements, or [] for infrastructure"],
      "scalingStrategy": "How this component scales under load (optional)"${isUpgrade ? `,
      "changeMode": "KEEP|MODIFY|ADD|DEPRECATE",
      "changeRationale": "For MODIFY/DEPRECATE: cite the existing folder/file/model + the v2 pain this addresses"` : ""}
    }
  ],
  "edges": [
    {
      "fromLabel": "exact node label",
      "toLabel": "exact node label",
      "label": "what exactly flows between them",
      "protocol": "exact protocol",
      "direction": "unidirectional|bidirectional"
    }
  ],
  "summary": "4-5 sentence architecture overview mentioning ${projectName}, key decisions, and system boundaries",
  "techStack": ["Next.js 15.x", "TypeScript 5.x", "PostgreSQL 15", "Prisma 5.x"],
  "securityBoundaries": [
    {
      "name": "Boundary name",
      "description": "What this boundary protects",
      "protectedResources": ["resource 1", "resource 2"],
      "authMechanism": "exact auth mechanism"
    }
  ],
  "workerTopology": {
    "workers": [
      {
        "name": "Worker name for ${projectName}",
        "trigger": "Exact trigger type",
        "purpose": "What this worker does in ${projectName}"
      }
    ],
    "queueSystem": "exact queue technology"
  },
  "cacheStrategy": {
    "layers": [
      {
        "layer": "Layer name",
        "technology": "Exact cache technology",
        "ttl": "Time-to-live value",
        "purpose": "What ${projectName} caches here and why"
      }
    ]
  },
  "infraStack": ["Vercel (frontend + API)", "Railway (workers)", "Neon PostgreSQL", "Upstash Redis"],
  "scalabilityNotes": ["Specific scalability decision 1", "Scalability decision 2", "Scalability decision 3"],
  "integrationMap": [
    {
      "service": "External service name",
      "purpose": "Specific purpose in ${projectName}",
      "protocol": "exact protocol/SDK"
    }
  ]
}`

  const result = await generate({
    provider: "openai",
    model: MODELS.openai.chat,
    temperature: 0.25,
    // The complete product runs to 20-30 components; 8000 truncated on a live
    // run and the router's retry cost minutes. Only generated tokens are billed.
    maxTokens: 20000,
    systemPrompt,
    userPrompt,
  })

  const draft = await safeParseJSON<ArchitectureOutput>(result.content, "openai")

  return critiqueAndRefine<ArchitectureOutput>({
    artifactName: "System Architecture",
    artifact: draft,
    contextBlock: context,
    critiqueFocus: `ARCHITECTURE SPECIFIC:
- Node labels must be product-specific ("<Product> Billing Service", not "Backend"/"Database"). Flag every generic node name.
- Tech-stack + service choices must fit the VALIDATED scale (TAM/SAM/SOM, expected load) and constraints — flag over-engineering for an MVP or under-building for a Full Product.
- Auth, multi-tenant data isolation, and security boundaries must be explicit. Flag any missing tenant isolation or auth boundary.
- Every external service must map to a real need in THIS product, not a generic "analytics"/"email" placeholder.
- COMPLETENESS: flag any module — MVP or later release — that no component serves, components that do not say which release they ship in, and infrastructure no module's load or work needs. Every product-facing node must list its modules in servesModules by exact name; pure infrastructure lists [].
- REALMS: flag a staff login that shares the customer auth component, sessions or account table, a missing MFA requirement for staff, and an activity/audit store that product components do not write to.
- RUNTIME COHERENCE: every technology named must have what it needs to run as a component in this design — a BullMQ/queue worker needs a Redis (or the queue it names) and a host that runs long-lived processes (not a serverless-only platform); webhooks need a public endpoint; an LLM call needs its provider in the integration map. Flag each one that is missing or contradicted by the hosting choice.`,
    schemaHint: `the same ArchitectureOutput JSON object (nodes[] with type/label/servesModules, edges/connections, techStack[], externalServices[], and any other fields present in the draft)`,
    refineMaxTokens: 22000,
    mustFix: spine?.spine
      ? (a) => toRefineIssues(checkArchitecture(Array.isArray(a?.nodes) ? a.nodes : [], spine.spine))
      : undefined,
  })
}
