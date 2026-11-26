import { NextRequest, NextResponse } from "next/server"
import { asText, asTextOr } from "@/lib/ai/coerce"
import { MODELS } from "@/lib/ai/models"
import { db } from "@/lib/db"
import { CURRENT } from "@/lib/blueprint/current"
import { generate, safeParseJSON } from "@/lib/ai/router"
import { verifyProjectOwnership, requireProjectCapability } from "@/lib/project-guard"
import { preflightOr402, chargeAndReturn } from "@/lib/credits/http"
import { notifyInitiativesGenerated } from "@/lib/notifications/notify"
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

  const initiatives = await db.initiative.findMany({
    where: { projectId: project.id },
    orderBy: { order: "asc" },
  })
  return NextResponse.json(initiatives)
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
    return NextResponse.json({ error: "Your role does not permit creating initiatives." }, { status: 403 })
  }

  if (!generate_ai) {
    const existing = await db.initiative.count({ where: { projectId: project.id } })
    const initiative = await db.initiative.create({
      data: {
        projectId: project.id,
        title: body.title ?? "New Initiative",
        description: body.description,
        goal: body.goal,
        epics: body.epics ?? [],
        status: body.status ?? "planned",
        priority: body.priority ?? "medium",
        order: existing,
      },
    })
    return NextResponse.json(initiative, { status: 201 })
  }

  // AI: generate initiative hierarchy — dep + credit gated.
  const dep = await enforceStageDeps(project.id, "initiatives")
  if (dep) return dep

  const block = await preflightOr402({ workspaceId: project.workspaceId, action: "initiatives", projectId: project.id })
  if (block) return block

  const fullProject = await db.project.findUnique({
    where: { id: project.id },
    include: {
      idea: true,
      productDefinition: true,
      featureSpecVersions: { ...CURRENT.features, include: { specs: true } },
      phasePlanVersions: { ...CURRENT.phases, include: { phases: true } },
    },
  })
  if (!fullProject) return NextResponse.json({ error: "Not found" }, { status: 404 })

  const specs = fullProject.featureSpecVersions[0]?.specs ?? []
  const phases = fullProject.phasePlanVersions[0]?.phases ?? []
  const modules = (fullProject.productDefinition?.coreModules as any[]) ?? []

  // Background generation wrapped in Nova v3 pipeline.
  const result = await runWithNovaPipeline({
    stage:        "initiatives",
    ctx:          { userId, workspaceId: project.workspaceId, projectId: project.id },
    inputSnapshot: { projectId: project.id },
    generator: async (extras) => {
      void extras
      let initiativeCount = 0
      try {
      // Spine (decided scope, roles, plans, components, feature titles) + founder
      // notes + validation — so this stage cannot re-decide what earlier stages decided.
      const { blueprintGroundingBlock } = await import("@/lib/blueprint/context")
      const validationBlock = await blueprintGroundingBlock(fullProject.id)
      const systemPrompt = `You are an agile delivery strategist. Generate strategic initiatives that group feature work into meaningful business outcomes. Return raw JSON only.`
      const userPrompt = `${validationBlock ? validationBlock + "\n\n" : ""}Generate 6-8 initiatives for this product using Agile Initiative → Epic → Story hierarchy.

Return a JSON array:
[{
  "title": "Initiative title — business outcome in 3-6 words",
  "description": "1-2 sentence description of what this initiative achieves",
  "goal": "Specific, measurable business goal — what success looks like",
  "epics": ["Epic 1 title", "Epic 2 title", "Epic 3 title"],
  "status": "planned",
  "priority": "high|medium|low"
}]

Product: ${fullProject.name}
Modules: ${modules.map((m: any) => typeof m === "string" ? m : m.name).join(", ")}
Features: ${specs.slice(0, 20).map((s: any) => s.title).join(", ")}
Phases: ${phases.map((p: any) => p.name).join(", ")}`

      const result = await generate({
        timeoutMs: 120_000,
        provider: "openai",
        model: MODELS.openai.chat,
        systemPrompt,
        userPrompt,
        maxTokens: 8000,
        temperature: 0.35,
        reasoningEffort: "low",
      })

      const parsed = await safeParseJSON<any>(result.content, "openai")
      let records = Array.isArray(parsed) ? parsed : (parsed.initiatives ?? parsed.records ?? [parsed])
      if (!Array.isArray(records) || records.length === 0) {
        throw new Error("AI generated no initiatives")
      }

      // Audit fix #6.2: atomic transaction ensures either all new records
      // are created or existing records remain intact.
      await db.$transaction([
        db.initiative.deleteMany({ where: { projectId: project.id } }),
        ...records.map((r: any, i: number) =>
          // Model output into text columns, coerced (lib/ai/coerce.ts): a
          // missing title or a list-shaped goal must not fail the stage.
          db.initiative.create({
            data: {
              projectId: project.id,
              title: asTextOr(r.title, `Initiative ${i + 1}`),
              description: asText(r.description),
              goal: asText(r.goal),
              epics: Array.isArray(r.epics) ? r.epics : [],
              status: asTextOr(r.status, "planned", 40),
              priority: asTextOr(r.priority, "medium", 40),
              order: i,
            },
          })
        ),
      ])
      initiativeCount = records.length

      await db.buildEvent.create({
        data: { projectId: project.id, type: "initiatives_generated", status: "success", meta: { count: initiativeCount } },
      })

      notifyInitiativesGenerated(userId, project.name, project.id)

      await chargeAndReturn({
        workspaceId: project.workspaceId,
        action: "initiatives",
        projectId: project.id,
        userId,
      })
      } catch (err: any) {
        console.error("[initiatives generate]", err)
        throw err
      }
      return { initiativeCount }
    },
  })
  return pipelineResponse(result)
}
