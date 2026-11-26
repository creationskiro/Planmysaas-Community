import { NextRequest, NextResponse } from "next/server"
import { asText, asTextOr } from "@/lib/ai/coerce"
import { MODELS } from "@/lib/ai/models"
import { db } from "@/lib/db"
import { CURRENT } from "@/lib/blueprint/current"
import { generate, safeParseJSON } from "@/lib/ai/router"
import { verifyProjectOwnership, requireProjectCapability } from "@/lib/project-guard"
import { preflightOr402, chargeAndReturn } from "@/lib/credits/http"
import { notifyEventFlowsGenerated } from "@/lib/notifications/notify"
import { runWithNovaPipeline, pipelineResponse } from "@/lib/nova/pipeline/run-with-nova"
import { enforceStageDeps } from "@/lib/nova/enforce-deps"

export const maxDuration = 300

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const guard = await verifyProjectOwnership(params)
  if (guard instanceof NextResponse) return guard
  const { project } = guard

  const flows = await db.eventFlowDefinition.findMany({
    where: { projectId: project.id },
    orderBy: { order: "asc" },
  })
  return NextResponse.json(flows)
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const guard = await verifyProjectOwnership(params)
  if (guard instanceof NextResponse) return guard
  const { project, userId } = guard as any

  const body = await req.json().catch(() => ({}))

  if (body.generate && !guard.canRunAI) {
    return NextResponse.json({ error: "Your role does not permit AI generation." }, { status: 403 })
  }
  if (!body.generate && !guard.canWrite) {
    return NextResponse.json({ error: "Your role does not permit creating event flows." }, { status: 403 })
  }

  // Manual creation
  if (!body.generate) {
    const count = await db.eventFlowDefinition.count({ where: { projectId: project.id } })
    const flow = await db.eventFlowDefinition.create({
      data: {
        projectId: project.id,
        name: body.name ?? "Untitled Flow",
        domain: body.domain,
        trigger: body.trigger,
        actions: body.actions ?? [],
        states: body.states ?? [],
        automations: body.automations ?? [],
        notes: body.notes,
        order: count,
      },
    })
    return NextResponse.json(flow, { status: 201 })
  }

  // AI Generation — dep + credit gated, run in background.
  const dep = await enforceStageDeps(project.id, "event_flows")
  if (dep) return dep

  const block = await preflightOr402({ workspaceId: project.workspaceId, action: "event-flows", projectId: project.id })
  if (block) return block

  const result = await runWithNovaPipeline({
    stage:        "event_flows",
    ctx:          { userId, workspaceId: project.workspaceId, projectId: project.id },
    inputSnapshot: { projectId: project.id },
    generator: async (extras) => {
      void extras
      let flowCount = 0
      try {
      const fullProject = await db.project.findUnique({
        where: { id: project.id },
        include: {
          idea: true,
          productDefinition: true,
          featureSpecVersions: { ...CURRENT.features, include: { specs: true } },
          architectureVersions: { ...CURRENT.architecture, include: { nodes: true } },
        },
      })
      if (!fullProject) return { flowCount: 0, skipped: "project not found" }

      const specs = fullProject.featureSpecVersions[0]?.specs ?? []
      const modules = fullProject.architectureVersions[0]?.nodes?.filter((n: any) => !n.parentId) ?? []
      const productDef = fullProject.productDefinition
      // Spine (decided scope, roles, plans, components, feature titles) + founder
      // notes + validation — so this stage cannot re-decide what earlier stages decided.
      const { blueprintGroundingBlock } = await import("@/lib/blueprint/context")
      const validationBlock = await blueprintGroundingBlock(fullProject.id)

      const result = await generate({
      // Sized to this route's own maxDuration. Without it the provider call
      // inherits a 300s default, which outlives the request on every route
      // allowed less than that: the request is killed mid-generation and the
      // failure surfaces as a stuck run rather than a timeout anyone can act on.
      timeoutMs: 290000,
        provider: "openai", model: MODELS.openai.chat,
        // "low", like decisions and initiatives. On "medium" the model spent
        // the 16k completion budget reasoning before it wrote 8-12 detailed
        // flows, so output came back cut off; the router's expand-and-retry
        // then ran into the 290s budget. Mapping flows is expansion work, the
        // case the router's reasoningEffort note names for minimal/low.
        maxTokens: 16000, temperature: 0.35, jsonMode: true, reasoningEffort: "low",
        purpose: "event-flows",
        systemPrompt: `You are a domain modeling expert specializing in Event Storming. Map business workflows as trigger → action → state sequences. Return valid JSON only.`,
        userPrompt: `${validationBlock ? validationBlock + "\n\n" : ""}Event Storm for ${fullProject.name}. Generate 8-12 workflow maps.

Return JSON: {"flows":[{"name":"Workflow name","domain":"module","trigger":"what starts it","actions":[{"step":1,"actor":"User|System|Admin|External","action":"what they do","systemResponse":"what system does"}],"states":[{"state":"name","description":"meaning","transitions":["next1","next2"]}],"automations":["candidate1","candidate2"]}]}

Product: ${fullProject.name}
Category: ${fullProject.category ?? "SaaS"}
Problem: ${fullProject.idea?.problemStatement ?? "N/A"}
Audience: ${fullProject.idea?.targetAudience ?? "N/A"}
Modules: ${modules.map((n: any) => n.label).join(", ") || "N/A"}
User Roles: ${(productDef?.userRoles as any[])?.map((r: any) => r.name ?? r).join(", ") ?? "user, admin"}
Features: ${specs.slice(0, 12).map((s: any) => s.title).join(", ") || "N/A"}

RULES:
- Cover ALL major business flows: user registration, core product flows, payment, admin operations
- Each flow must have 4-8 action steps with realistic actor assignments
- Each flow must have 3-5 states with clear transitions
- Include 1-3 automation candidates per flow
- Be specific to ${fullProject.name} — no generic flows`,
      })

      const parsed = await safeParseJSON<any>(result.content, "openai")
      // Only an array of flows counts. The old fallback, `parsed.flows ??
      // [parsed]`, saved any other object as one "Flow 1" with no steps — or
      // threw a TypeError on null — instead of saying the answer was unusable.
      const candidates: unknown[] = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.flows) ? parsed.flows : []
      const records = candidates.filter((r): r is { name: string; actions: unknown[] } => {
        const f = r as { name?: unknown; actions?: unknown } | null
        return !!f && typeof f.name === "string" && Array.isArray(f.actions) && f.actions.length > 0
      })

      if (records.length === 0) {
        console.error(`[event-flows] no usable flows (candidates=${candidates.length}, truncated=${!!result.truncated})`)
        throw new Error(result.truncated
          ? "AI output was truncated before any complete event flow"
          : "AI returned no usable event flows")
      }

      // Audit fix #6.3: same hard-delete-then-create pattern as
      // decisions (#6.1) and initiatives (#6.2). Move deleteMany INTO
      // the $transaction so a mid-flight create failure doesn't leave
      // the user with zero event flows + a credit charge.
      await db.$transaction([
        db.eventFlowDefinition.deleteMany({ where: { projectId: project.id } }),
        ...records.map((r: any, i: number) =>
          // Text columns coerced (lib/ai/coerce.ts); the Json columns take
          // whatever shape the model returned.
          db.eventFlowDefinition.create({
            data: {
              projectId: project.id,
              name: asTextOr(r.name, `Flow ${i + 1}`),
              domain: asText(r.domain, 500),
              trigger: asText(r.trigger, 2000),
              actions: r.actions ?? [],
              states: r.states ?? [],
              automations: r.automations ?? [],
              notes: asText(r.notes),
              order: i,
            },
          })
        ),
      ])
      flowCount = records.length

      await db.buildEvent.create({
        data: { projectId: project.id, type: "event_flows_generated", status: "success", meta: { flowCount: records.length } },
      })

      notifyEventFlowsGenerated(userId, project.name, project.id)

      await chargeAndReturn({
        workspaceId: project.workspaceId,
        action: "event-flows",
        projectId: project.id,
        userId,
      })

      console.log(`[event-flows] generated ${records.length} flows for ${fullProject.name}`)
      } catch (err: any) {
        console.error("[event-flows] generation error:", err)
        await db.buildEvent.create({
          data: { projectId: project.id, type: "event_flows_generated", status: "error", meta: { error: err.message } },
        }).catch(() => {})
        throw err
      }
      return { flowCount }
    },
  })
  return pipelineResponse(result)
}
