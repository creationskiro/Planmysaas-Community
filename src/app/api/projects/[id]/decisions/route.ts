import { NextRequest, NextResponse } from "next/server"
import { asText, asTextOr, asStringList } from "@/lib/ai/coerce"
import { MODELS } from "@/lib/ai/models"
import { db } from "@/lib/db"
import { CURRENT } from "@/lib/blueprint/current"
import { generate, safeParseJSON } from "@/lib/ai/router"
import { verifyProjectOwnership, requireProjectCapability } from "@/lib/project-guard"
import { preflightOr402, chargeAndReturn } from "@/lib/credits/http"
import { notifyDecisionsGenerated } from "@/lib/notifications/notify"
import { runWithNovaPipeline, pipelineResponse } from "@/lib/nova/pipeline/run-with-nova"
import { enforceStageDeps } from "@/lib/nova/enforce-deps"

export const maxDuration = 180

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const guard = await verifyProjectOwnership(params)
  if (guard instanceof NextResponse) return guard
  const { project } = guard

  const decisions = await db.architectureDecision.findMany({
    where: { projectId: project.id },
    orderBy: { order: "asc" },
  })
  return NextResponse.json(decisions)
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const guard = await verifyProjectOwnership(params)
  if (guard instanceof NextResponse) return guard
  const { project, userId } = guard as any

  const body = await req.json().catch(() => ({}))
  const generate_ai = body.generate === true

  if (generate_ai && !guard.canRunAI) {
    return NextResponse.json({ error: "Your role does not permit AI generation." }, { status: 403 })
  }
  if (!generate_ai && !guard.canWrite) {
    return NextResponse.json({ error: "Your role does not permit creating architecture decisions." }, { status: 403 })
  }

  // Manual create
  if (!generate_ai) {
    const existing = await db.architectureDecision.count({ where: { projectId: project.id } })
    const decision = await db.architectureDecision.create({
      data: {
        projectId: project.id,
        title: asTextOr(body.title, "New Architecture Decision"),
        status: asTextOr(body.status, "proposed", 40),
        context: asText(body.context),
        decision: asText(body.decision),
        rationale: asText(body.rationale),
        consequences: asText(body.consequences),
        alternatives: asText(body.alternatives),
        tags: asStringList(body.tags),
        order: existing,
      },
    })
    return NextResponse.json(decision, { status: 201 })
  }

  // AI generation — credit-gated + dep-gated.
  const dep = await enforceStageDeps(project.id, "decisions")
  if (dep) return dep

  const block = await preflightOr402({ workspaceId: project.workspaceId, action: "decisions", projectId: project.id })
  if (block) return block

  const fullProject = await db.project.findUnique({
    where: { id: project.id },
    include: {
      idea: true,
      architectureVersions: { ...CURRENT.architecture, include: { nodes: true } },
      technicalDesignVersions: { ...CURRENT.techDesign, include: { services: true, dataModels: true } },
    },
  })
  if (!fullProject) return NextResponse.json({ error: "Not found" }, { status: 404 })

  const arch = fullProject.architectureVersions[0]
  const td = fullProject.technicalDesignVersions[0]

  // Background generation wrapped in Nova v3 pipeline.
  const result = await runWithNovaPipeline({
    stage:        "decisions",
    ctx:          { userId, workspaceId: project.workspaceId, projectId: project.id },
    inputSnapshot: { projectId: project.id },
    generator: async (extras) => {
      void extras
      let recordCount = 0
      try {
      // Founder-notes injection — analogous to Claude Code's CLAUDE.md.
      // Prepended to the system prompt so every ADR respects the project's
      // durable preferences (stack bias, constraints, conventions).
      const { founderContextBlock } = await import("@/lib/ai/founder-context")
      const founderCtx = await founderContextBlock(project.id)
      // Spine (decided scope, roles, plans, components, feature titles) + founder
      // notes + validation — so this stage cannot re-decide what earlier stages decided.
      const { blueprintGroundingBlock } = await import("@/lib/blueprint/context")
      const validationBlock = await blueprintGroundingBlock(project.id)

      const systemPrompt = `${founderCtx}You are a senior software architect. Generate Architecture Decision Records (ADRs) for a SaaS product. Return raw JSON only — no markdown fences.`
      const userPrompt = `${validationBlock ? validationBlock + "\n\n" : ""}Generate 8-12 Architecture Decision Records for this product. Return a JSON array:
[{
  "title": "ADR: [decision title]",
  "status": "accepted",
  "context": "why this decision was needed",
  "decision": "what was decided",
  "rationale": "why this option — not the others",
  "consequences": "trade-offs and side-effects",
  "alternatives": "alternatives considered and why rejected",
  "tags": ["category", "layer"]
}]

Product: ${fullProject.name}
Category: ${fullProject.category}
Problem: ${fullProject.idea?.problemStatement ?? "Not specified"}
Tech Stack: ${(fullProject.techStack as any[])?.join(", ") ?? "Not specified"}
Modules: ${arch?.nodes?.map((n: any) => n.label).join(", ") ?? "Not specified"}
Services: ${td?.services?.map((s: any) => s.name).join(", ") ?? "Not specified"}`

      const result = await generate({
        timeoutMs: 120_000,
        provider: "openai",
        model: MODELS.openai.chat,
        systemPrompt,
        userPrompt,
        maxTokens: 8000,
        temperature: 0.3,
        reasoningEffort: "low",
      })

      const parsed = await safeParseJSON<any>(result.content, "openai")
      let records = Array.isArray(parsed) ? parsed : (parsed.decisions ?? parsed.records ?? [parsed])
      if (!Array.isArray(records) || records.length === 0) {
        throw new Error("AI generated no architecture decisions")
      }

      // Audit fix #6.1: atomic transaction ensures either all new records
      // are created or existing records remain intact.
      await db.$transaction([
        db.architectureDecision.deleteMany({ where: { projectId: project.id } }),
        ...records.map((r: any, i: number) =>
          // The model often returns lists (alternatives, consequences) for
          // fields asked as strings; a text column refused them and failed
          // the whole stage (lib/ai/coerce.ts).
          db.architectureDecision.create({
            data: {
              projectId: project.id,
              title: asTextOr(r.title, `Decision ${i + 1}`),
              status: asTextOr(r.status, "accepted", 40),
              context: asText(r.context),
              decision: asText(r.decision),
              rationale: asText(r.rationale),
              consequences: asText(r.consequences),
              alternatives: asText(r.alternatives),
              tags: asStringList(r.tags),
              order: i,
            },
          })
        ),
      ])
      recordCount = records.length

      await db.buildEvent.create({
        data: { projectId: project.id, type: "decisions_generated", status: "success", meta: { count: recordCount } },
      })

      notifyDecisionsGenerated(userId, project.name, project.id)

      await chargeAndReturn({
        workspaceId: project.workspaceId,
        action: "decisions",
        projectId: project.id,
        userId,
      })
      } catch (err: any) {
        console.error("[decisions generate]", err)
        throw err
      }
      return { decisionCount: recordCount }
    },
  })
  return pipelineResponse(result)
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const guard = await requireProjectCapability(params, "canWrite")
  if (guard instanceof NextResponse) return guard
  const { project } = guard

  const body = await req.json().catch(() => ({}))
  if (!body.id) return NextResponse.json({ error: "id required" }, { status: 400 })

  // deleteMany with scoped where avoids the IDOR risk cleanly (delete()
  // only takes a unique key; the old `{id, projectId}` combination isn't
  // a @@unique in the schema so Prisma would either ignore projectId
  // or throw depending on version).
  const { count } = await db.architectureDecision.deleteMany({
    where: { id: body.id, projectId: project.id },
  })
  if (count === 0) return NextResponse.json({ error: "Not found" }, { status: 404 })
  return NextResponse.json({ ok: true })
}
