/**
 * Meta-tool: `agent.spawn`
 *
 * Lets the main Nova chat invoke a sub-agent. Currently only `critic`
 * is implemented (#10.x). Architect / Researcher / QA / Prompt-Smith
 * stubs are registered in agents/run.ts but their system prompts are
 * placeholder until the corresponding regenerate tools land.
 *
 * Semantics:
 *   - Synchronous (parent awaits child result before continuing).
 *   - Read-only: spawned sub-agent permission_mode is forced to
 *     "read-only" regardless of parent. Sub-agents NEVER write.
 *   - Cost: gated as canRunAI because the sub-agent burns model tokens
 *     even though it doesn't run a write tool itself.
 */

import { z } from "zod"
import { registerTool } from "../registry"
import { ok, err, ERR } from "../envelope"
import { runSubAgent } from "@/lib/nova/agents/run"
import type { AgentRole } from "@/lib/nova/agents/types"
import type { NovaTool } from "../types"

const InputSchema = z.object({
  /** Which sub-agent to spawn. v0 only "critic" is fully implemented. */
  agent: z.enum(["critic", "architect", "researcher", "qa", "prompt_smith"]),
  /** What you want the child to do. 1-2 sentences. */
  objective: z.string().min(10).max(2000),
  /** Optional structured input the child gets in its system prompt. */
  inputData: z.record(z.string(), z.unknown()).optional(),
  /** Override step budget for the child (default per-role). */
  maxStepCount: z.number().int().min(1).max(20).optional(),
}).strict()

const OutputSchema = z.object({
  childSessionId: z.string(),
  status:         z.enum(["complete", "failed", "partial", "needs_clarification"]),
  output:         z.string(),
  data:           z.record(z.string(), z.unknown()).optional(),
  durationMs:     z.number(),
  cost:           z.object({ tokensIn: z.number(), tokensOut: z.number() }),
  warnings:       z.array(z.string()),
})

type Input  = z.infer<typeof InputSchema>
type Output = z.infer<typeof OutputSchema>

export const agentSpawnTool: NovaTool<Input, Output> = {
  name: "agent.spawn",
  description:
    "Invoke a specialized sub-agent. Supported roles:\n" +
    "  - critic       — review any recent output, returns CriticDecision " +
    "(action: PROCEED|REFINE|PIVOT + qualityScore + issues).\n" +
    "  - architect    — design or critique system architecture (modules, " +
    "services, edges, tech stack, scaling, cost estimates).\n" +
    "  - researcher   — gather competitive + market context (competitors, " +
    "gaps, recommended wedge). Calls competitor.lookup before web search.\n" +
    "  - qa           — find missing acceptance criteria, edge cases, auth " +
    "gaps, and check phase 1 ships a credible MVP.\n" +
    "  - prompt_smith — craft a TIGHT copy-paste-ready prompt for Cursor / " +
    "Claude Code referencing concrete file paths + Prisma model names.\n" +
    "Sub-agents run synchronously: this tool blocks until the child returns. " +
    "Use this when the user asks for a review, second opinion, deep design " +
    "thinking, or competitor scan beyond what the parent loop can do.",
  inputSchema:  InputSchema,
  outputSchema: OutputSchema,
  capability: "canRunAI",
  intent:     "write",  // model tokens are burned → write-intent for cost gating
  cost:       { creditsCharged: 5 },  // placeholder; charged via ledger when wired
  annotations: { readOnlyHint: false, openWorldHint: false, cacheableHint: false },

  async execute(input, ctx) {
    if (!ctx.projectId) {
      return err(ERR.VALIDATION, "ToolContext.projectId is required for agent.spawn")
    }
    if (!ctx.sessionId) {
      return err(ERR.UNAVAILABLE, "agent.spawn requires a parent chat session")
    }

    // All 5 sub-agent roles are now implemented (#16 fleshed out
    // Researcher / QA / Prompt-Smith prompts; Architect was already
    // designed; Critic from #10).

    try {
      const result = await runSubAgent({
        agentRole: input.agent as AgentRole,
        objective: input.objective,
        context: {
          userId:          ctx.userId,
          workspaceId:     ctx.workspaceId,
          projectId:       ctx.projectId,
          parentSessionId: ctx.sessionId,
        },
        inputData: input.inputData,
        budget: {
          maxStepCount: input.maxStepCount,
        },
      })

      return ok({
        childSessionId: result.childSessionId,
        status:         result.status,
        output:         result.output.slice(0, 8000),  // hard cap for parent prompt
        data:           result.data,
        durationMs:     result.durationMs,
        cost:           result.cost,
        warnings:       result.warnings,
      })
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Sub-agent invocation failed"
      return err(ERR.INTERNAL, `agent.spawn: ${msg}`, { retryable: true })
    }
  },
}

registerTool(agentSpawnTool)
