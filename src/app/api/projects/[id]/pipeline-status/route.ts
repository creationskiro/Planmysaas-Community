import { NextRequest, NextResponse } from "next/server"
import { db } from "@/lib/db"
import { verifyProjectOwnership } from "@/lib/project-guard"

/**
 * GET /api/projects/[id]/pipeline-status
 *
 * Returns which pipeline stages are complete so the UI can block
 * prompt generation until all required stages are done.
 */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await verifyProjectOwnership(params)
  if (guard instanceof NextResponse) return guard
  const { project } = guard

  const [
    idea,
    researchRun,
    productDef,
    archVersion,
    featureSpecVersion,
    techDesignVersion,
    phasePlanVersion,
  ] = await Promise.all([
    db.projectIdea.findUnique({ where: { projectId: project.id }, select: { id: true, problemStatement: true } }),
    db.researchRun.findFirst({ where: { projectId: project.id, status: "completed" }, select: { id: true } }),
    db.productDefinition.findUnique({ where: { projectId: project.id }, select: { id: true } }),
    // Audit fix #2.1: autopilot writes `status: "complete"` but these reads
    // only matched "active". Robopandit-class invisibility: every autopilot
    // run since launch showed the tracker as "not done" even when every
    // stage was generated. Accept the full set of non-draft / non-failed
    // status values our writers emit.
    db.architectureVersion.findFirst({ where: { projectId: project.id, status: { in: ["active", "complete", "completed"] } }, select: { id: true } }),
    db.featureSpecVersion.findFirst({ where: { projectId: project.id, status: { in: ["active", "complete", "completed"] } }, select: { id: true } }),
    db.technicalDesignVersion.findFirst({ where: { projectId: project.id, status: { in: ["active", "complete", "completed"] } }, select: { id: true } }),
    db.phasePlanVersion.findFirst({ where: { projectId: project.id, status: { in: ["active", "complete", "completed"] } }, select: { id: true } }),
  ])

  const stages = [
    { key: "idea",          label: "Idea",             href: "idea",             done: !!(idea?.problemStatement), required: true },
    { key: "research",      label: "Research",         href: "research",         done: !!researchRun,              required: true },
    { key: "analysis",      label: "Analysis",         href: "analysis",         done: !!productDef,               required: true },
    { key: "architecture",  label: "Architecture",     href: "architecture",     done: !!archVersion,              required: true },
    { key: "features",      label: "Feature Specs",    href: "features",         done: !!featureSpecVersion,       required: true },
    { key: "technicalDesign", label: "Technical Design", href: "technical-design", done: !!techDesignVersion,    required: false },
    { key: "phases",        label: "Phase Plan",       href: "phases",           done: !!phasePlanVersion,         required: false },
  ]

  const requiredDone = stages.filter(s => s.required).every(s => s.done)
  const allDone = stages.every(s => s.done)
  const completedCount = stages.filter(s => s.done).length

  return NextResponse.json({ stages, requiredDone, allDone, completedCount, total: stages.length })
}
