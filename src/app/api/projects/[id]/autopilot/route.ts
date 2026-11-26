/**
 * /api/projects/[id]/autopilot — "Generate All".
 * ─────────────────────────────────────────────────────────────────────────────
 * Runs every stage of the first-version plan in dependency order by calling
 * each stage's own studio endpoint (lib/nova/full-autopilot.ts), so each stage
 * gets the same generator, context loader, consistency gate, credits and Nova
 * quality stack as when the founder runs it by hand.
 *
 * The legacy in-route orchestrator (ProductDef → Architecture → Features, then
 * a parallel fan-out) was replaced by that on 2026-04-24 but stayed in this
 * file, uncalled, with its own copies of every generator call. Removed
 * 2026-10-02 — it was a third, divergent way to write the same artifacts.
 */
import { failureReason } from "@/lib/ai/coerce"
import { NextRequest, NextResponse } from "next/server"
import { runWithNovaPipeline } from "@/lib/nova/pipeline/run-with-nova"
import { db } from "@/lib/db"
import { verifyProjectOwnership, requireProjectCapability } from "@/lib/project-guard"
import { preflightOr402 } from "@/lib/credits/http"
import { runFullAutopilot } from "@/lib/nova/full-autopilot"
import {
  AUTOPILOT_FULL_ORDER,
  prettyLabel, type GenerationStage,
} from "@/lib/nova/dependencies"


export const maxDuration = 300


export const AUTOPILOT_STEPS = [
  { key: "product_definition",  label: "Product Definition",  desc: "Vision, modules & user roles" },
  { key: "architecture",        label: "Architecture",        desc: "System components & tech stack" },
  { key: "features",            label: "Feature Specs",       desc: "Developer-ready specifications" },
  { key: "phases",              label: "Phase Plan",          desc: "Development phases & milestones" },
  { key: "prompts",             label: "AI Prompt Pack",      desc: "Copy-paste coding prompts" },
  { key: "technical_design",    label: "Technical Design",    desc: "DB models, services & APIs" },
  { key: "frontend_blueprint",  label: "Frontend Blueprint",  desc: "Pages, components & design system" },
  { key: "documentation",       label: "Documentation",       desc: "Product requirements document" },
]

// ─── GET: poll progress ───────────────────────────────────────────────────────
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await verifyProjectOwnership(params)
  if (guard instanceof NextResponse) return guard
  const { project } = guard

  const since = req.nextUrl.searchParams.get("since")
  const events = await db.buildEvent.findMany({
    where: { projectId: project.id, ...(since ? { createdAt: { gt: new Date(since) } } : {}) },
    orderBy: { createdAt: "asc" },
  })
  return NextResponse.json(events)
}

// ─── POST: start autopilot ────────────────────────────────────────────────────
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await requireProjectCapability(params, "canRunAI")
  if (guard instanceof NextResponse) return guard
  const { project: guardProject, userId } = guard as any

  // Credit-gated bundled action — preflight before we kick off the long pipeline
  const block = await preflightOr402({ workspaceId: guardProject.workspaceId, action: "autopilot", projectId: guardProject.id })
  if (block) return block

  const project = await db.project.findUnique({
    where: { id: guardProject.id },
    include: { idea: true },
  })
  if (!project) return NextResponse.json({ error: "Project not found" }, { status: 404 })

  const projectId = project.id
  const idea = project.idea
  if (!idea) return NextResponse.json({ error: "Project idea required" }, { status: 400 })

  // Optional body — { skipExisting?: boolean, only?: GenerationStage[] }
  // Default skipExisting=true so re-runs don't blindly burn credits on
  // stages already complete.
  const body = await req.json().catch(() => ({}))
  const skipExisting = body?.skipExisting !== false
  const only: GenerationStage[] | undefined = Array.isArray(body?.only) ? body.only : undefined

  await db.buildEvent.create({ data: { projectId, type: "autopilot_started", status: "pending", meta: { skipExisting, only } } })

  // Build the cookie + base URL so the orchestrator can call our own
  // per-page endpoints HTTP-internally (each one is v3-wrapped, so each
  // stage gets its own Sentinel + Critic + recovery).
  const cookie  = req.headers.get("cookie") ?? ""
  // Self-fetch the per-studio routes over LOOPBACK, not the public origin.
  // On Coolify (app behind a reverse proxy / Cloudflare) the container calling
  // its OWN public URL fails with "fetch failed" — hairpin-NAT / internal DNS /
  // SSL. 127.0.0.1:PORT always reaches the app from inside the container.
  // `?? new URL(req.url).origin` keeps a public-origin fallback for any env
  // where PORT isn't set (dev already serves on localhost so this is a no-op).
  const baseUrl = `http://127.0.0.1:${process.env.PORT || 3000}`

  // Nova v3 pipeline wrap — outer NovaTask covers the whole orchestrator
  // run. Per-stage Sentinel/Critic fire INSIDE each individual stage's
  // endpoint (no double-cost), so we keep them off at the autopilot level.
  const result = await runWithNovaPipeline({
    stage:        "autopilot",
    ctx:          { userId, workspaceId: guardProject.workspaceId, projectId },
    inputSnapshot: { skipExisting, only: only ?? "all-stages" },
    generator: async (extras) => {
      void extras
      let run: Awaited<ReturnType<typeof runFullAutopilot>>
      try {
        run = await runFullAutopilot(projectId, { baseUrl, cookie, skipExisting, only, userId })
      } catch (err) {
        // The orchestrator writes autopilot_failed only when it reaches its
        // end. A throw before that (reading the stage snapshot, say) left the
        // client polling a run that would never report — "Running… 0%"
        // forever. Say it failed, and why.
        await db.buildEvent.create({
          data: {
            projectId,
            type:   "autopilot_failed",
            status: "error",
            meta:   { failedCount: 1, reason: failureReason(String((err as Error)?.message ?? err)) },
          },
        }).catch(() => {})
        throw err
      }
      const okCount      = run.ran.filter(r => r.status === "ok").length
      const skippedCount = run.ran.filter(r => r.status === "skipped").length
      const failedCount  = run.ran.filter(r => r.status === "failed").length
      // Blocked ≠ failed. A blocked stage never ran because something it
      // needed did not complete, so counting it as a failure turns one real
      // problem into a screenful of them and hides which stage actually broke.
      const blockedCount = run.ran.filter(r => r.status === "blocked").length
      return {
        ran:           run.ran,
        okCount,
        skippedCount,
        blockedCount,
        failedCount,
        totalMs:       run.totalMs,
        stagesPlanned: AUTOPILOT_FULL_ORDER.length,
      }
    },
    postChecks: { sentinel: false, critic: false },
  })
  if (result.status === "lock-conflict") {
    return NextResponse.json(
      { error: "Another autopilot is already running for this project.", existingTaskId: result.existingTaskId },
      { status: 409 },
    )
  }

  return NextResponse.json({
    status:  "started",
    taskId:  result.taskId,
    stages:  AUTOPILOT_FULL_ORDER.map(s => ({ key: s, label: prettyLabel(s) })),
    skipExisting,
  })
}
