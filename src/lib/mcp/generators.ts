// ────────────────────────────────────────────────────────────────────────────
// MCP-native stateless generators.
//
// Unlike the web pipeline (src/lib/ai/tasks/*) which depends on Project +
// Workspace state in the DB, these run in a single round-trip with the
// input context passed in the request body. That's what an MCP / API
// client wants — no state, no sessions, predictable contract.
//
// Output shape matches what the web pipeline produces so clients can feed
// the output of one generator into the input of the next without any
// adapter logic.
// ────────────────────────────────────────────────────────────────────────────

import { generate, safeParseJSON } from "@/lib/ai/router"

// ── Shared types ────────────────────────────────────────────────────────

export interface GeneratorInput {
  /** The raw product idea — required for every generator. */
  idea: string
  /** Optional extra detail the caller wants factored in. */
  context?: string
  /** Optional upstream artefacts — pass what you have, we'll use what we can. */
  research?:     unknown
  architecture?: unknown
  features?:     unknown
  phases?:       unknown
}

// ── Research ────────────────────────────────────────────────────────────

/**
 * Premium-upgrade competitor record (2026-04-25).
 * Backwards-compatible: positioning + gap remain; new fields are optional
 * so older callers don't break.
 */
export interface ResearchCompetitor {
  name:               string
  url?:               string
  positioning:        string
  gap:                string
  /** "direct" | "adjacent" | "substitute" | "manual" — relationship to OUR project. */
  tier?:              string
  /** Signals that feed scoreCompetitorStrength(). LLM omits if unknown. */
  foundedYear?:       number
  fundingStage?:      string
  estimatedEmployees?: number
  estimatedTraffic?:  number
}

export interface ResearchOutput {
  summary: string
  marketSize: { tam: string; sam: string; som: string; reasoning: string }
  audience: { segment: string; painPoints: string[]; willingness: string }[]
  competitors: ResearchCompetitor[]
  trends: string[]
  risks: string[]
  unitEconomics: { model: string; estimatedLTV: string; estimatedCAC: string; grossMargin: string }
  recommendation: string
}

export async function generateResearch(input: GeneratorInput): Promise<ResearchOutput> {
  const systemPrompt = `You are a senior SaaS research analyst. Given a product idea, produce structured market research a founder would take to a VC pitch or a build decision.

RULES:
- Concrete numbers with reasoning, not vague ranges.
- 5-8 competitors with specific positioning + gap analysis + signals (premium upgrade — recursive expansion runs separately after).
- Tier each competitor relative to OUR project: direct (same problem same buyer), adjacent (same buyer different problem), substitute (different category, same pain), manual (spreadsheets / DIY workflows).
- Include funding/employee/traffic SIGNALS only when you actually know them — NEVER guess. Omit the field on uncertainty.
- Unit economics in best-effort USD.
- No marketing fluff — a founder reads this to decide if it's worth building.

OUTPUT: valid JSON matching this TypeScript type:
{
  "summary": string,                              // 2-3 sentences, the headline insight
  "marketSize": {
    "tam": string, "sam": string, "som": string,
    "reasoning": string                           // why these numbers
  },
  "audience": [
    { "segment": string, "painPoints": string[], "willingness": string }
  ],                                              // 2-4 segments
  "competitors": [
    {
      "name": string,
      "url": string,                              // optional but preferred — homepage URL
      "positioning": string,                      // 1-line market positioning
      "gap": string,                              // what they DON'T do well
      "tier": "direct" | "adjacent" | "substitute" | "manual",
      "foundedYear": number,                      // optional — integer, ONLY if known
      "fundingStage": "bootstrapped" | "seed" | "series-a" | "series-b" | "series-c+" | "public" | "acquired",   // optional, ONLY if known
      "estimatedEmployees": number,               // optional — round to nearest 10/50/100/500/1000+
      "estimatedTraffic": number                  // optional — monthly visitors, rough (1k / 10k / 100k / 1M / 10M+)
    }
  ],                                              // 5-8 competitors
  "trends": string[],                             // 3-5 relevant trends
  "risks": string[],                              // 3-5 key execution risks
  "unitEconomics": {
    "model": string,                              // "subscription $X/mo" etc
    "estimatedLTV": string,
    "estimatedCAC": string,
    "grossMargin": string
  },
  "recommendation": string                        // "Pursue / Pivot / Pass" + one-line why
}`

  const userPrompt = `Product idea:\n${input.idea}${input.context ? `\n\nAdditional context:\n${input.context}` : ""}\n\nReturn JSON only.`
  const res = await generate({ systemPrompt, userPrompt, temperature: 0.4, maxTokens: 3500, jsonMode: true, reasoningEffort: "medium" })
  const parsed = await safeParseJSON<ResearchOutput>(res.content)
  if (!parsed) throw new Error("Research generator returned invalid JSON")
  return parsed
}

// ── Architecture ────────────────────────────────────────────────────────

export interface ArchitectureOutput {
  summary: string
  nodes: { label: string; type: string; description: string; tech: string }[]
  edges: { from: string; to: string; protocol: string; purpose: string }[]
  techStack: { category: string; choice: string; rationale: string }[]
  dataModel: { entity: string; fields: string[]; relationships: string[] }[]
  securityBoundaries: { name: string; protects: string; mechanism: string }[]
  scalingStrategy: string
  estimatedMonthlyCost: { users1k: string; users10k: string; users100k: string }
}

export async function generateArchitecture(input: GeneratorInput): Promise<ArchitectureOutput> {
  const systemPrompt = `You are a principal SaaS architect. Produce a production-grade system architecture for the given product idea.

RULES:
- Concrete named services (not "microservice" — say "auth-service" or "checkout-service").
- Data flow edges labelled with protocol + purpose.
- Tech stack choices with ONE-sentence rationale each.
- Data model with 5-10 core entities and their key relationships.
- Cost estimates at 1k, 10k, 100k users in USD/month — realistic ballpark.
- NO emoji, NO placeholders.

OUTPUT: valid JSON matching:
{
  "summary": string,                              // 2-3 sentences
  "nodes": [
    { "label": string, "type": "frontend|backend|database|auth|queue|storage|cache|ai|gateway|external",
      "description": string, "tech": string }
  ],                                              // 8-12 nodes
  "edges": [
    { "from": string, "to": string, "protocol": string, "purpose": string }
  ],                                              // 10-20 edges
  "techStack": [
    { "category": "frontend|backend|database|auth|hosting|payments|ai|monitoring",
      "choice": string, "rationale": string }
  ],                                              // 6-10 items
  "dataModel": [
    { "entity": string, "fields": string[], "relationships": string[] }
  ],                                              // 5-10 entities
  "securityBoundaries": [
    { "name": string, "protects": string, "mechanism": string }
  ],                                              // 2-4 boundaries
  "scalingStrategy": string,                      // one paragraph
  "estimatedMonthlyCost": { "users1k": string, "users10k": string, "users100k": string }
}`

  const upstream = input.research ? `\n\nResearch context (use to inform tech stack choices):\n${JSON.stringify(input.research).slice(0, 4000)}` : ""
  const userPrompt = `Product idea:\n${input.idea}${input.context ? `\n\nAdditional context:\n${input.context}` : ""}${upstream}\n\nReturn JSON only.`
  const res = await generate({ systemPrompt, userPrompt, temperature: 0.3, maxTokens: 3500, jsonMode: true, reasoningEffort: "medium" })
  const parsed = await safeParseJSON<ArchitectureOutput>(res.content)
  if (!parsed) throw new Error("Architecture generator returned invalid JSON")
  return parsed
}

// ── Features ────────────────────────────────────────────────────────────

export interface FeatureSpec {
  name: string
  priority: "P0" | "P1" | "P2" | "P3"
  description: string
  userStories: string[]              // "As a X, I want Y, so that Z"
  acceptanceCriteria: string[]
  apiSurface: { method: string; path: string; purpose: string }[]
  dataImpact: string                 // which tables / entities
  edgeCases: string[]
  estimatedEffort: "XS" | "S" | "M" | "L" | "XL"
}

export interface FeaturesOutput {
  summary: string
  features: FeatureSpec[]
}

export async function generateFeatures(input: GeneratorInput): Promise<FeaturesOutput> {
  const systemPrompt = `You are a senior product manager + tech lead. Produce a comprehensive feature specification for the given product.

RULES:
- 8-15 features total, prioritised P0 (must-ship) → P3 (nice-to-have).
- Every feature has concrete user stories + testable acceptance criteria.
- API surface with HTTP method + path + one-line purpose.
- Data impact names the actual tables/entities touched.
- Edge cases are real failure modes, not hypothetical.
- Effort sizing: XS=<½ day, S=½-2 days, M=2-5 days, L=1-2 weeks, XL=>2 weeks.
- NO generic "as a user I want to use the product" stories.

OUTPUT: valid JSON matching:
{
  "summary": string,                              // one paragraph
  "features": [{
    "name": string,
    "priority": "P0|P1|P2|P3",
    "description": string,                        // 2-3 sentences
    "userStories": string[],                      // 2-4 concrete stories
    "acceptanceCriteria": string[],               // 3-5 testable items
    "apiSurface": [{ "method": string, "path": string, "purpose": string }],
    "dataImpact": string,
    "edgeCases": string[],                        // 2-4 failure modes
    "estimatedEffort": "XS|S|M|L|XL"
  }]
}`

  const upstreamArch = input.architecture ? `\n\nArchitecture context:\n${JSON.stringify(input.architecture).slice(0, 4000)}` : ""
  const upstreamRes  = input.research     ? `\n\nResearch context:\n${JSON.stringify(input.research).slice(0, 3000)}` : ""
  const userPrompt = `Product idea:\n${input.idea}${input.context ? `\n\nAdditional context:\n${input.context}` : ""}${upstreamRes}${upstreamArch}\n\nReturn JSON only.`
  const res = await generate({ systemPrompt, userPrompt, temperature: 0.3, maxTokens: 4000, jsonMode: true, reasoningEffort: "medium" })
  const parsed = await safeParseJSON<FeaturesOutput>(res.content)
  if (!parsed) throw new Error("Features generator returned invalid JSON")
  return parsed
}

// ── Phases ──────────────────────────────────────────────────────────────

export interface PhasesOutput {
  summary: string
  phases: {
    name: string
    duration: string
    goal: string
    features: string[]
    deliverables: string[]
    risks: string[]
    successMetrics: string[]
  }[]
  totalTimeline: string
}

export async function generatePhases(input: GeneratorInput): Promise<PhasesOutput> {
  const systemPrompt = `You are a senior engineering manager. Given a product spec, produce a phased shipping plan.

RULES:
- 3-5 phases, each 2-8 weeks.
- Phase 1 MUST be a credible MVP a founder can ship.
- Each phase has concrete deliverables + success metrics.
- Risks identified are shipping risks, not generic business risks.
- Total timeline is realistic (not optimistic).

OUTPUT: valid JSON:
{
  "summary": string,
  "phases": [{
    "name": string,                               // e.g. "Phase 1: MVP"
    "duration": string,                           // e.g. "4 weeks"
    "goal": string,                               // one sentence
    "features": string[],                         // feature names from upstream
    "deliverables": string[],                     // concrete artefacts
    "risks": string[],
    "successMetrics": string[]                    // measurable (e.g. "100 signups in week 1")
  }],
  "totalTimeline": string                         // e.g. "3-4 months to full release"
}`

  const upstreamFeat = input.features ? `\n\nFeatures context:\n${JSON.stringify(input.features).slice(0, 4000)}` : ""
  const userPrompt = `Product idea:\n${input.idea}${input.context ? `\n\nAdditional context:\n${input.context}` : ""}${upstreamFeat}\n\nReturn JSON only.`
  const res = await generate({ systemPrompt, userPrompt, temperature: 0.3, maxTokens: 2500, jsonMode: true, reasoningEffort: "medium" })
  const parsed = await safeParseJSON<PhasesOutput>(res.content)
  if (!parsed) throw new Error("Phases generator returned invalid JSON")
  return parsed
}

// ── Prompt pack (Cursor / Claude Code ready) ────────────────────────────

export interface PromptPackOutput {
  summary: string
  setupPrompt: string                // first prompt to run
  prompts: {
    name: string
    category: "scaffolding" | "feature" | "ui" | "backend" | "test" | "polish"
    prompt: string                   // ready to paste
    expectedOutput: string
    dependencies: string[]           // e.g. "must run after scaffolding"
  }[]
}

export async function generatePromptPack(input: GeneratorInput): Promise<PromptPackOutput> {
  const systemPrompt = `You are a senior developer who ships production apps with Cursor / Claude Code. Produce a complete prompt pack a developer can paste into their AI IDE to build the given product.

RULES:
- Setup prompt first: scaffolds project, sets tech stack, installs deps.
- 10-20 follow-up prompts, each self-contained and ready to paste.
- Each prompt references the architecture + feature spec by concrete name.
- Dependencies declared so prompts can be run in order.
- NO vague prompts like "build the auth system" — be specific about files, routes, schema.

OUTPUT: valid JSON:
{
  "summary": string,
  "setupPrompt": string,                          // 5-15 line prompt
  "prompts": [{
    "name": string,
    "category": "scaffolding|feature|ui|backend|test|polish",
    "prompt": string,                             // 5-30 lines, ready to paste
    "expectedOutput": string,                     // what files/components it produces
    "dependencies": string[]                      // names of prompts that must run first
  }]
}`

  const upstreamArch = input.architecture ? `\n\nArchitecture:\n${JSON.stringify(input.architecture).slice(0, 3000)}` : ""
  const upstreamFeat = input.features     ? `\n\nFeatures:\n${JSON.stringify(input.features).slice(0, 3500)}` : ""
  const userPrompt = `Product idea:\n${input.idea}${input.context ? `\n\nAdditional context:\n${input.context}` : ""}${upstreamArch}${upstreamFeat}\n\nReturn JSON only.`
  const res = await generate({ systemPrompt, userPrompt, temperature: 0.4, maxTokens: 5000, jsonMode: true, reasoningEffort: "medium" })
  const parsed = await safeParseJSON<PromptPackOutput>(res.content)
  if (!parsed) throw new Error("Prompt pack generator returned invalid JSON")
  return parsed
}

// ── Technical design ────────────────────────────────────────────────────

export interface TechnicalDesignOutput {
  summary: string                                   // 2-3 sentences
  dataModels: {
    name: string
    fields: { name: string; type: string; required?: boolean; notes?: string }[]
    relations: string[]                             // free-text — "userId → User", "items[] → OrderItem"
    indexes: string[]                               // "(userId, createdAt) for activity feed"
    notes?: string
  }[]                                               // 5-12 entities
  services: {
    name: string                                    // "auth-service", "payment-webhook-handler"
    responsibility: string                          // one sentence
    dependencies: string[]                          // names of other services / external APIs
  }[]                                               // 4-8 services
  apiGroups: {
    name: string                                    // "Auth", "Projects", "Webhooks"
    description: string
    endpoints: {
      method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE"
      path: string                                  // "/api/projects/:id"
      description: string                           // one sentence
      auth: boolean                                 // true = requires login
      roles: string[]                               // empty = any logged-in; ["admin"] = admin-only
    }[]
  }[]                                               // 3-6 groups, 4-10 endpoints each
  jobs: {
    name: string                                    // "send-welcome-email", "billing-reconcile-cron"
    trigger: string                                 // "user.signup", "cron daily 03:00 UTC", "webhook payment.success"
    description: string
    retries?: number                                // default 3
  }[]                                               // 0-6 background jobs
}

export async function generateTechnicalDesign(input: GeneratorInput): Promise<TechnicalDesignOutput> {
  const systemPrompt = `You are a senior backend engineer producing a concrete technical design for the given product. Output is consumed directly by Prisma + Next.js code generators, so be precise.

RULES:
- Data models: real entity names (PascalCase), real field types (string, int, datetime, jsonb, etc.), and key indexes for the queries the product actually runs.
- Services: named with concrete responsibilities; if it can fit in one Next.js API route, don't make it a service.
- API endpoints: REST shape with method + path + auth flag + role gate. Path uses :id-style params.
- Background jobs: only include real ones (cron + webhook + signup hook patterns). Skip "future" jobs.
- NO emoji, NO placeholders.

OUTPUT: valid JSON matching:
{
  "summary": string,
  "dataModels": [
    { "name": string,
      "fields": [{ "name": string, "type": string, "required"?: boolean, "notes"?: string }],
      "relations": string[],
      "indexes": string[],
      "notes"?: string }
  ],
  "services": [
    { "name": string, "responsibility": string, "dependencies": string[] }
  ],
  "apiGroups": [
    { "name": string, "description": string,
      "endpoints": [
        { "method": "GET|POST|PUT|PATCH|DELETE", "path": string, "description": string,
          "auth": boolean, "roles": string[] }
      ] }
  ],
  "jobs": [
    { "name": string, "trigger": string, "description": string, "retries"?: number }
  ]
}`

  const upstreamArch = input.architecture ? `\n\nArchitecture context:\n${JSON.stringify(input.architecture).slice(0, 4000)}` : ""
  const upstreamFeat = input.features     ? `\n\nFeature specs:\n${JSON.stringify(input.features).slice(0, 4000)}` : ""
  const userPrompt = `Product idea:\n${input.idea}${input.context ? `\n\nAdditional context:\n${input.context}` : ""}${upstreamArch}${upstreamFeat}\n\nReturn JSON only.`
  const res = await generate({ systemPrompt, userPrompt, temperature: 0.3, maxTokens: 4500, jsonMode: true, reasoningEffort: "medium" })
  const parsed = await safeParseJSON<TechnicalDesignOutput>(res.content)
  if (!parsed) throw new Error("Technical design generator returned invalid JSON")
  return parsed
}

// ── Full blueprint (orchestrator — runs all five in sequence) ───────────

export interface FullBlueprintOutput {
  idea: string
  research:     ResearchOutput
  architecture: ArchitectureOutput
  features:     FeaturesOutput
  phases:       PhasesOutput
  techDesign:   TechnicalDesignOutput
  promptPack:   PromptPackOutput
  generatedAt:  string
}

export async function generateFullBlueprint(input: GeneratorInput): Promise<FullBlueprintOutput> {
  // Sequential so later generators have upstream context. Could be
  // partially parallelised (e.g. research + seed architecture parallel)
  // but sequential gives better coherence.
  const research     = await generateResearch(input)
  const architecture = await generateArchitecture({ ...input, research })
  const features     = await generateFeatures({ ...input, research, architecture })
  const phases       = await generatePhases({ ...input, features })
  const techDesign   = await generateTechnicalDesign({ ...input, architecture, features })
  const promptPack   = await generatePromptPack({ ...input, architecture, features })

  return {
    idea:         input.idea,
    research,
    architecture,
    features,
    phases,
    techDesign,
    promptPack,
    generatedAt:  new Date().toISOString(),
  }
}
