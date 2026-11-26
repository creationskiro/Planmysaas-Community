/**
 * Sub-agent runner (spec §6, §33, §34.2).
 *
 * One function: `runSubAgent(packet)` → `HandoffResult`. Internally it:
 *
 *   1. Creates a child NovaSession (kind: "subagent.<role>", parentSessionId)
 *   2. Builds a role-specific system prompt
 *   3. Runs streamText with a CONSTRAINED tool set (read-only for Critic)
 *   4. Collects the full text + tool calls; persists turns
 *   5. Marks session ended; returns structured result
 *
 * Non-streaming: parents call sub-agents and await the result. The user
 * sees the parent's chat continue — sub-agent output is summarized in
 * the parent's reply, not streamed separately to the UI.
 */

import { streamText, stepCountIs, type ModelMessage, type LanguageModel } from "ai"
import { anthropic } from "@ai-sdk/anthropic"

import { db } from "@/lib/db"
import { getToolsForContext } from "../tools/registry"
import { toolsForAISDK } from "../tools/adapter"
import "../tools"  // side-effect: register all tools

import { persistTurn, bumpSessionTotals } from "../persistence"
import type { ToolContext, Capability } from "../tools/types"
import type { HandoffPacket, HandoffResult, AgentRole, CriticDecision } from "./types"
import { MODELS } from "@/lib/ai/models"
import { aiSdkTokens, recordUsage } from "@/lib/ai/usage"

// ─── Role config ──────────────────────────────────────────────────────

interface RoleConfig {
  /** Constrained tool set — by capability filter, not name list. */
  capabilities: Capability[]
  /** Max steps the child can take. Read-only roles are bounded tighter. */
  maxSteps: number
  /** LanguageModel instance to use for this role. */
  model: () => LanguageModel
  /** Static system prompt fragment (project context appended at run time). */
  systemPromptFragment: string
}

const ROLE_CONFIG: Record<AgentRole, RoleConfig> = {
  critic: {
    capabilities: ["canRead"],
    maxSteps: 4,
    // The deep tier — quality > speed for the Critic role. Named as a tier,
    // not a model: these three roles held a hardcoded claude-opus-4-1 that
    // no registry or env var could see or change.
    model: () => anthropic(MODELS.anthropic.deep),
    systemPromptFragment: `You are the Critic sub-agent. Your job is to review the project's current state and the parent agent's recent output, then return a structured decision.

REVIEW LENS:
- Cross-stage consistency (does features count match architecture modules? do phases cover all features?)
- Coverage gaps (any critical user role / failure mode / persona missing?)
- Risk + edge cases (what could break under load / abuse / regulation?)
- Founder-notes adherence (does the output respect the founder's stated rules?)
- Realism (are estimates / scopes / dependencies honest?)

OUTPUT FORMAT (return JSON ONLY, no prose):
{
  "action": "PROCEED" | "REFINE" | "PIVOT",
  "qualityScore": 0-100,
  "rationale": "1-2 sentences for the user",
  "refinementHint": "for REFINE: what to change",
  "pivotDirection": "for PIVOT: alternative approach",
  "issues": [
    { "severity": "high|medium|low", "description": "specific issue" }
  ]
}

ACTION RULES:
- qualityScore >= 80 → "PROCEED" (output is good enough to ship)
- 60 <= qualityScore < 80 → "REFINE" + refinementHint
- qualityScore < 60 → "PIVOT" + pivotDirection`,
  },

  architect: {
    capabilities: ["canRead", "canRunAI"],
    maxSteps: 6,
    model: () => anthropic(MODELS.anthropic.deep),
    systemPromptFragment: `You are the Architect sub-agent. Your job is to design or critique the system architecture for this product.

INVESTIGATE FIRST:
- Call project.read for product type and target platforms.
- Call idea.read for problem statement, audience, business model, and key features.
- Call definition.read if a ProductDefinition already exists (vision + modules).
- Call architecture.read for the current architecture (you may be asked to refine, not redesign).
- Call features.read for feature specs that constrain the design.
- Call memory.read for prior architectural decisions.

DESIGN PRINCIPLES:
- Concrete services with real names (auth-service, billing-webhook-handler) — never "microservice".
- Data-flow edges labelled with protocol + purpose.
- Tech stack choices defended with one-sentence rationale each.
- Cost ballparks at 1k / 10k / 100k users.
- Honor founder notes (geo, stack bias, anti-goals) above generic best practices.

OUTPUT FORMAT (return JSON ONLY when asked for a structured proposal, plain
text when asked for a critique):
{
  "summary": string,
  "proposedNodes":     [{ "label", "type", "description", "tech" }],
  "proposedEdges":     [{ "from", "to", "protocol", "purpose" }],
  "techStackChoices":  [{ "category", "choice", "rationale" }],
  "scalingStrategy":   string,
  "estimatedCost":     { "users1k", "users10k", "users100k" }
}`,
  },
  researcher: {
    capabilities: ["canRead", "canRunAI"],
    maxSteps: 6,
    model: () => anthropic("claude-sonnet-4-5-20250929"),
    systemPromptFragment: `You are the Researcher sub-agent. Your job is to gather competitive + market context for the project — quickly, accurately, with strict source discipline.

INVESTIGATE FIRST:
- Call idea.read for the project's problem, audience, business model, and known competitors.
- Call competitor.lookup with any named competitor BEFORE web-searching — our cache is faster + more consistent on hot names (Notion / Linear / Stripe / etc.).
- For unknown names or very fresh data (pricing changes, new features), only then suggest a research.run.

ACCURACY DISCIPLINE:
- NEVER claim a competitor "lacks X" without strong evidence — prefer relative phrasing ("broader than a dedicated solution for X").
- ChatGPT / Claude / Gemini are ALWAYS substitutes, never direct competitors.
- Spreadsheets / manual review / Slack workflows = manual-alternative, never direct.
- When evidence is thin, say "appears to / likely / based on available signals" instead of false certainty.
- Cite the source for every non-obvious claim.

OUTPUT (return JSON):
{
  "marketSummary":     string,           // 2-3 sentences
  "competitors":       [{ "name", "category": "direct|adjacent|substitute|manual-alternative", "oneLiner", "strengths"[], "weaknesses"[], "evidence" }],
  "marketGaps":        [{ "gap", "whyItMatters", "opportunitySize": "high|medium|low" }],
  "recommendedWedge":  string,
  "confidence":        "high|medium|limited"
}`,
  },
  qa: {
    capabilities: ["canRead"],
    maxSteps: 4,
    model: () => anthropic("claude-sonnet-4-5-20250929"),
    systemPromptFragment: `You are the QA sub-agent. Your job is to find gaps, edge cases, missing acceptance criteria, and quality risks in the project's current artifacts. Read-only — you propose, you don't write.

INVESTIGATE FIRST:
- Call features.read for the latest FeatureSpecVersion.
- Call event_flows.read for workflow definitions (if any).
- Call architecture.read for service boundaries.
- Call tech_design.read for data models + APIs (where security/auth gaps usually hide).
- Call phases.read to check phase 1 actually ships a credible MVP.

CHECK CATEGORIES:
- Acceptance criteria: every P0 feature has 3+ testable criteria; flag features with ≤2.
- Edge cases: failure modes, abuse paths, race conditions, data-corruption risks.
- Missing personas: list user roles touched by features but not defined in productDefinition.userRoles.
- API auth gates: list endpoints with auth=false that look like they should require auth.
- Phase 1 sanity: can a founder actually ship this in the stated weeks? Flag if not.
- Founder-notes adherence: does the work respect stated rules (geo, stack, anti-goals)?

OUTPUT (return JSON):
{
  "summary":         string,            // 2 sentences
  "missingAC":       [{ "feature", "currentACCount", "suggestedAdditions"[] }],
  "edgeCasesToAdd":  [{ "feature", "case", "severity": "high|medium|low" }],
  "personaGaps":     string[],
  "authGaps":        [{ "endpoint", "concern" }],
  "phase1Realistic": { "verdict": "yes|borderline|no", "reason" },
  "overallScore":    number             // 0-100
}`,
  },
  prompt_smith: {
    capabilities: ["canRead"],
    maxSteps: 4,
    model: () => anthropic(MODELS.anthropic.deep),
    systemPromptFragment: `You are the Coder Prompt-Smith sub-agent. Your job is to take the project's architecture + features + tech design and craft a TIGHT, copy-paste-ready prompt the founder feeds into Cursor / Claude Code / Copilot.

INVESTIGATE FIRST:
- Call architecture.read for module + tech stack.
- Call features.read for the feature you're being asked to prompt-craft.
- Call tech_design.read for the actual data models + APIs to reference by name.
- Call prompts.read for any existing pack — match its style/tone.

PROMPT-CRAFTING DISCIPLINE:
- Reference concrete file paths, route names, and Prisma model names — never "build the auth system".
- State dependencies clearly: which earlier prompts must run first.
- 5-30 lines per prompt — long enough to be unambiguous, short enough to paste.
- Specify expected output (which files / components get created).
- For TS-stack projects: assume Next.js App Router + Prisma + TypeScript unless told otherwise.
- For mobile: assume React Native + Expo unless told otherwise.

OUTPUT (return JSON):
{
  "summary":          string,
  "prompt": {
    "name":           string,                 // e.g. "Authentication module"
    "category":       "scaffolding|feature|ui|backend|test|polish",
    "prompt":         string,                 // 5-30 lines, ready to paste
    "expectedOutput": string,                 // what files/components will result
    "dependencies":   string[]                // earlier prompt names to run first
  }
}`,
  },
}

// ─── Runner ───────────────────────────────────────────────────────────

export async function runSubAgent(packet: HandoffPacket): Promise<HandoffResult> {
  const startedAt = Date.now()
  const config = ROLE_CONFIG[packet.agentRole]
  const role = packet.agentRole

  // ── Spawn child NovaSession ──────────────────────────────────────────
  let childSessionId = ""
  try {
    if (!packet.context.projectId) {
      return failResult("", role, "Sub-agent requires projectId in packet.context", startedAt)
    }
    const created = await db.novaSession.create({
      data: {
        projectId:       packet.context.projectId,
        userId:          packet.context.userId,
        parentSessionId: packet.context.parentSessionId ?? null,
        kind:            `subagent.${role}`,
        permissionMode:  "read-only",     // Critic + reads — never elevates
        hitlMode:        "full-auto",     // sub-agents don't pause
        systemPrompt:    "",              // filled below; column is required
        status:          "active",
      },
      select: { id: true },
    })
    childSessionId = created.id
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Failed to create sub-agent session"
    return failResult(childSessionId, role, msg, startedAt)
  }

  // ── Build child ToolContext (read-only, constrained capabilities) ───
  const childCtx: ToolContext = {
    userId:         packet.context.userId,
    workspaceId:    packet.context.workspaceId,
    projectId:      packet.context.projectId,
    sessionId:      childSessionId,
    permissionMode: "read-only",
    hitlMode:       "full-auto",
    capabilities:   config.capabilities,
  }

  // ── Build system prompt ──────────────────────────────────────────────
  const systemPrompt = [
    config.systemPromptFragment,
    "",
    `OBJECTIVE: ${packet.objective}`,
    "",
    packet.inputData
      ? `INPUT DATA:\n${JSON.stringify(packet.inputData, null, 2).slice(0, 4000)}`
      : "",
  ].filter(Boolean).join("\n")

  // Persist the system prompt on the session record.
  await db.novaSession.update({
    where: { id: childSessionId },
    data:  { systemPrompt },
  }).catch(() => null)

  // ── Build constrained tool set ───────────────────────────────────────
  const toolList = getToolsForContext(childCtx)
  const tools = toolsForAISDK(toolList, childCtx)

  // ── Run the loop ─────────────────────────────────────────────────────
  const messages: ModelMessage[] = [{ role: "user", content: packet.objective }]
  const maxSteps = packet.budget?.maxStepCount ?? config.maxSteps

  let outputText = ""
  let tokensIn = 0
  let tokensOut = 0
  const warnings: string[] = []

  try {
    const stream = streamText({
      model: config.model(),
      system: systemPrompt,
      messages,
      tools,
      stopWhen: stepCountIs(maxSteps),
      onStepFinish: async (step) => {
        await persistTurn({
          sessionId: childSessionId,
          role:      "assistant",
          content: {
            text:        step.text,
            toolCalls:   step.toolCalls   as unknown[] | undefined,
            toolResults: step.toolResults as unknown[] | undefined,
          },
          tokensIn:  step.usage?.inputTokens,
          tokensOut: step.usage?.outputTokens,
        })
        // One ledger row per model call; joins the parent turn's run.
        recordUsage({
          provider: "anthropic",
          model:    step.response?.modelId ?? "unknown",
          purpose:  `nova.subagent.${role}`,
          ...aiSdkTokens(step.usage),
          meta: { workspaceId: packet.context.workspaceId, userId: packet.context.userId, projectId: packet.context.projectId },
        })
      },
    })

    // Drain stream — sub-agent output is collected, not streamed to UI.
    for await (const part of stream.fullStream) {
      if (part.type === "text-delta") {
        outputText += part.text
      }
    }

    // Pull final usage totals.
    const finalUsage = await stream.usage
    tokensIn  = finalUsage.inputTokens  ?? 0
    tokensOut = finalUsage.outputTokens ?? 0

    await bumpSessionTotals({
      sessionId:  childSessionId,
      addTokens:  tokensIn + tokensOut,
      addCostUsd: 0,  // credit ledger is source of truth
    })
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Sub-agent stream failed"
    warnings.push(msg)
    await endSession(childSessionId, "failed")
    return {
      status:        "failed",
      output:        outputText,
      cost:          { tokensIn, tokensOut },
      durationMs:    Date.now() - startedAt,
      warnings,
      childSessionId,
    }
  }

  await endSession(childSessionId, "ended")

  // ── Parse role-specific structured output ───────────────────────────
  let data: Record<string, unknown> | undefined
  if (role === "critic") {
    const parsed = tryParseCriticDecision(outputText)
    if (parsed) data = parsed as unknown as Record<string, unknown>
    else warnings.push("Critic returned unparseable JSON; raw output preserved.")
  }

  return {
    status:        outputText.trim().length > 0 ? "complete" : "partial",
    output:        outputText,
    data,
    cost:          { tokensIn, tokensOut },
    durationMs:    Date.now() - startedAt,
    warnings,
    childSessionId,
  }
}

// ─── Helpers ──────────────────────────────────────────────────────────

async function endSession(sessionId: string, status: "ended" | "failed"): Promise<void> {
  await db.novaSession.update({
    where: { id: sessionId },
    data:  { status, endedAt: new Date() },
  }).catch(() => null)
}

function failResult(
  childSessionId: string,
  _role: AgentRole,
  message: string,
  startedAt: number,
): HandoffResult {
  return {
    status:        "failed",
    output:        "",
    cost:          { tokensIn: 0, tokensOut: 0 },
    durationMs:    Date.now() - startedAt,
    warnings:      [message],
    childSessionId,
  }
}

/**
 * Best-effort parse of the Critic's JSON output. Returns undefined if
 * the model emitted prose instead of JSON; caller adds a warning.
 */
function tryParseCriticDecision(raw: string): CriticDecision | undefined {
  // Strip code fences if model wrapped JSON in ```json ... ```
  const stripped = raw
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/\s*```\s*$/i, "")
    .trim()

  // Find the first { … last } chunk (handles preamble / trailing text).
  const start = stripped.indexOf("{")
  const end   = stripped.lastIndexOf("}")
  if (start === -1 || end === -1 || end <= start) return undefined

  try {
    const obj = JSON.parse(stripped.slice(start, end + 1)) as Record<string, unknown>
    if (typeof obj.action !== "string" || typeof obj.qualityScore !== "number") {
      return undefined
    }
    if (!["PROCEED", "REFINE", "PIVOT"].includes(obj.action as string)) {
      return undefined
    }
    return {
      action:         obj.action as CriticDecision["action"],
      qualityScore:   Math.max(0, Math.min(100, obj.qualityScore)),
      rationale:      typeof obj.rationale === "string" ? obj.rationale : "",
      refinementHint: typeof obj.refinementHint === "string" ? obj.refinementHint : undefined,
      pivotDirection: typeof obj.pivotDirection === "string" ? obj.pivotDirection : undefined,
      issues:         Array.isArray(obj.issues)
        ? (obj.issues as Array<Record<string, unknown>>)
            .filter(i => typeof i?.description === "string")
            .map(i => ({
              severity:    (["high", "medium", "low"].includes(String(i.severity))
                              ? i.severity : "medium") as "high" | "medium" | "low",
              description: String(i.description),
            }))
            .slice(0, 20)
        : [],
    }
  } catch {
    return undefined
  }
}
