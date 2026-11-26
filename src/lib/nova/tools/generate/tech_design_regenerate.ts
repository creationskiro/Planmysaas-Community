/**
 * Tool: `tech_design.regenerate`
 *
 * Closes P0.8 — wraps the new generateTechnicalDesign() (added in #13.1).
 * Same pattern as architecture.regenerate (#12.2) and the other three
 * generation tools: NovaTask + background runWithLifecycle + draft version.
 *
 * Generator output → DB shape mapping:
 *   TechnicalDesignOutput.summary    → discarded (returned to user)
 *   .dataModels[]                    → DataModelDefinition rows
 *   .services[]                      → ServiceDefinition rows
 *   .apiGroups[]                     → ApiGroup rows + nested ApiEndpoint rows
 *   .jobs[]                          → BackgroundJobDefinition rows
 *
 * Architecture + features are pulled as upstream context so the design
 * names entities the architecture references and exposes endpoints the
 * features need.
 */

import { z } from "zod"
import { db } from "@/lib/db"
import { after } from "next/server"
import { Prisma } from "@/generated/prisma/client"

import { registerTool } from "../registry"
import { ok, err, ERR } from "../envelope"
import type { NovaTool } from "../types"
import { createTask, runWithLifecycle } from "@/lib/nova/tasks/runner"
import { generateTechnicalDesign } from "@/lib/mcp/generators"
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

export const techDesignRegenerateTool: NovaTool<Input, Output> = {
  name: "tech_design.regenerate",
  description:
    "Regenerate the technical design — concrete data models (entities + " +
    "fields + relations + indexes), services with responsibilities + " +
    "dependencies, REST API groups with method/path/auth/role gates, and " +
    "background jobs with triggers. Pulls architecture + features as " +
    "upstream context. Runs in background — returns taskId immediately. " +
    "Current tech design PRESERVED; new one lands as a draft version. " +
    "Cost: ~30-60 seconds.",
  inputSchema:  InputSchema,
  outputSchema: OutputSchema,
  capability:    "canRunAI",
  intent:        "write",
  cost:          { creditsCharged: priceOf("technical-design"), maxOutputTokens: 4500 },
  annotations:   { readOnlyHint: false, openWorldHint: false, cacheableHint: false },

  async execute(input, ctx) {
    if (!ctx.projectId)   return err(ERR.VALIDATION, "ToolContext.projectId required")
    if (!ctx.workspaceId) return err(ERR.VALIDATION, "ToolContext.workspaceId required")

    const project = await db.project.findFirst({
      where: { id: ctx.projectId, workspaceId: ctx.workspaceId, workspace: { deletedAt: null } },
      include: {
        idea:                 { select: { problemStatement: true, oneLineSummary: true, targetAudience: true, businessModel: true, keyFeatures: true } },
        architectureVersions: { orderBy: { createdAt: "desc" }, take: 1, include: { nodes: true, edges: true } },
        featureSpecVersions:  { orderBy: { createdAt: "desc" }, take: 1, include: { specs: true } },
      },
    })
    if (!project) return err(ERR.NOT_FOUND, `Project ${ctx.projectId} not found`)

    const ideaText = composeIdea(project.idea)
    if (!ideaText) {
      return err(ERR.VALIDATION,
        "Project has no idea content yet. Add idea fields first via /app/projects/[id]/idea.")
    }

    const lock = await tryAcquirePipelineLock(project.id, "tech_design.regenerate")
    if (!lock.acquired) {
      return err(ERR.CONFLICT, lock.reason, { retryable: true, details: { existingTaskId: lock.existing.taskId } })
    }

    const task = await createTask({
      projectId:    project.id,
      workspaceId:  ctx.workspaceId,
      userId:       ctx.userId,
      kind:         "tech_design.regenerate",
      input:        { context: input.context ?? null, ideaSummary: ideaText.slice(0, 200) },
      sessionId:    ctx.sessionId,
      parentTurnId: ctx.parentTurnId,
    })

    after(runWithLifecycle(task.id, async () => {
      const architecture = project.architectureVersions[0] ?? undefined
      const features     = project.featureSpecVersions[0]  ?? undefined
      const tdOut = await generateTechnicalDesign({
        idea:    ideaText,
        context: input.context,
        architecture, features,
      })

      const versionId = await db.$transaction(async (tx) => {
        const version = await tx.technicalDesignVersion.create({
          data: { projectId: project.id, versionTag: nextVersionTag(), status: "draft" },
          select: { id: true },
        })

        // Data models — fields/relations/indexes are JSON columns.
        if (tdOut.dataModels?.length) {
          await tx.dataModelDefinition.createMany({
            data: tdOut.dataModels.map(m => ({
              technicalDesignVersionId: version.id,
              name:      m.name,
              fields:    (m.fields    ?? []) as Prisma.InputJsonValue,
              relations: (m.relations ?? []) as Prisma.InputJsonValue,
              indexes:   (m.indexes   ?? []) as Prisma.InputJsonValue,
              notes:     m.notes ?? null,
            })),
          })
        }

        // Services — dependencies is a JSON array column.
        if (tdOut.services?.length) {
          await tx.serviceDefinition.createMany({
            data: tdOut.services.map(s => ({
              technicalDesignVersionId: version.id,
              name:           s.name,
              responsibility: s.responsibility ?? null,
              dependencies:   (s.dependencies ?? []) as Prisma.InputJsonValue,
            })),
          })
        }

        // API groups + nested endpoints. Two-pass: create groups, fetch
        // their ids, then bulk-insert endpoints linked to each group.
        if (tdOut.apiGroups?.length) {
          for (const grp of tdOut.apiGroups) {
            const created = await tx.apiGroup.create({
              data: {
                technicalDesignVersionId: version.id,
                name:        grp.name,
                description: grp.description ?? null,
              },
              select: { id: true },
            })
            if (Array.isArray(grp.endpoints) && grp.endpoints.length > 0) {
              await tx.apiEndpoint.createMany({
                data: grp.endpoints.map(e => ({
                  apiGroupId:  created.id,
                  method:      e.method,
                  path:        e.path,
                  description: e.description ?? null,
                  auth:        e.auth ?? true,
                  roles:       (e.roles ?? []) as Prisma.InputJsonValue,
                })),
              })
            }
          }
        }

        // Background jobs.
        if (tdOut.jobs?.length) {
          await tx.backgroundJobDefinition.createMany({
            data: tdOut.jobs.map(j => ({
              technicalDesignVersionId: version.id,
              name:        j.name,
              trigger:     j.trigger ?? null,
              description: j.description ?? null,
              retries:     typeof j.retries === "number" ? j.retries : 3,
            })),
          })
        }

        return version.id
      })

      const result = {
        technicalDesignVersionId: versionId,
        dataModelCount:           tdOut.dataModels?.length ?? 0,
        serviceCount:             tdOut.services?.length   ?? 0,
        apiGroupCount:            tdOut.apiGroups?.length  ?? 0,
        jobCount:                 tdOut.jobs?.length       ?? 0,
        summary:                  tdOut.summary,
      }

      void await triggerCriticForRegen({
        taskId:          task.id,
        kind:            "tech_design.regenerate",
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
        `Technical design regeneration queued. Lands as a draft version ` +
        `(data models + services + API groups + jobs). Poll GET /api/nova/tasks/${task.id} for status.`,
    })
  },
}

registerTool(techDesignRegenerateTool)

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
