/**
 * Tool: `architecture.regenerate`
 *
 * Wraps the existing stateless `generateArchitecture()` from
 * src/lib/mcp/generators.ts (recon §28.1 — reuse, don't replicate).
 *
 * Lifecycle:
 *   1. Tool returns INSTANTLY with { taskId, status: "queued" }
 *   2. NovaTask runs in background (Vercel `after()`):
 *      a. Pulls fresh project state (idea, optional research)
 *      b. Calls generateArchitecture({ idea, context, research })
 *      c. Writes a NEW ArchitectureVersion (status: "draft") + nodes + edges
 *      d. NEVER overwrites existing accepted versions — old ones preserved
 *   3. Client polls GET /api/nova/tasks/[id] until status: "complete"
 *   4. Output payload carries the new architectureVersionId for UI deep-link
 *
 * Why "draft" status (not direct write to current):
 *   - User gets to compare vs. their current architecture before promoting
 *   - Audit fix #10.1 lesson: never destroy prior persisted artifact on
 *     a regen, even partial AI failure leaves the old version intact
 *   - Promote-to-active flow lands in a later commit; for now the user
 *     can switch via the existing version-picker UI
 *
 * Capability: canRunAI (charges credits — see hooks; not double-charged here).
 */

import { z } from "zod"
import { db } from "@/lib/db"
import { after } from "next/server"
import { Prisma } from "@/generated/prisma/client"

import { registerTool } from "../registry"
import { ok, err, ERR } from "../envelope"
import type { NovaTool } from "../types"
import { createTask, runWithLifecycle } from "@/lib/nova/tasks/runner"
import { generateArchitecture } from "@/lib/mcp/generators"
import { triggerCriticForRegen } from "@/lib/nova/agents/auto-critic"
import { tryAcquirePipelineLock } from "@/lib/nova/pipeline-lock"
import { priceOf } from "@/lib/credits/metered"

const InputSchema = z.object({
  /**
   * Optional extra context to factor into the regeneration. Useful for
   * "regenerate but emphasize observability" — appended to the system
   * prompt verbatim.
   */
  context: z.string().max(2000).optional(),
}).strict()

const OutputSchema = z.object({
  taskId:  z.string(),
  status:  z.enum(["queued", "running", "complete", "failed"]),
  message: z.string(),
})

type Input  = z.infer<typeof InputSchema>
type Output = z.infer<typeof OutputSchema>

export const architectureRegenerateTool: NovaTool<Input, Output> = {
  name: "architecture.regenerate",
  description:
    "Regenerate the system architecture (modules, services, edges, tech " +
    "stack, data model, scaling strategy, cost estimates) for the current " +
    "project. Runs in the background — returns a taskId immediately. The " +
    "current architecture is PRESERVED; the new one lands as a draft " +
    "version. Use when the founder asks to redesign or after major idea " +
    "changes. Takes ~30-60 seconds.",
  inputSchema:  InputSchema,
  outputSchema: OutputSchema,
  capability:    "canRunAI",
  intent:        "write",
  cost:          { creditsCharged: priceOf("architecture"), maxOutputTokens: 4000 },
  annotations:   { readOnlyHint: false, openWorldHint: false, cacheableHint: false },

  async execute(input, ctx) {
    if (!ctx.projectId)   return err(ERR.VALIDATION,   "ToolContext.projectId required")
    if (!ctx.workspaceId) return err(ERR.VALIDATION,   "ToolContext.workspaceId required")

    // Pull the project + idea NOW so we fail fast if the project is missing
    // (instead of failing inside the background worker).
    const project = await db.project.findFirst({
      where: {
        id:          ctx.projectId,
        workspaceId: ctx.workspaceId,
        workspace:   { deletedAt: null },
      },
      include: {
        idea:        { select: { problemStatement: true, oneLineSummary: true, targetAudience: true, businessModel: true, keyFeatures: true } },
        researchRuns: { orderBy: { createdAt: "desc" }, take: 1, select: { deepResearchJson: true } },
      },
    })
    if (!project) return err(ERR.NOT_FOUND, `Project ${ctx.projectId} not found`)

    const ideaText = composeIdea(project.idea)
    if (!ideaText) {
      return err(ERR.VALIDATION,
        "Project has no idea content yet. Add idea fields first via /app/projects/[id]/idea.")
    }

    // ── Pipeline lock (spec §14) — refuse if another regen of the same
    //    stage is already running for this project. ────────────────────
    const lock = await tryAcquirePipelineLock(project.id, "architecture.regenerate")
    if (!lock.acquired) {
      return err(ERR.CONFLICT, lock.reason, { retryable: true, details: { existingTaskId: lock.existing.taskId } })
    }

    // ── Create the task record (queued) ─────────────────────────────
    const task = await createTask({
      projectId:    project.id,
      workspaceId:  ctx.workspaceId,
      userId:       ctx.userId,
      kind:         "architecture.regenerate",
      input:        { context: input.context ?? null, ideaSummary: ideaText.slice(0, 200) },
      sessionId:    ctx.sessionId,
      parentTurnId: ctx.parentTurnId,
    })

    // ── Background work via Vercel after() ───────────────────────────
    after(runWithLifecycle(task.id, async () => {
      // Build the generator input.
      const research = project.researchRuns[0]?.deepResearchJson ?? undefined
      const archOut  = await generateArchitecture({
        idea:     ideaText,
        context:  input.context,
        research,
      })

      // Persist as a NEW draft version (atomic).
      const versionId = await db.$transaction(async (tx) => {
        const version = await tx.architectureVersion.create({
          data: {
            projectId:  project.id,
            versionTag: nextVersionTag(),
            status:     "draft",
          },
          select: { id: true },
        })

        // Nodes: keep label/type/description; tuck `tech` into meta JSON
        // since the schema's ArchitectureNode model has no `tech` column.
        if (archOut.nodes?.length) {
          await tx.architectureNode.createMany({
            data: archOut.nodes.map((n, i) => ({
              architectureVersionId: version.id,
              label:       n.label,
              type:        n.type,
              description: n.description ?? null,
              meta:        { tech: n.tech ?? null } as Prisma.InputJsonValue,
              order:       i,
            })),
          })
        }

        // Edges: resolve from/to to actual node ids by label.
        if (archOut.edges?.length) {
          const created = await tx.architectureNode.findMany({
            where:  { architectureVersionId: version.id },
            select: { id: true, label: true },
          })
          const byLabel = new Map(created.map(n => [n.label, n.id]))

          const edgeRows = archOut.edges
            .map(e => ({
              architectureVersionId: version.id,
              fromNodeId: byLabel.get(e.from),
              toNodeId:   byLabel.get(e.to),
              label:      e.protocol ? `${e.protocol}: ${e.purpose ?? ""}`.slice(0, 200) : (e.purpose ?? null),
            }))
            .filter((row): row is typeof row & { fromNodeId: string; toNodeId: string } =>
              !!row.fromNodeId && !!row.toNodeId,
            )

          if (edgeRows.length) {
            await tx.architectureEdge.createMany({ data: edgeRows })
          }
        }

        return version.id
      })

      const result = {
        architectureVersionId: versionId,
        nodeCount:             archOut.nodes?.length  ?? 0,
        edgeCount:             archOut.edges?.length  ?? 0,
        techStackCount:        archOut.techStack?.length ?? 0,
        summary:               archOut.summary,
      }

      // Auto-Critic — runs synchronously inside the worker so the task's
      // final output already includes the critic decision (UI doesn't need
      // a second poll). Best-effort; never throws.
      void await triggerCriticForRegen({
        taskId:           task.id,
        kind:             "architecture.regenerate",
        userId:           ctx.userId,
        workspaceId:      ctx.workspaceId,
        projectId:        project.id,
        parentSessionId:  ctx.sessionId,
        workerOutput:     result,
      })

      return result
    }))

    return ok({
      taskId:  task.id,
      status:  "queued" as const,
      message:
        "Architecture regeneration queued. Runs in the background — typical " +
        "30-60 seconds. Poll GET /api/nova/tasks/" + task.id +
        " for status. New version lands as a draft so your current " +
        "architecture stays intact.",
    })
  },
}

registerTool(architectureRegenerateTool)

// ─── Helpers ───────────────────────────────────────────────────────────

/**
 * Compose a single-string "idea" payload for the generator from the
 * structured ProjectIdea row. Nulls collapse cleanly. Returns empty
 * string when nothing usable is present.
 */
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

/**
 * Best-effort version tag. Doesn't read existing versions — that race is
 * fine because versionTag is informational (the row's createdAt is
 * authoritative for ordering).
 */
function nextVersionTag(): string {
  return `v${new Date().toISOString().slice(0, 10)}-${Math.random().toString(36).slice(2, 6)}`
}
