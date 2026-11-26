/**
 * POST /api/projects/[id]/generate — one-shot "build the core plan".
 *
 * Kept for compatibility (the chat project-creation flow's GenerationLoader
 * posts here). It used to be its own generation chain: product definition →
 * architecture → feature specs → phase plan → prompt pack, with its own
 * prompts, its own field mappings, versions saved as "complete" while the
 * studios saved "active", and one 150-credit "autopilot" charge. "Generate All"
 * reached it as its product-definition stage and then regenerated four of
 * those five artifacts through the studios — two competing versions of each,
 * and the founder charged for both. Research never reached it at all: it
 * looked for runs with status "complete" while research writes "completed".
 *
 * It now runs the same stage pipeline as Generate All, limited to the core
 * stages: each stage through its own studio endpoint, with the shared
 * generators, the context loader, the consistency gate and per-stage credits.
 */

import { NextRequest, NextResponse } from "next/server"
import { db } from "@/lib/db"
import { requireProjectCapability } from "@/lib/project-guard"
import { runFullAutopilot } from "@/lib/nova/full-autopilot"
import { notifyGenerationComplete } from "@/lib/notifications/notify"
import type { GenerationStage } from "@/lib/nova/dependencies"

// Five stages inline, each with its own deliberation pass.
export const maxDuration = 900

const CORE_STAGES: GenerationStage[] = ["product_definition", "architecture", "features", "tech_design", "phases", "prompts"]

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await requireProjectCapability(params, "canRunAI")
  if (guard instanceof NextResponse) return guard
  const { project, userId } = guard
  const projectId = project.id

  try {
    const idea = await db.projectIdea.findUnique({ where: { projectId }, select: { id: true } })
    if (!idea) return NextResponse.json({ error: "Project idea not found" }, { status: 404 })

    await db.buildEvent.create({ data: { projectId, type: "generation_started", status: "pending" } })

    const run = await runFullAutopilot(projectId, {
      // Loopback, as Generate All does — the container calling its own public
      // URL fails behind the reverse proxy.
      baseUrl:      `http://127.0.0.1:${process.env.PORT || 3000}`,
      cookie:       req.headers.get("cookie") ?? "",
      skipExisting: false,
      only:         CORE_STAGES,
      userId,
    })

    const failed = run.ran.filter(r => r.status === "failed" || r.status === "blocked")
    await db.buildEvent.create({
      data: {
        projectId,
        type:   failed.length ? "generation_failed" : "generation_complete",
        status: failed.length ? "error" : "success",
        meta:   { ran: run.ran.map(r => ({ stage: r.stage, status: r.status })), totalMs: run.totalMs },
      },
    })
    if (failed.length) {
      return NextResponse.json(
        { error: `Generation stopped at ${failed[0].stage.replace(/_/g, " ")}.`, ran: run.ran },
        { status: 502 },
      )
    }
    notifyGenerationComplete(userId, project.name, projectId)
    return NextResponse.json({ status: "complete", projectId, ran: run.ran })
  } catch (err: any) {
    // Never surface raw err.message to the client — Prisma + internal stack
    // traces leak through it. Log server-side; return a generic message.
    console.error("[projects/generate] error:", err?.message, err?.code)
    await db.buildEvent.create({
      data: { projectId, type: "generation_failed", status: "error", meta: { error: String(err?.message ?? err).slice(0, 300) } },
    }).catch(() => {})
    return NextResponse.json({ error: "Generation failed" }, { status: 500 })
  }
}
