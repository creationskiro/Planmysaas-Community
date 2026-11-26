import { db } from "@/lib/db"

/**
 * Builds a comprehensive project context string for the AI.
 * Fetches idea, architecture, features, phases, research, and technical design
 * then compiles them into a structured text the AI can reason about.
 */
export async function buildProjectContext(projectId: string, userId: string): Promise<string> {
  // Step 1: Authorization — verify user has access to this project
  const authorized = await db.project.findFirst({
    where: {
      id: projectId,
      OR: [
        { workspace: { ownerId: userId } },
        { workspace: { members: { some: { userId } } } },
        { members: { some: { userId } } },
      ],
    } as any,
    select: { id: true },
  })

  if (!authorized) return "No project found."

  // Step 2: Fetch full project data with relations (findUnique preserves TS types)
  const project = await db.project.findUnique({
    where: { id: projectId },
    include: {
      idea: true,
      productDefinition: true,
      architectureVersions: {
        take: 1,
        orderBy: { createdAt: "desc" },
        where: { status: "active" },
        include: {
          nodes: { orderBy: { order: "asc" } },
          edges: true,
        },
      },
      featureSpecVersions: {
        take: 1,
        orderBy: { createdAt: "desc" },
        include: { specs: { orderBy: { order: "asc" } } },
      },
      phasePlanVersions: {
        take: 1,
        orderBy: { createdAt: "desc" },
        include: {
          phases: {
            orderBy: { phaseNumber: "asc" },
          },
        },
      },
      researchRuns: {
        take: 1,
        orderBy: { createdAt: "desc" },
        where: { status: "completed" },
      },
      technicalDesignVersions: {
        take: 1,
        orderBy: { createdAt: "desc" },
        where: { status: "active" },
      },
      documents: {
        take: 3,
        orderBy: { createdAt: "desc" },
        where: { status: "active" },
      },
    },
  })

  if (!project) return "No project found."

  const parts: string[] = []

  // ── Project basics
  parts.push(`PROJECT: "${project.name}"`)
  if (project.description) parts.push(`Description: ${project.description}`)

  // ── Idea
  if (project.idea) {
    const idea = project.idea as any
    parts.push(`\nIDEA:`)
    if (idea.productName) parts.push(`Product: ${idea.productName}`)
    if (idea.problemStatement) parts.push(`Problem: ${idea.problemStatement}`)
    if (idea.targetAudience) parts.push(`Target: ${idea.targetAudience}`)
    if (idea.coreFeatures) parts.push(`Core Features: ${idea.coreFeatures}`)
    if (idea.monetization) parts.push(`Monetization: ${idea.monetization}`)
    if (idea.techStack) parts.push(`Tech Stack: ${idea.techStack}`)
  }

  // ── Product Definition / Analysis
  if (project.productDefinition) {
    const pd = project.productDefinition as any
    parts.push(`\nANALYSIS:`)
    if (pd.summary) parts.push(truncate(pd.summary, 500))
    if (pd.marketAnalysis) parts.push(`Market: ${truncate(pd.marketAnalysis, 300)}`)
    if (pd.competitiveAdvantage) parts.push(`Advantage: ${truncate(pd.competitiveAdvantage, 200)}`)
  }

  // ── Architecture
  const arch = project.architectureVersions[0]
  if (arch?.nodes?.length) {
    parts.push(`\nARCHITECTURE (${arch.versionTag}, ${arch.nodes.length} modules):`)
    for (const node of arch.nodes) {
      const desc = node.description ? ` — ${truncate(node.description, 80)}` : ""
      parts.push(`• ${node.label} (${node.type})${desc}`)
    }
    if (arch.edges?.length) {
      parts.push(`Connections (${arch.edges.length}):`)
      for (const edge of arch.edges) {
        const from = arch.nodes.find((n: any) => n.id === edge.fromNodeId)?.label ?? "?"
        const to = arch.nodes.find((n: any) => n.id === edge.toNodeId)?.label ?? "?"
        const label = edge.label ? ` [${edge.label}]` : ""
        parts.push(`  ${from} → ${to}${label}`)
      }
    }
  }

  // ── Features
  const feat = project.featureSpecVersions[0]
  if (feat?.specs?.length) {
    parts.push(`\nFEATURES (${feat.specs.length} specs):`)
    for (const spec of feat.specs) {
      const s = spec as any
      const desc = s.description ? ` — ${truncate(s.description, 80)}` : ""
      const priority = s.priority ? ` [${s.priority}]` : ""
      parts.push(`• ${s.title}${priority}${desc}`)
    }
  }

  // ── Phases
  const phase = project.phasePlanVersions[0]
  if (phase?.phases?.length) {
    parts.push(`\nPHASES (${phase.phases.length} phases):`)
    for (const p of phase.phases) {
      const ph = p as any
      const duration = ph.durationWeeks ? ` (${ph.durationWeeks} weeks)` : ""
      parts.push(`• Phase ${ph.phaseNumber}: ${ph.title}${duration}`)
      if (ph.description) parts.push(`  ${truncate(ph.description, 120)}`)
    }
  }

  // ── Research summary
  const research = project.researchRuns[0]
  if (research) {
    const r = research as any
    if (r.summary) {
      parts.push(`\nRESEARCH SUMMARY:`)
      parts.push(truncate(r.summary, 400))
    }
  }

  // ── Technical Design
  const td = project.technicalDesignVersions[0]
  if (td) {
    const t = td as any
    parts.push(`\nTECHNICAL DESIGN:`)
    if (t.databaseSchema) parts.push(`DB Schema: ${truncate(t.databaseSchema, 300)}`)
    if (t.apiDesign) parts.push(`API Design: ${truncate(t.apiDesign, 300)}`)
  }

  // ── Documents
  if (project.documents.length) {
    parts.push(`\nDOCUMENTS (${project.documents.length}):`)
    for (const doc of project.documents) {
      const d = doc as any
      parts.push(`• ${d.title} (${d.type})`)
    }
  }

  return parts.join("\n")
}

function truncate(text: string, max: number): string {
  if (!text) return ""
  return text.length > max ? text.slice(0, max) + "…" : text
}
