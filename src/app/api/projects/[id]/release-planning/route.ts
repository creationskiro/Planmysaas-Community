import { NextRequest, NextResponse } from "next/server"
import { MODELS } from "@/lib/ai/models"
import { recordOpenAIResponse } from "@/lib/ai/usage"
import { db } from "@/lib/db"
import { CURRENT } from "@/lib/blueprint/current"
import { verifyProjectOwnership, requireProjectCapability } from "@/lib/project-guard"
import { preflightOr402, chargeAndReturn } from "@/lib/credits/http"
import { notifyReleasePlanGenerated } from "@/lib/notifications/notify"
import OpenAI from "openai"
import { runWithNovaPipeline, pipelineResponse } from "@/lib/nova/pipeline/run-with-nova"
import { enforceStageDeps } from "@/lib/nova/enforce-deps"

export const maxDuration = 60

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const guard = await verifyProjectOwnership(params)
  if (guard instanceof NextResponse) return guard
  const { project } = guard

  // Auto-fix stuck plans
  const fiveMinAgo = new Date(Date.now() - 5 * 60 * 1000)
  await db.releasePlan.updateMany({
    where: { projectId: project.id, status: "generating", createdAt: { lt: fiveMinAgo } },
    data: { status: "failed" },
  }).catch(() => {})

  const plans = await db.releasePlan.findMany({
    where: { projectId: project.id },
    orderBy: { createdAt: "desc" },
  })
  return NextResponse.json(plans)
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const guard = await requireProjectCapability(params, "canRunAI")
  if (guard instanceof NextResponse) return guard
  const { project, userId } = guard as any

  const dep = await enforceStageDeps(project.id, "release_planning")
  if (dep) return dep

  const block = await preflightOr402({ workspaceId: project.workspaceId, action: "release-planning", projectId: project.id })
  if (block) return block

  try {
    const fullProject = await db.project.findUnique({
      where: { id: project.id },
      include: {
        idea: true,
        productDefinition: true,
        featureSpecVersions: { ...CURRENT.features, include: { specs: true } },
        phasePlanVersions: { ...CURRENT.phases, include: { phases: true } },
        technicalDesignVersions: { ...CURRENT.techDesign, include: { services: true, dataModels: true } },
        changeRequests: { where: { status: { in: ["proposed", "accepted", "in_progress"] } }, orderBy: { createdAt: "desc" } },
        analysisRuns: { where: { status: "complete" }, orderBy: { createdAt: "desc" }, take: 1 },
      },
    })
    if (!fullProject) return NextResponse.json({ error: "Not found" }, { status: 404 })

    // Get or create product version
    let productVersion = await db.productVersion.findFirst({
      where: { projectId: project.id, status: "draft" }, orderBy: { createdAt: "desc" },
    })
    if (!productVersion) {
      const count = await db.productVersion.count({ where: { projectId: project.id } })
      productVersion = await db.productVersion.create({
        data: { projectId: project.id, tag: `v${count + 1}.0`, type: "major", status: "draft" },
      })
    }

    // Audit fix #10.1: previously did delete-then-create which destroyed
    // the existing plan BEFORE the AI generation could succeed. AI failure
    // (model timeout, parse error) left the user with NOTHING. Now use
    // upsert via the productVersionId unique key — the existing row is
    // updated in place to "generating", AI writes its content, and on
    // failure the row content from the prior successful run is preserved
    // (only status flips to "failed"). productVersionId is @unique so the
    // upsert is safe.
    const plan = await db.releasePlan.upsert({
      where:  { productVersionId: productVersion.id },
      create: {
        projectId: project.id,
        productVersionId: productVersion.id,
        title: `Release Plan — ${productVersion.tag}`,
        status: "generating",
      } as any,
      update: {
        status: "generating",
        // Title only changes if version tag changed
        title: `Release Plan — ${productVersion.tag}`,
      },
    })

    const result = await runWithNovaPipeline({
      stage:        "release_planning",
      ctx:          { userId, workspaceId: project.workspaceId, projectId: project.id },
      inputSnapshot: { releasePlanId: plan.id, productVersionTag: productVersion.tag },
      generator: async (extras) => {
        void extras
        await generateReleasePlan(plan.id, fullProject, productVersion.tag, userId)
        const fresh = await db.releasePlan.findUnique({
          where: { id: plan.id },
          select: { status: true },
        })
        if (fresh?.status !== "complete") {
          throw new Error(`Release plan generation failed (status: ${fresh?.status ?? "unknown"})`)
        }
        return { releasePlanId: plan.id, status: fresh?.status ?? "unknown", versionTag: productVersion.tag }
      },
    })
    return pipelineResponse(result)
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 })
  }
}

async function generateReleasePlan(planId: string, project: any, versionTag: string, userId: string) {
  try {
    const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY! })

    const features = project.featureSpecVersions?.[0]?.specs
      ?.map((s: any) => `${s.title} [${s.module}${s.scope === "later" || s.scope === "deferred" ? " · later release" : " · MVP"}${s.priority ? ` · ${s.priority}` : ""}]`).join(", ") ?? ""
    // Spine (decided scope, roles, plans, components, feature titles) + founder
    // notes + validation: the release ships the decided MVP, nothing deferred.
    const { blueprintGroundingBlock } = await import("@/lib/blueprint/context")
    const grounding = await blueprintGroundingBlock(project.id)
    const phases = project.phasePlanVersions?.[0]?.phases?.map((p: any) => `Phase ${p.phaseNumber}: ${p.name} (${p.estimatedWeeks ?? "?"}w) — milestones: ${(p.milestones ?? []).join(", ")}`).join("\n") ?? ""
    const services = project.technicalDesignVersions?.[0]?.services?.map((s: any) => s.name).join(", ") ?? ""
    const changeRequests = project.changeRequests?.map((cr: any) => `[${cr.type}/${cr.priority}] ${cr.title}`).join(", ") ?? ""

    // Parse analysis data
    let analysis: any = null
    try {
      const analysisRun = project.analysisRuns?.[0]
      if (analysisRun?.providerId) analysis = JSON.parse(analysisRun.providerId)
    } catch {}

    const res = await openai.chat.completions.create({
      model: MODELS.openai.chat,
      messages: [
        { role: "system", content: "You are a senior product manager and release engineer. Return only valid JSON matching the schema exactly. Easy professional English." },
        {
          role: "user",
          content: `${grounding ? grounding + "\n\n" : ""}Generate a detailed, actionable release plan for this product. It covers the COMPLETE product in order: the MVP release first, then each later release (release 2, release 3, …) with the modules and features the spine assigns to it.

PROJECT: ${project.name}
VERSION: ${versionTag}
PROBLEM: ${project.idea?.problemStatement ?? ""}
TARGET AUDIENCE: ${project.idea?.targetAudience ?? ""}
BUSINESS MODEL: ${project.idea?.businessModel ?? ""}
VISION: ${project.productDefinition?.vision ?? ""}
FEATURES: ${features}
PHASES: ${phases}
SERVICES: ${services}
CHANGE REQUESTS: ${changeRequests || "None pending"}
RISKS FROM ANALYSIS: ${analysis?.riskMatrix?.slice(0, 5).map((r: any) => r.risk).join("; ") ?? "Not analyzed"}
GTM APPROACH: ${analysis?.goToMarketStrategy?.launchApproach ?? "Not planned"}

Return JSON:
{
  "title": "Release ${versionTag} — [short subtitle]",
  "objective": "3-4 sentences: what this release achieves, why it matters, what user value it delivers",
  "releaseWindow": "e.g. Q2 2026 · 8 weeks",
  "includedChanges": [
    { "title": "Feature or change name", "description": "What specifically ships and why", "priority": "must-have|should-have|nice-to-have" }
  ],
  "excludedChanges": [
    { "title": "What is deferred", "reason": "Why it's deferred to next release" }
  ],
  "riskAreas": [
    { "area": "Risk name", "severity": "high|medium|low", "mitigation": "Specific mitigation plan", "owner": "Team or role responsible" }
  ],
  "implementationNotes": "Detailed technical notes: deployment strategy, database migrations needed, feature flags, rollback plan, monitoring setup...",
  "goLiveChecklist": [
    "Specific go-live task with owner and timeline",
    "Another pre-launch task"
  ],
  "postLaunchChecklist": [
    "Monitor X metric for 24h",
    "Announce to users via Y channel"
  ]
}

Include 8-12 items in includedChanges, 3-5 in excludedChanges, 4-6 risks, 8-10 go-live tasks, 5-8 post-launch tasks.`,
        },
      ],
      response_format: { type: "json_object" },
      temperature: 0.3,
      max_completion_tokens: 4000,
    })

    recordOpenAIResponse(res, { model: MODELS.openai.chat, purpose: "release-planning" })
    const raw = JSON.parse(res.choices[0].message.content ?? "{}")

    await db.releasePlan.update({
      where: { id: planId },
      data: {
        title: raw.title ?? `Release Plan — ${versionTag}`,
        goal: raw.objective ?? "",
        objective: raw.objective ?? "",
        releaseWindow: raw.releaseWindow ?? "",
        includedChanges: raw.includedChanges ?? [],
        excludedChanges: raw.excludedChanges ?? [],
        riskAreas: raw.riskAreas ?? [],
        implementationNotes: raw.implementationNotes ?? "",
        goLiveChecklist: raw.goLiveChecklist ?? [],
        status: "complete",
      } as any,
    })

    notifyReleasePlanGenerated(userId, project.name, project.id)

    await chargeAndReturn({
      workspaceId: project.workspaceId,
      action: "release-planning",
      projectId: project.id,
      userId,
    })
  } catch (err) {
    await db.releasePlan.update({
      where: { id: planId },
      data: { status: "failed" } as any,
    }).catch(() => {})
    console.error("[release-planning]", err)
    throw err
  }
}
