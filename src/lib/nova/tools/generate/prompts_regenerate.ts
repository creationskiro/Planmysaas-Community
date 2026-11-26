/**
 * Tool: `prompts.regenerate`
 *
 * Wraps generatePromptPack() — produces a copy-paste-ready prompt pack
 * the founder feeds into Cursor / Claude Code / Copilot to actually
 * build their product. Lands as a draft PromptPack.
 *
 * Generator output → DB shape mapping:
 *   PromptPackOutput.summary    → PromptPack.label
 *   .setupPrompt                → PromptPackItem (category: "scaffolding", first item)
 *   .prompts[]                  → PromptPackItem rows in order
 */

import { z } from "zod"
import { db } from "@/lib/db"
import { after } from "next/server"
import { Prisma } from "@/generated/prisma/client"

import { registerTool } from "../registry"
import { ok, err, ERR } from "../envelope"
import type { NovaTool } from "../types"
import { createTask, runWithLifecycle } from "@/lib/nova/tasks/runner"
import { generatePromptPack } from "@/lib/mcp/generators"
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

export const promptsRegenerateTool: NovaTool<Input, Output> = {
  name: "prompts.regenerate",
  description:
    "Regenerate the AI prompt pack — copy-paste-ready prompts the founder " +
    "feeds into Cursor / Claude Code / Copilot to build their product. " +
    "Includes setup prompt + 10-20 follow-up prompts categorized by " +
    "scaffolding/feature/ui/backend/test/polish, with explicit dependency " +
    "ordering. Pulls architecture + features as upstream context. Runs in " +
    "background. Cost: ~30-60 seconds.",
  inputSchema:  InputSchema,
  outputSchema: OutputSchema,
  capability:    "canRunAI",
  intent:        "write",
  cost:          { creditsCharged: priceOf("prompts"), maxOutputTokens: 5000 },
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
    if (!ideaText) return err(ERR.VALIDATION, "Project has no idea content yet.")

    const lock = await tryAcquirePipelineLock(project.id, "prompts.regenerate")
    if (!lock.acquired) {
      return err(ERR.CONFLICT, lock.reason, { retryable: true, details: { existingTaskId: lock.existing.taskId } })
    }

    const task = await createTask({
      projectId: project.id, workspaceId: ctx.workspaceId, userId: ctx.userId,
      kind: "prompts.regenerate",
      input: { context: input.context ?? null, ideaSummary: ideaText.slice(0, 200) },
      sessionId: ctx.sessionId, parentTurnId: ctx.parentTurnId,
    })

    after(runWithLifecycle(task.id, async () => {
      const architecture = project.architectureVersions[0] ?? undefined
      const features     = project.featureSpecVersions[0]  ?? undefined
      const packOut = await generatePromptPack({
        idea:    ideaText,
        context: input.context,
        architecture, features,
      })

      const packId = await db.$transaction(async (tx) => {
        const pack = await tx.promptPack.create({
          data: {
            projectId:  project.id,
            versionTag: nextVersionTag(),
            label:      packOut.summary?.slice(0, 200) ?? null,
            status:     "draft",
          },
          select: { id: true },
        })

        // Seed first row with the setup prompt (category: "scaffolding").
        const items: Array<{
          promptPackId: string
          category:     string
          label:        string
          content:      string
          order:        number
        }> = []
        let order = 0

        if (packOut.setupPrompt) {
          items.push({
            promptPackId: pack.id,
            category:     "scaffolding",
            label:        "Project setup",
            content:      packOut.setupPrompt,
            order:        order++,
          })
        }

        for (const p of packOut.prompts ?? []) {
          items.push({
            promptPackId: pack.id,
            category:     p.category ?? "feature",
            label:        p.name ?? `Prompt ${order + 1}`,
            content:      p.prompt ?? "",
            order:        order++,
          })
        }

        if (items.length > 0) {
          await tx.promptPackItem.createMany({ data: items })
        }

        return pack.id
      })

      void Prisma   // silence unused-import lint when no JsonValue casts needed

      const result = {
        promptPackId: packId,
        itemCount:    (packOut.prompts?.length ?? 0) + (packOut.setupPrompt ? 1 : 0),
        summary:      packOut.summary,
      }

      void await triggerCriticForRegen({
        taskId:          task.id,
        kind:            "prompts.regenerate",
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
        `Prompt pack regeneration queued. Lands as a draft pack with ` +
        `setup + 10-20 follow-up prompts ordered by dependency. ` +
        `Poll GET /api/nova/tasks/${task.id} for status.`,
    })
  },
}

registerTool(promptsRegenerateTool)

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
