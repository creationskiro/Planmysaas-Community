/**
 * Tool: `phases.regenerate`
 *
 * Wraps generatePhases() — produces a 3-5 phase development plan from
 * the current project state. Lands as a draft PhasePlanVersion.
 *
 * Generator output → DB shape mapping:
 *   PhasesOutput.phases[].name           → DevelopmentPhase.name
 *   .duration ("2-4 weeks")              → estimatedWeeks (parsed)
 *   .goal + .deliverables (joined)       → description
 *   .features (array)                    → milestones (Json)
 *   .risks  (array)                      → risks       (Json)
 *   .successMetrics (array)              → definitionOfDone (Json)
 */

import { z } from "zod"
import { db } from "@/lib/db"
import { after } from "next/server"
import { Prisma } from "@/generated/prisma/client"

import { registerTool } from "../registry"
import { ok, err, ERR } from "../envelope"
import type { NovaTool } from "../types"
import { createTask, runWithLifecycle } from "@/lib/nova/tasks/runner"
import { generatePhases } from "@/lib/mcp/generators"
import { triggerCriticForRegen } from "@/lib/nova/agents/auto-critic"
import { tryAcquirePipelineLock } from "@/lib/nova/pipeline-lock"
import { priceOf } from "@/lib/credits/metered"

const InputSchema = z.object({
  context: z.string().max(2000).optional(),
}).strict()

const OutputSchema = z.object({
  taskId:  z.string(),
  status:  z.enum(["queued", "running", "complete", "failed"]),
  message: z.string(),
})

type Input  = z.infer<typeof InputSchema>
type Output = z.infer<typeof OutputSchema>

export const phasesRegenerateTool: NovaTool<Input, Output> = {
  name: "phases.regenerate",
  description:
    "Regenerate the development phase plan (3-5 phases, MVP → polish, " +
    "with deliverables, risks, success metrics) for the current project. " +
    "Pulls feature specs as upstream context for realistic scoping. Runs " +
    "in background — returns taskId immediately. Current phase plan " +
    "PRESERVED; new one lands as a draft version. Cost: ~20-40 seconds.",
  inputSchema:  InputSchema,
  outputSchema: OutputSchema,
  capability:    "canRunAI",
  intent:        "write",
  cost:          { creditsCharged: priceOf("phases"), maxOutputTokens: 3000 },
  annotations:   { readOnlyHint: false, openWorldHint: false, cacheableHint: false },

  async execute(input, ctx) {
    if (!ctx.projectId)   return err(ERR.VALIDATION, "ToolContext.projectId required")
    if (!ctx.workspaceId) return err(ERR.VALIDATION, "ToolContext.workspaceId required")

    const project = await db.project.findFirst({
      where: { id: ctx.projectId, workspaceId: ctx.workspaceId, workspace: { deletedAt: null } },
      include: {
        idea:                { select: { problemStatement: true, oneLineSummary: true, targetAudience: true, businessModel: true, keyFeatures: true } },
        featureSpecVersions: { orderBy: { createdAt: "desc" }, take: 1, include: { specs: true } },
      },
    })
    if (!project) return err(ERR.NOT_FOUND, `Project ${ctx.projectId} not found`)

    const ideaText = composeIdea(project.idea)
    if (!ideaText) return err(ERR.VALIDATION, "Project has no idea content yet.")

    const lock = await tryAcquirePipelineLock(project.id, "phases.regenerate")
    if (!lock.acquired) {
      return err(ERR.CONFLICT, lock.reason, { retryable: true, details: { existingTaskId: lock.existing.taskId } })
    }

    const task = await createTask({
      projectId: project.id, workspaceId: ctx.workspaceId, userId: ctx.userId,
      kind: "phases.regenerate",
      input: { context: input.context ?? null, ideaSummary: ideaText.slice(0, 200) },
      sessionId: ctx.sessionId, parentTurnId: ctx.parentTurnId,
    })

    after(runWithLifecycle(task.id, async () => {
      const features = project.featureSpecVersions[0] ?? undefined
      const phasesOut = await generatePhases({
        idea: ideaText, context: input.context, features,
      })

      const versionId = await db.$transaction(async (tx) => {
        const version = await tx.phasePlanVersion.create({
          data: { projectId: project.id, versionTag: nextVersionTag(), status: "draft" },
          select: { id: true },
        })

        if (phasesOut.phases?.length) {
          await tx.developmentPhase.createMany({
            data: phasesOut.phases.map((p, i) => ({
              phasePlanVersionId: version.id,
              phaseNumber:        i + 1,
              name:               p.name,
              description:        [
                p.goal && `Goal: ${p.goal}`,
                Array.isArray(p.deliverables) && p.deliverables.length > 0 && `Deliverables: ${p.deliverables.join(", ")}`,
              ].filter(Boolean).join("\n"),
              milestones:        (p.features        ?? []) as Prisma.InputJsonValue,
              risks:             (p.risks           ?? []) as Prisma.InputJsonValue,
              definitionOfDone:  (p.successMetrics  ?? []) as Prisma.InputJsonValue,
              estimatedWeeks:     parseDurationWeeks(p.duration),
            })),
          })
        }

        return version.id
      })

      const result = {
        phasePlanVersionId: versionId,
        phaseCount:         phasesOut.phases?.length ?? 0,
        totalTimeline:      phasesOut.totalTimeline,
        summary:            phasesOut.summary,
      }

      void await triggerCriticForRegen({
        taskId:          task.id,
        kind:            "phases.regenerate",
        userId:          ctx.userId,
        workspaceId:     ctx.workspaceId,
        projectId:       project.id,
        parentSessionId: ctx.sessionId,
        workerOutput:    result,
      })

      return result
    }))

    return ok({
      taskId:  task.id,
      status:  "queued" as const,
      message:
        `Phase plan regeneration queued. New version lands as a draft. ` +
        `Poll GET /api/nova/tasks/${task.id} for status.`,
    })
  },
}

registerTool(phasesRegenerateTool)

// ─── Helpers ───────────────────────────────────────────────────────────

function composeIdea(idea: {
  problemStatement: string | null
  oneLineSummary:   string | null
  targetAudience:   string | null
  businessModel:    string | null
  keyFeatures:      Prisma.JsonValue
} | null): string {
  if (!idea) return ""
  const parts: string[] = []
  if (idea.oneLineSummary)   parts.push(`Summary: ${idea.oneLineSummary}`)
  if (idea.problemStatement) parts.push(`Problem: ${idea.problemStatement}`)
  if (idea.targetAudience)   parts.push(`Audience: ${idea.targetAudience}`)
  if (idea.businessModel)    parts.push(`Business model: ${idea.businessModel}`)
  if (Array.isArray(idea.keyFeatures) && idea.keyFeatures.length > 0) {
    parts.push(`Key features: ${(idea.keyFeatures as unknown[]).map(String).join(", ")}`)
  }
  return parts.join("\n").trim()
}

function nextVersionTag(): string {
  return `v${new Date().toISOString().slice(0, 10)}-${Math.random().toString(36).slice(2, 6)}`
}

/**
 * Parse the generator's free-text duration ("2-4 weeks", "3 weeks", "1 month")
 * into an integer week count. Falls back to NULL when unparseable —
 * the schema column is nullable.
 */
function parseDurationWeeks(raw: string | undefined): number | null {
  if (!raw) return null
  const text = raw.toLowerCase().trim()
  // Range: "2-4 weeks" → use the upper bound
  const range = text.match(/(\d+)\s*-\s*(\d+)\s*week/)
  if (range) return parseInt(range[2], 10)
  const single = text.match(/(\d+)\s*week/)
  if (single) return parseInt(single[1], 10)
  // "1 month" → 4 weeks
  const months = text.match(/(\d+)\s*month/)
  if (months) return parseInt(months[1], 10) * 4
  return null
}
