/**
 * Tool: `features.regenerate`
 *
 * Same pattern as architecture.regenerate (#12.2): wraps the existing
 * stateless generateFeatures() from src/lib/mcp/generators.ts, runs in
 * background via NovaTask, writes a NEW FeatureSpecVersion (status:
 * "draft") so prior accepted feature set stays intact.
 *
 * Generator output → DB shape mapping:
 *   FeaturesOutput.summary → discarded (or surface in the task output)
 *   FeaturesOutput.features[] → FeatureSpec rows. Most generator fields
 *     are arrays/objects → JSON columns on FeatureSpec.
 *
 * Field mapping (generator → DB):
 *   name              → title
 *   description       → purpose
 *   userStories       → workflow (joined as multi-line text)
 *   apiSurface        → outputs (Json — array of {method,path,purpose})
 *   acceptanceCriteria→ validations (Json — array of strings)
 *   edgeCases         → edgeCases (Json)
 *   dataImpact        → adminControls.dataImpact OR put in inputs
 *   priority + effort → analyticsEvents.priority/effort (no DB cols for these)
 */

import { z } from "zod"
import { db } from "@/lib/db"
import { after } from "next/server"
import { Prisma } from "@/generated/prisma/client"

import { registerTool } from "../registry"
import { ok, err, ERR } from "../envelope"
import type { NovaTool } from "../types"
import { createTask, runWithLifecycle } from "@/lib/nova/tasks/runner"
import { generateFeatures } from "@/lib/mcp/generators"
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

export const featuresRegenerateTool: NovaTool<Input, Output> = {
  name: "features.regenerate",
  description:
    "Regenerate the feature specifications (8-15 features, prioritized P0→P3, " +
    "with user stories, acceptance criteria, API surface, data impact, " +
    "edge cases, effort sizing) for the current project. Runs in the " +
    "background — returns a taskId immediately. Current features PRESERVED; " +
    "new ones land as a draft version. Takes ~30-60 seconds.",
  inputSchema:  InputSchema,
  outputSchema: OutputSchema,
  capability:    "canRunAI",
  intent:        "write",
  cost:          { creditsCharged: priceOf("features"), maxOutputTokens: 4000 },
  annotations:   { readOnlyHint: false, openWorldHint: false, cacheableHint: false },

  async execute(input, ctx) {
    if (!ctx.projectId)   return err(ERR.VALIDATION, "ToolContext.projectId required")
    if (!ctx.workspaceId) return err(ERR.VALIDATION, "ToolContext.workspaceId required")

    const project = await db.project.findFirst({
      where: {
        id:          ctx.projectId,
        workspaceId: ctx.workspaceId,
        workspace:   { deletedAt: null },
      },
      include: {
        idea:                 { select: { problemStatement: true, oneLineSummary: true, targetAudience: true, businessModel: true, keyFeatures: true } },
        researchRuns:         { orderBy: { createdAt: "desc" }, take: 1, select: { deepResearchJson: true } },
        architectureVersions: { orderBy: { createdAt: "desc" }, take: 1, include: { nodes: true, edges: true } },
      },
    })
    if (!project) return err(ERR.NOT_FOUND, `Project ${ctx.projectId} not found`)

    const ideaText = composeIdea(project.idea)
    if (!ideaText) {
      return err(ERR.VALIDATION,
        "Project has no idea content yet. Add idea fields first via /app/projects/[id]/idea.")
    }

    const lock = await tryAcquirePipelineLock(project.id, "features.regenerate")
    if (!lock.acquired) {
      return err(ERR.CONFLICT, lock.reason, { retryable: true, details: { existingTaskId: lock.existing.taskId } })
    }

    const task = await createTask({
      projectId:    project.id,
      workspaceId:  ctx.workspaceId,
      userId:       ctx.userId,
      kind:         "features.regenerate",
      input:        { context: input.context ?? null, ideaSummary: ideaText.slice(0, 200) },
      sessionId:    ctx.sessionId,
      parentTurnId: ctx.parentTurnId,
    })

    after(runWithLifecycle(task.id, async () => {
      const research     = project.researchRuns[0]?.deepResearchJson ?? undefined
      const architecture = project.architectureVersions[0] ?? undefined
      const featOut      = await generateFeatures({
        idea:         ideaText,
        context:      input.context,
        research,
        architecture,
      })

      const versionId = await db.$transaction(async (tx) => {
        const version = await tx.featureSpecVersion.create({
          data: { projectId: project.id, versionTag: nextVersionTag(), status: "draft" },
          select: { id: true },
        })

        if (featOut.features?.length) {
          await tx.featureSpec.createMany({
            data: featOut.features.map((f, i) => ({
              featureSpecVersionId: version.id,
              title:           f.name,
              purpose:         f.description ?? null,
              workflow:        Array.isArray(f.userStories) ? f.userStories.join("\n") : null,
              outputs:         (f.apiSurface         as Prisma.InputJsonValue) ?? Prisma.JsonNull,
              validations:    (f.acceptanceCriteria as Prisma.InputJsonValue) ?? Prisma.JsonNull,
              edgeCases:      (f.edgeCases          as Prisma.InputJsonValue) ?? Prisma.JsonNull,
              adminControls:  ({ dataImpact: f.dataImpact ?? null }) as Prisma.InputJsonValue,
              analyticsEvents: ({ priority: f.priority, effort: f.estimatedEffort }) as Prisma.InputJsonValue,
              order:           i,
            })),
          })
        }

        return version.id
      })

      const result = {
        featureSpecVersionId: versionId,
        featureCount:         featOut.features?.length ?? 0,
        summary:              featOut.summary,
      }

      void await triggerCriticForRegen({
        taskId:          task.id,
        kind:            "features.regenerate",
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
        `Features regeneration queued. Runs in the background — typical ` +
        `30-60 seconds. New version lands as a draft so your current ` +
        `features stay intact. Poll GET /api/nova/tasks/${task.id} for status.`,
    })
  },
}

registerTool(featuresRegenerateTool)

// ─── Helpers (duplicated from architecture_regenerate to avoid coupling) ──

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
