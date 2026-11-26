/**
 * /api/projects/[id]/prompts
 *
 * v2 (audit fix #1.2): Rewired `runGeneration` to invoke the premium
 * lib generator at `src/lib/ai/tasks/generate-prompt-pack.ts`
 * (1519-line gold-standard prompt with 26-block template, 25+ banned
 * phrases enforced, per-block minimums) instead of the prior
 * 1-paragraph fallback + 10 inline template strings.
 *
 * Only the POST path's `runGeneration` is changed. GET and DELETE
 * handlers are untouched in this fix — DELETE has its own known
 * cross-tenant bug (Group 6 P0-6) which is audit fix #1.3, separate.
 */

import { NextRequest, NextResponse } from "next/server"
import { db } from "@/lib/db"
import { CURRENT } from "@/lib/blueprint/current"
import { verifyProjectOwnership, requireProjectCapability } from "@/lib/project-guard"
import { preflightOr402, chargeAndReturn } from "@/lib/credits/http"
import { notifyPromptsGenerated } from "@/lib/notifications/notify"
import { generatePromptPack } from "@/lib/ai/tasks/generate-prompt-pack"
import { getLatestExistingAppFacts } from "@/lib/upgrade-mode/existing-app-facts"
import type { ProductDefinitionOutput } from "@/lib/ai/tasks/generate-product-definition"
import type { ArchitectureOutput, ArchNode } from "@/lib/ai/tasks/generate-architecture"
import { runWithNovaPipeline, pipelineResponse } from "@/lib/nova/pipeline/run-with-nova"
import { enforceStageDeps } from "@/lib/nova/enforce-deps"

// This route runs the generation SYNCHRONOUSLY (see the note on `sync: true`
// below), so the whole reasoning pass plus any truncation retries happen
// inside the request the user is waiting on. At `reasoningEffort: "high"` a
// 26-block pack deliberates for a while, and the router may re-run it up to
// twice with a larger budget — 300s was not enough headroom for that.
// The generator itself is capped at 420s per call; this leaves room for one
// truncation expansion on top. The real ceiling is the reverse proxy, not this
// number — if generations start dying at a consistent wall-clock time well
// under this, that is the proxy and the fix is to move this generation back to
// a background job rather than to raise this again.
export const maxDuration = 900

// ─── GET: list all prompt packs with items ───────────────────────────────────
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await verifyProjectOwnership(params)
  if (guard instanceof NextResponse) return guard
  const { project } = guard
  const packs = await db.promptPack.findMany({
    where: { projectId: project.id },
    orderBy: { createdAt: "desc" },
    include: { items: { orderBy: { order: "asc" } } }
  })
  return NextResponse.json(packs)
}

// ─── DELETE: delete a specific prompt pack ───────────────────────────────────
// Audit fix #1.3: previously wiped all `promptPackItem` rows via deleteMany
// BEFORE verifying the pack belonged to the caller's project. An attacker
// could pass ANOTHER project's packId and empty that pack's items — the
// project-scope check only guarded the subsequent `promptPack.delete()`.
// Now wrapped in a transaction: scope-check first, then wipe-then-delete
// within the same atomic unit. Project-not-found returns 404 cleanly.
export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await requireProjectCapability(params, "canWrite")
  if (guard instanceof NextResponse) return guard
  const { project } = guard
  const body = await _req.json().catch(() => ({}))
  const { packId } = body
  if (!packId) return NextResponse.json({ error: "packId required" }, { status: 400 })

  try {
    await db.$transaction(async (tx) => {
      const pack = await tx.promptPack.findFirst({
        where:  { id: packId, projectId: project.id },
        select: { id: true },
      })
      if (!pack) throw new Error("NOT_FOUND")
      await tx.promptPackItem.deleteMany({ where: { promptPackId: pack.id } })
      await tx.promptPack.delete({ where: { id: pack.id } })
    })
  } catch (err: any) {
    if (err?.message === "NOT_FOUND") {
      return NextResponse.json({ error: "Pack not found" }, { status: 404 })
    }
    console.error("[prompts DELETE]", err)
    return NextResponse.json({ error: "Delete failed" }, { status: 500 })
  }
  return NextResponse.json({ deleted: true })
}

// ─── POST: generate a fresh prompt pack ──────────────────────────────────────
export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await requireProjectCapability(params, "canRunAI")
  if (guard instanceof NextResponse) return guard
  const { project, userId } = guard as any

  const dep = await enforceStageDeps(project.id, "prompts")
  if (dep) return dep

  const block = await preflightOr402({ workspaceId: project.workspaceId, action: "prompts", projectId: project.id })
  if (block) return block

  const fullProject = await db.project.findUnique({
    where: { id: project.id },
    include: {
      idea: true,
      productDefinition: true,
      researchRuns: { where: { status: { in: ["complete", "completed"] } }, orderBy: { createdAt: "desc" }, take: 1, include: { competitors: true, gaps: true, insights: true, clusters: true } },
      architectureVersions: { ...CURRENT.architecture, include: { nodes: true } },
      featureSpecVersions: { ...CURRENT.features, include: { specs: { orderBy: { order: "asc" } } } },
      technicalDesignVersions: { ...CURRENT.techDesign, include: { dataModels: true, services: true, apiGroups: { include: { endpoints: true } } } },
      phasePlanVersions: { ...CURRENT.phases, include: { phases: true } },
    },
  })
  if (!fullProject) return NextResponse.json({ error: "Not found" }, { status: 404 })
  if (!fullProject.productDefinition) return NextResponse.json({ error: "Generate product definition first." }, { status: 400 })

  const packCount = await db.promptPack.count({ where: { projectId: project.id } })
  const versionTag = `v${packCount + 1}`
  const now = new Date()
  const label = `${versionTag} — ${now.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" })} ${now.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}`

  const pack = await db.promptPack.create({
    data: { projectId: project.id, versionTag, label, status: "draft" },
  })

  const result = await runWithNovaPipeline({
    stage:        "prompts",
    ctx:          { userId, workspaceId: project.workspaceId, projectId: project.id },
    inputSnapshot: { promptPackId: pack.id, versionTag },
    // SYNC: run the big prompt-pack generation INSIDE the request the user is
    // waiting on (spinner shows real progress), not via after(). On Coolify the
    // background after() worker wasn't completing this long generation — packs
    // stayed stuck at "draft" with 0 items. Inline it completes to active/error.
    sync:         true,
    generator: async (extras) => {
      const grounding = {
        memoryBlock: extras.memoryBlock,
        lessonBlock: extras.lessonBlock,
      }
      try {
        const itemCount = await runGeneration(pack.id, fullProject, grounding)
        await chargeAndReturn({
          workspaceId: project.workspaceId,
          action:      "prompts",
          projectId:   project.id,
          userId,
        })
        notifyPromptsGenerated(userId, project.name, project.id, itemCount)
        return { promptPackId: pack.id, itemCount, summary: `Generated ${itemCount} prompts` }
      } catch (err) {
        // Record WHY, not just that. A pack marked "error" with no reason is
        // indistinguishable from one still generating once the request is
        // gone — which is how a project accumulated seven dead versions with
        // nobody able to see that six had failed.
        const reason = err instanceof Error ? err.message : String(err)
        await db.promptPack.update({
          where: { id: pack.id },
          data:  { status: "error", errorMessage: reason.slice(0, 2000) },
        }).catch(() => {})
        throw err
      }
    },
  })
  return pipelineResponse(result)
}

// ─── Premium lib-driven generation ───────────────────────────────────────────
// Delegates all 26-block prompt crafting to generate-prompt-pack.ts which
// has the gold-standard system prompt + banned phrases enforcement + pipeline
// context. Returns the count of items inserted.
async function runGeneration(
  packId: string,
  project: any,
  /** Optional retrieval grounding from the Nova v3 pipeline. */
  grounding?: { memoryBlock?: string; lessonBlock?: string },
): Promise<number> {
  const pd: ProductDefinitionOutput = project.productDefinition
  const arch    = project.architectureVersions?.[0]
  const feat    = project.featureSpecVersions?.[0]
  const tech    = project.technicalDesignVersions?.[0]
  const phases  = project.phasePlanVersions?.[0]
  const research = project.researchRuns?.[0]

  // ── Reconstruct ArchitectureOutput shape from DB rows ──────────────────
  // The lib generator uses `arch` for node labels + technical grounding.
  // We read the rich extras from ArchitectureNode.meta (populated by audit
  // fix #1.1). Older nodes without meta fall back to sane defaults.
  const archNodes: ArchNode[] = Array.isArray(arch?.nodes) ? (arch.nodes as any[]).map((n: any) => ({
    label:            n.label,
    type:             n.type as ArchNode["type"],
    description:      n.description ?? "",
    tech:             n.meta?.tech ?? undefined,
    layer:            (n.meta?.layer as ArchNode["layer"]) ?? "application",
    responsibilities: Array.isArray(n.meta?.responsibilities) ? n.meta.responsibilities : [],
    scalingStrategy:  n.meta?.scalingStrategy ?? undefined,
  })) : []

  const archInput: ArchitectureOutput | undefined = arch ? {
    nodes:              archNodes,
    edges:              [],
    summary:            "",
    techStack:          [],
    securityBoundaries: [],
    workerTopology:     { workers: [], queueSystem: "" },
    cacheStrategy:      { layers: [] },
    infraStack:         [],
    scalabilityNotes:   [],
    integrationMap:     [],
  } : undefined

  // ── Build techStack array ───────────────────────────────────────────────
  const ideaTechPrefs = project.idea?.techPrefs
  const techStackFromArch = archNodes
    .filter((n) => n.type === "external" || n.tech)
    .map((n) => n.tech ?? n.label)
    .filter(Boolean) as string[]

  // The architecture's decided stack first (it already weighed the founder's
  // preference) — it used to be generated and discarded, so this re-derived it.
  const decidedStack: string[] = Array.isArray(arch?.meta?.techStack)
    ? (arch.meta.techStack as unknown[]).filter((x): x is string => typeof x === "string")
    : []
  const techStack: string[] = decidedStack.length > 0
    ? decidedStack
    : ideaTechPrefs
    ? String(ideaTechPrefs).split(/[,\n]+/).map(s => s.trim()).filter(Boolean)
    : techStackFromArch.length > 0
    ? techStackFromArch
    : ["Next.js 15 App Router", "TypeScript", "PostgreSQL", "Prisma", "Tailwind CSS"]

  // ── Build pipelineContext — the FULL generated blueprint, not just names.
  // The prompt-pack must build the EXACT designed product (premium, not a
  // basic re-derivation), so we feed the real feature workflows/rules, the
  // real data-model fields, the real API endpoints + services, and the phase
  // plan — everything the upstream studios already produced. (Bounded so the
  // input stays sane; gpt-5.4 handles large context.)
  const arr = (v: unknown): string[] => Array.isArray(v) ? v.map((x) => typeof x === "string" ? x : JSON.stringify(x)) : []
  const clip = (s: string, n: number) => s.length > n ? s.slice(0, n).trim() + "…" : s

  // The spine first: decided scope, roles, plans, components and feature
  // titles. The pack builds exactly that — nothing deferred, no invented roles.
  const { loadBlueprintContext } = await import("@/lib/blueprint/context")
  const { renderSpine } = await import("@/lib/blueprint/spine")
  const bp = await loadBlueprintContext(project.id)
  const contextLines: string[] = [renderSpine(bp.spine, "downstream")]
  // Apple builds follow Apple's own build guide, read from developer.apple.com.
  if (bp.spine.applePlatforms.length) {
    const { loadAppleGuide, renderAppleGuide } = await import("@/lib/platforms/apple-guide")
    const guide = renderAppleGuide(await loadAppleGuide().catch(() => []), "build")
    if (guide) contextLines.push(guide)
  }
  if (research) {
    const compNames = (research.competitors ?? []).slice(0, 6).map((c: any) => c.name).join(", ")
    // FeatureGap rows carry `feature` / `opportunity`; `gap` never existed.
    const gapList   = (research.gaps ?? []).slice(0, 5).map((g: any) => [g.feature, g.opportunity].filter(Boolean).join(" — ")).filter(Boolean).join("; ")
    if (compNames) contextLines.push(`Competitors: ${compNames}`)
    if (gapList)   contextLines.push(`Validated market gaps to win on: ${gapList}`)
  }

  if (feat?.specs?.length) {
    // The complete product, MVP first, then later releases — the prompts build
    // the whole app in release order.
    const isLater = (s: any) => s.scope === "later" || s.scope === "deferred"
    const mvpSpecs = [...(feat.specs as any[])].sort((a: any, b: any) => Number(isLater(a)) - Number(isLater(b)))
    contextLines.push(`\n── FEATURE SPECS (${mvpSpecs.length}: MVP first, then later releases) — build EXACTLY these, in this order, with their real workflows/rules ──`)
    for (const s of mvpSpecs.slice(0, 60)) {
      const wf = typeof s.workflow === "string" ? s.workflow : arr(s.workflow).join(" → ")
      const rules = arr(s.rules).slice(0, 5)
      const edges = arr(s.edgeCases).slice(0, 4)
      contextLines.push(
        `• ${s.title} [${isLater(s) ? "later release" : "MVP"} · ${s.module ?? "core"}${s.actor ? ` · actor: ${s.actor}` : ""}]` +
        (s.purpose ? `\n   Purpose: ${clip(String(s.purpose), 220)}` : "") +
        (wf ? `\n   Workflow: ${clip(wf, 400)}` : "") +
        (arr(s.inputs).length ? `\n   Inputs: ${arr(s.inputs).slice(0, 8).join(", ")}` : "") +
        (arr(s.outputs).length ? `\n   Outputs: ${arr(s.outputs).slice(0, 6).join(", ")}` : "") +
        (rules.length ? `\n   Rules: ${rules.join("; ")}` : "") +
        (edges.length ? `\n   Edge cases: ${edges.join("; ")}` : ""),
      )
    }
  }

  if (tech?.dataModels?.length) {
    contextLines.push(`\n── DATA MODELS (${tech.dataModels.length}) — use these EXACT models + fields ──`)
    for (const m of (tech.dataModels as any[])) {
      contextLines.push(
        `• ${m.name}` +
        (arr(m.fields).length ? `\n   Fields: ${arr(m.fields).slice(0, 20).join(", ")}` : "") +
        (arr(m.relations).length ? `\n   Relations: ${arr(m.relations).slice(0, 10).join(", ")}` : "") +
        (m.notes ? `\n   Notes: ${clip(String(m.notes), 160)}` : ""),
      )
    }
  }

  if (tech?.services?.length) {
    contextLines.push(`\n── SERVICES ──\n${(tech.services as any[]).map((s: any) => `• ${s.name}: ${clip(String(s.responsibility ?? ""), 160)}`).join("\n")}`)
  }

  const apiGroups = (tech as any)?.apiGroups as any[] | undefined
  if (apiGroups?.length) {
    const eps: string[] = []
    for (const g of apiGroups) for (const e of (g.endpoints ?? [])) eps.push(`${e.method} ${e.path}${e.description ? ` — ${clip(String(e.description), 80)}` : ""}`)
    if (eps.length) contextLines.push(`\n── API ENDPOINTS (${eps.length}) — implement these ──\n${eps.slice(0, 40).map((e) => `• ${e}`).join("\n")}`)
  }

  if (phases?.phases?.length) {
    contextLines.push(`\n── PHASE PLAN ──\n${(phases.phases as any[]).map((p: any) => `• P${p.phaseNumber} ${p.name}${p.estimatedWeeks ? ` (~${p.estimatedWeeks}w)` : ""}: ${clip(String(p.description ?? ""), 160)}`).join("\n")}`)
  }

  const pipelineContext = contextLines.length > 0 ? contextLines.join("\n") : undefined

  // ── Invoke premium lib generator ────────────────────────────────────────
  // Pass Upgrade-Mode existing-app facts + informal-sources when present —
  // generator emits prompts that reference real folder paths + Prisma
  // models from the scan, MODIFY/ADD/DEPRECATE tags, AND respects pasted
  // Figma/Notion/Sheets/n8n/interview context.
  const existingApp     = await getLatestExistingAppFacts(project.id)
  const informalSources = (project.informalSources as any[] | null) ?? null

  // Phase 2 (2026-05-30): deep validation briefing for the prompt-pack.
  // Same fallback pattern as other generators — live Idea.sections via
  // the project-validation accessor preferred, snapshot for grandfathered.
  const { readValidationContext, formatValidationContextForPrompt } =
    await import("@/lib/idea-validation/promotion-context")
  const { getProjectValidationContext } = await import("@/lib/project-validation/get-validation-context")
  const { formatProjectValidationForPrompt } = await import("@/lib/project-validation/format-for-prompt")
  const projectValidationCtx = await getProjectValidationContext(project.id)
  const deepBlock            = formatProjectValidationForPrompt(projectValidationCtx)
  const snapshotCtx          = readValidationContext((project as any).validationContextJson)
  const validationContextPromptBlock = deepBlock
    || (snapshotCtx ? formatValidationContextForPrompt(snapshotCtx) : null)

  const items = await generatePromptPack(project.name, pd, techStack, archInput, pipelineContext, existingApp, informalSources, grounding, validationContextPromptBlock)

  // ── Persist returned items ──────────────────────────────────────────────
  // Schema only persists category/label/content/order. Lib extras
  // (scopeGuard, targetFile, models, estimatedOutput) are dropped here —
  // a schema addition to surface them is a future fix.
  //
  // The rows are re-checked here even though generatePromptPack already
  // normalises them. Mapping straight into createMany used to mean a
  // wrongly-shaped response surfaced as
  // "Invalid promptPackItem.createMany() invocation … category: undefined",
  // which reads as a database fault and tells nobody what actually happened.
  // A generation problem should be reported as a generation problem.
  const rows = items
    .map((item, i) => ({
      promptPackId: packId,
      category:     typeof item.category === "string" && item.category.trim() ? item.category.trim() : "General",
      label:        typeof item.label === "string" && item.label.trim() ? item.label.trim() : `Prompt ${i + 1}`,
      content:      typeof item.content === "string" ? item.content : "",
      order:        typeof item.order === "number" ? item.order : i,
    }))
    .filter(r => r.content.trim().length > 0)

  if (rows.length === 0) {
    throw new Error(
      `Prompt-pack generation produced ${items.length} item(s) but none had usable content — ` +
      `the model returned an unexpected shape. Nothing was saved.`,
    )
  }

  await db.promptPackItem.createMany({ data: rows })

  await db.promptPack.update({ where: { id: packId }, data: { status: "active" } })
  await db.buildEvent.create({
    data: {
      projectId: project.id,
      type: "prompts_generated",
      status: "success",
      meta: { packId, promptCount: rows.length, generatorVersion: "lib-v1" },
    },
  })
  return rows.length
}
