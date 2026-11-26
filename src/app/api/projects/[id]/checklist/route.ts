import { NextRequest, NextResponse } from "next/server"
import { db } from "@/lib/db"
import { CURRENT } from "@/lib/blueprint/current"
import { verifyProjectOwnership, requireProjectCapability } from "@/lib/project-guard"

// ── Checklist template — auto-detected items + manual founder tasks ─────────
const CHECKLIST_TEMPLATE = [
  // Planning
  { key: "idea_filled",         category: "Planning",  label: "Define your product idea",                    autoDetect: true,  sortOrder: 0 },
  { key: "problem_clear",       category: "Planning",  label: "Write a clear problem statement",             autoDetect: true,  sortOrder: 1 },
  { key: "audience_defined",    category: "Planning",  label: "Define target audience",                      autoDetect: true,  sortOrder: 2 },
  { key: "business_model",      category: "Planning",  label: "Choose a business model",                     autoDetect: true,  sortOrder: 3 },
  { key: "features_listed",     category: "Planning",  label: "List key features",                           autoDetect: true,  sortOrder: 4 },
  // Research
  { key: "research_done",       category: "Research",  label: "Run market research",                         autoDetect: true,  sortOrder: 10 },
  { key: "analysis_done",       category: "Research",  label: "Run product analysis",                        autoDetect: true,  sortOrder: 11 },
  { key: "validation_checked",  category: "Research",  label: "Check idea validation score",                 autoDetect: false, sortOrder: 12 },
  { key: "competitors_reviewed",category: "Research",  label: "Review competitor analysis",                  autoDetect: false, sortOrder: 13 },
  // Build
  { key: "architecture_done",   category: "Build",     label: "Generate system architecture",                autoDetect: true,  sortOrder: 20 },
  { key: "features_done",       category: "Build",     label: "Generate feature specifications",             autoDetect: true,  sortOrder: 21 },
  { key: "tech_design_done",    category: "Build",     label: "Generate technical design",                   autoDetect: true,  sortOrder: 22 },
  { key: "frontend_done",       category: "Build",     label: "Generate frontend blueprint",                 autoDetect: true,  sortOrder: 23 },
  { key: "phases_done",         category: "Build",     label: "Create development phases",                   autoDetect: true,  sortOrder: 24 },
  { key: "prompts_done",        category: "Build",     label: "Generate AI prompt pack",                     autoDetect: true,  sortOrder: 25 },
  // Documents
  { key: "business_plan_done",  category: "Documents", label: "Generate business plan",                      autoDetect: true,  sortOrder: 30 },
  { key: "pitch_deck_done",     category: "Documents", label: "Generate pitch deck",                         autoDetect: true,  sortOrder: 31 },
  { key: "prd_done",            category: "Documents", label: "Generate PRD",                                autoDetect: true,  sortOrder: 32 },
  { key: "docs_generated",      category: "Documents", label: "Generate technical documentation",            autoDetect: true,  sortOrder: 33 },
  // Launch
  { key: "export_created",      category: "Launch",    label: "Export project bundle",                       autoDetect: true,  sortOrder: 40 },
  { key: "domain_secured",      category: "Launch",    label: "Secure domain name",                          autoDetect: false, sortOrder: 41 },
  { key: "landing_page",        category: "Launch",    label: "Build landing page",                          autoDetect: false, sortOrder: 42 },
  { key: "analytics_setup",     category: "Launch",    label: "Set up analytics",                            autoDetect: false, sortOrder: 43 },
  { key: "beta_users",          category: "Launch",    label: "Get first 10 beta users",                     autoDetect: false, sortOrder: 44 },
  { key: "feedback_loop",       category: "Launch",    label: "Set up user feedback channel",                autoDetect: false, sortOrder: 45 },
  { key: "pricing_live",        category: "Launch",    label: "Set up pricing and payments",                 autoDetect: false, sortOrder: 46 },
  { key: "launched",            category: "Launch",    label: "Launch publicly",                             autoDetect: false, sortOrder: 47 },
]

// ── Auto-detect which items are complete based on project state ─────────────
async function detectState(projectId: string): Promise<Record<string, boolean>> {
  const [idea, research, analysis, arch, features, tech, frontend, phases, prompts, docs, exports] = await Promise.all([
    db.projectIdea.findUnique({ where: { projectId }, select: { oneLineSummary: true, problemStatement: true, targetAudience: true, businessModel: true, keyFeatures: true } }),
    db.researchRun.findFirst({ where: { projectId, status: { in: ["completed", "skills_pending"] } }, select: { id: true } }),
    db.analysisRun.findFirst({ where: { projectId, status: "complete" }, select: { id: true } }),
    db.architectureVersion.findFirst({ where: { projectId }, select: { id: true } }),
    db.featureSpecVersion.findFirst({ where: { projectId, status: CURRENT.features.where.status }, select: { id: true } }),
    db.technicalDesignVersion.findFirst({ where: { projectId }, select: { id: true } }),
    db.frontendBlueprintVersion.findFirst({ where: { projectId }, select: { id: true } }),
    db.phasePlanVersion.findFirst({ where: { projectId }, select: { id: true } }),
    db.promptPack.findFirst({ where: { projectId }, select: { id: true } }),
    db.document.findMany({ where: { projectId, status: "complete" }, select: { type: true } }),
    db.exportBundle.findFirst({ where: { projectId }, select: { id: true } }),
  ])

  const docTypes = new Set(docs.map(d => d.type))

  return {
    idea_filled:        !!idea?.oneLineSummary,
    problem_clear:      !!idea?.problemStatement,
    audience_defined:   !!idea?.targetAudience,
    business_model:     !!idea?.businessModel,
    features_listed:    !!(idea?.keyFeatures && (idea.keyFeatures as any[]).length > 0),
    research_done:      !!research,
    analysis_done:      !!analysis,
    architecture_done:  !!arch,
    features_done:      !!features,
    tech_design_done:   !!tech,
    frontend_done:      !!frontend,
    phases_done:        !!phases,
    prompts_done:       !!prompts,
    business_plan_done: docTypes.has("business-plan"),
    pitch_deck_done:    docTypes.has("pitch-deck"),
    prd_done:           docTypes.has("prd"),
    docs_generated:     docTypes.has("technical") || docTypes.has("architecture"),
    export_created:     !!exports,
  }
}

// ── GET: return checklist + auto-detect state ───────────────────────────────
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const guard = await verifyProjectOwnership(params)
  if (guard instanceof NextResponse) return guard
  const { project } = guard

  // Seed checklist if empty
  const count = await db.checklistItem.count({ where: { projectId: project.id } })
  if (count === 0) {
    await db.checklistItem.createMany({
      data: CHECKLIST_TEMPLATE.map(t => ({ projectId: project.id, ...t })),
      skipDuplicates: true,
    })
  }

  // Get current state from project data
  const detected = await detectState(project.id)

  // Update auto-detected items
  for (const [key, checked] of Object.entries(detected)) {
    await db.checklistItem.updateMany({
      where: { projectId: project.id, key, autoDetect: true },
      data: { checked },
    }).catch(() => {})
  }

  // Fetch all items
  const items = await db.checklistItem.findMany({
    where: { projectId: project.id },
    orderBy: { sortOrder: "asc" },
  })

  const total = items.length
  const checked = items.filter(i => i.checked).length

  return NextResponse.json({ items, stats: { total, checked, percentage: total > 0 ? Math.round((checked / total) * 100) : 0 } })
}

// ── PATCH: toggle a checklist item ──────────────────────────────────────────
export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const guard = await requireProjectCapability(params, "canWrite")
  if (guard instanceof NextResponse) return guard
  const { project } = guard

  const body = await req.json().catch(() => ({}))
  const { key, checked } = body

  if (!key || typeof checked !== "boolean") {
    return NextResponse.json({ error: "key and checked required" }, { status: 400 })
  }

  const item = await db.checklistItem.updateMany({
    where: { projectId: project.id, key },
    data: { checked },
  })

  return NextResponse.json({ updated: item.count })
}

// ── POST: add a custom checklist item ───────────────────────────────────────
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const guard = await requireProjectCapability(params, "canWrite")
  if (guard instanceof NextResponse) return guard
  const { project } = guard

  const body = await req.json().catch(() => ({}))
  const { category } = body
  let { label } = body

  if (!label) return NextResponse.json({ error: "label required" }, { status: 400 })
  label = String(label).trim().slice(0, 200)
  if (!label) return NextResponse.json({ error: "label required" }, { status: 400 })

  const key = "custom_" + Date.now()
  const maxOrder = await db.checklistItem.findFirst({
    where: { projectId: project.id },
    orderBy: { sortOrder: "desc" },
    select: { sortOrder: true },
  })

  const item = await db.checklistItem.create({
    data: {
      projectId: project.id,
      key,
      category: category || "Custom",
      label,
      autoDetect: false,
      sortOrder: (maxOrder?.sortOrder ?? 50) + 1,
    },
  })

  return NextResponse.json(item)
}

// ── DELETE: remove a custom item ────────────────────────────────────────────
export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const guard = await requireProjectCapability(params, "canWrite")
  if (guard instanceof NextResponse) return guard
  const { project } = guard

  const body = await req.json().catch(() => ({}))
  const { key } = body

  if (!key) return NextResponse.json({ error: "key required" }, { status: 400 })

  // Only allow deleting custom items
  await db.checklistItem.deleteMany({
    where: { projectId: project.id, key, autoDetect: false },
  })

  return NextResponse.json({ deleted: true })
}
