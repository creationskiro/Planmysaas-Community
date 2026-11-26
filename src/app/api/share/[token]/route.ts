import { NextRequest, NextResponse } from "next/server"
import { db } from "@/lib/db"
import { CURRENT } from "@/lib/blueprint/current"
import { rateLimit, getClientIP } from "@/lib/security"

const VALID_BUNDLES = new Set(["full", "idea", "architecture", "features", "technical", "frontend", "phases", "prompts", "docs"])

/**
 * Public blueprint access — no auth required.
 * Token must match a project with shareEnabled=true.
 * Rate limited to 30 req/min per IP (DB-backed — survives Vercel cold starts).
 */
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ token: string }> }
) {
  const ip = getClientIP(req)

  // DB-backed rate limit — in-memory Maps reset on every Vercel cold start,
  // making them useless on serverless. This uses the RateLimitEntry table.
  const rl = await rateLimit(`share:${ip}`, { limit: 30, windowMs: 60_000 })
  if (!rl.allowed) {
    return NextResponse.json({ error: "Too many requests" }, { status: 429 })
  }

  const { token } = await params

  // Token format validation — must be 48-char hex
  if (!token || !/^[a-f0-9]{48}$/.test(token)) {
    return NextResponse.json({ error: "Invalid token" }, { status: 400 })
  }

  const project = await db.project.findUnique({
    where: { shareToken: token },
    select: { id: true, name: true, shareEnabled: true },
  })

  // Constant-time-ish response for invalid tokens (don't reveal if token exists but disabled)
  if (!project || !project.shareEnabled) {
    return NextResponse.json({ error: "Not found" }, { status: 404 })
  }

  const { searchParams } = new URL(req.url)
  const bundle = searchParams.get("bundle") ?? "full"
  if (!VALID_BUNDLES.has(bundle)) {
    return NextResponse.json({ error: "Invalid bundle. Valid: " + [...VALID_BUNDLES].join(", ") }, { status: 400 })
  }

  const projectId = project.id

  // Only fetch what's needed based on bundle
  const fetchIdea = bundle === "full" || bundle === "idea"
  const fetchArch = bundle === "full" || bundle === "architecture"
  const fetchFeat = bundle === "full" || bundle === "features"
  const fetchTech = bundle === "full" || bundle === "technical"
  const fetchPhase = bundle === "full" || bundle === "phases"
  const fetchFb = bundle === "full" || bundle === "frontend"
  const fetchPrompts = bundle === "full" || bundle === "prompts"
  const fetchDocs = bundle === "full" || bundle === "docs"

  const [idea, arch, feat, tech, phase, fb, prompts, docs] = await Promise.all([
    fetchIdea ? db.projectIdea.findUnique({ where: { projectId } }) : null,
    fetchArch ? db.architectureVersion.findFirst({ where: { projectId, status: CURRENT.architecture.where.status }, orderBy: CURRENT.architecture.orderBy, include: { nodes: true, edges: true } }) : null,
    fetchFeat ? db.featureSpecVersion.findFirst({ where: { projectId, status: CURRENT.features.where.status }, orderBy: CURRENT.features.orderBy, include: { specs: { orderBy: { order: "asc" } } } }) : null,
    fetchTech ? db.technicalDesignVersion.findFirst({ where: { projectId, status: CURRENT.techDesign.where.status }, orderBy: CURRENT.techDesign.orderBy, include: { dataModels: true, services: true, apiGroups: { include: { endpoints: true } } } }) : null,
    fetchPhase ? db.phasePlanVersion.findFirst({ where: { projectId, status: CURRENT.phases.where.status }, orderBy: CURRENT.phases.orderBy, include: { phases: { orderBy: { phaseNumber: "asc" } } } }) : null,
    fetchFb ? db.frontendBlueprintVersion.findFirst({ where: { projectId, status: "complete" }, orderBy: { createdAt: "desc" }, include: { routes: true, pages: true } }) : null,
    fetchPrompts ? db.promptPack.findFirst({ where: { projectId }, orderBy: { createdAt: "desc" }, include: { items: true } }) : null,
    fetchDocs ? db.document.findMany({ where: { projectId, status: "complete" }, include: { sections: true } }) : null,
  ])

  const data: any = { project: { name: project.name }, bundle, generatedAt: new Date().toISOString() }

  if (fetchIdea) {
    data.idea = idea ? { problemStatement: idea.problemStatement, targetAudience: idea.targetAudience, businessModel: idea.businessModel, keyFeatures: idea.keyFeatures, techPrefs: idea.techPrefs } : null
  }
  if (fetchArch) {
    // Map node IDs to labels for edges (don't expose internal IDs)
    const nodeMap = new Map<string, string>()
    arch?.nodes?.forEach((n: any) => nodeMap.set(n.id, n.label))
    data.architecture = arch ? { version: arch.versionTag, nodes: arch.nodes?.map((n: any) => ({ label: n.label, type: n.type, description: n.description })), edges: arch.edges?.map((e: any) => ({ from: nodeMap.get(e.fromNodeId) ?? "unknown", to: nodeMap.get(e.toNodeId) ?? "unknown", label: e.label })) } : null
  }
  if (fetchFeat) {
    data.features = feat ? { version: feat.versionTag, specs: feat.specs?.map((s: any) => ({ title: s.title, module: s.module, actor: s.actor, purpose: s.purpose, workflow: s.workflow, inputs: s.inputs, outputs: s.outputs, validations: s.validations, rules: s.rules, edgeCases: s.edgeCases, permissions: s.permissions })) } : null
  }
  if (fetchTech) {
    data.technicalDesign = tech ? { version: tech.versionTag, dataModels: tech.dataModels?.map((m: any) => ({ name: m.name, fields: m.fields, relations: m.relations, indexes: m.indexes })), services: tech.services?.map((s: any) => ({ name: s.name, responsibility: s.responsibility, dependencies: s.dependencies })), apiGroups: tech.apiGroups?.map((g: any) => ({ name: g.name, description: g.description, endpoints: g.endpoints?.map((e: any) => ({ method: e.method, path: e.path, description: e.description, auth: e.auth, roles: e.roles })) })) } : null
  }
  if (fetchPhase) {
    data.phases = phase ? { phases: phase.phases?.map((p: any) => ({ number: p.phaseNumber, name: p.name, description: p.description, milestones: p.milestones, estimatedWeeks: p.estimatedWeeks, definitionOfDone: p.definitionOfDone })) } : null
  }
  if (fetchFb) {
    data.frontend = fb ? { version: fb.versionTag, routes: fb.routes?.map((r: any) => ({ path: r.path, label: r.label, layout: r.layout, auth: r.auth, roles: r.roles })), pages: fb.pages?.filter((p: any) => p.name !== "__meta__").map((p: any) => ({ name: p.name, route: p.route, purpose: p.purpose, layout: p.layout, components: p.components, dataNeeds: p.dataNeeds })) } : null
  }
  if (fetchPrompts) {
    data.prompts = prompts ? { items: prompts.items?.map((i: any) => ({ category: i.category, label: i.label, content: i.content })) } : null
  }
  if (fetchDocs) {
    data.documentation = (docs as any[])?.map((d: any) => ({ title: d.title, type: d.type, sections: d.sections?.map((s: any) => ({ title: s.title, content: s.content })) }))
  }

  return NextResponse.json(data, {
    headers: {
      "Cache-Control": "public, max-age=60, s-maxage=120",
    },
  })
}
