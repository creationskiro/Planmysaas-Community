import { Metadata } from "next"
import { Suspense } from "react"
import { notFound } from "next/navigation"
import { db } from "@/lib/db"
import { ProjectOverviewClient } from "./client"


interface Props {
  params: Promise<{ id: string }>
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params
  const project = await db.project.findUnique({ where: { id }, select: { name: true } })
  return { title: project ? `${project.name} — Overview` : "Project Overview" }
}

/* ── Minimal fallback — no heavy shimmer ── */
function OverviewSkeleton() {
  return (
    <div style={{ flex: 1, backgroundColor: "var(--bg)", padding: 24 }}>
      <div style={{ height: 20, width: 200, borderRadius: 6, backgroundColor: "var(--muted)", marginBottom: 8 }} />
      <div style={{ height: 12, width: 300, borderRadius: 4, backgroundColor: "var(--muted)" }} />
    </div>
  )
}

/* ── Data fetcher — runs all queries in parallel ── */
async function OverviewContent({ id }: { id: string }) {
  // Run all queries in parallel instead of one mega include
  const [
    project,
    arch,
    features,
    phases,
    prompts,
    research,
    techDesign,
    frontendBlueprint,
    docs,
    events,
  ] = await Promise.all([
    db.project.findUnique({
      where: { id },
      select: {
        id: true, name: true, slug: true, category: true, projectType: true,
        status: true, description: true, targetAudience: true, businessModel: true,
        targetPlatform: true, techStack: true, designDirection: true,
        createdAt: true, updatedAt: true, baselineUpdatedAt: true,
        idea: true,
        productDefinition: true,
      },
    }),
    db.architectureVersion.findFirst({
      where: { projectId: id },
      orderBy: { createdAt: "desc" },
      include: { nodes: { orderBy: { order: "asc" } }, edges: true },
    }),
    db.featureSpecVersion.findFirst({
      where: { projectId: id },
      orderBy: { createdAt: "desc" },
      include: { specs: { orderBy: { order: "asc" } } },
    }),
    db.phasePlanVersion.findFirst({
      where: { projectId: id },
      orderBy: { createdAt: "desc" },
      include: { phases: { orderBy: { phaseNumber: "asc" } } },
    }),
    db.promptPack.findFirst({
      where: { projectId: id },
      orderBy: { createdAt: "desc" },
      include: { items: { orderBy: { order: "asc" } } },
    }),
    db.researchRun.findFirst({
      where: { projectId: id },
      orderBy: { createdAt: "desc" },
      select: { id: true, status: true, createdAt: true },
    }),
    db.technicalDesignVersion.findFirst({
      where: { projectId: id },
      orderBy: { createdAt: "desc" },
      select: { id: true, status: true, createdAt: true },
    }),
    db.frontendBlueprintVersion.findFirst({
      where: { projectId: id },
      orderBy: { createdAt: "desc" },
      select: { id: true, status: true, createdAt: true },
    }),
    db.document.findFirst({
      where: { projectId: id },
      orderBy: { createdAt: "desc" },
      select: { id: true, status: true, createdAt: true },
    }),
    db.buildEvent.findMany({
      where: { projectId: id },
      orderBy: { createdAt: "desc" },
      take: 5,
    }),
  ])

  if (!project) notFound()

  // Reconstruct the shape the client expects
  const assembled = {
    ...project,
    architectureVersions: arch ? [arch] : [],
    featureSpecVersions: features ? [features] : [],
    phasePlanVersions: phases ? [phases] : [],
    promptPacks: prompts ? [prompts] : [],
    researchRuns: research ? [research] : [],
    technicalDesignVersions: techDesign ? [techDesign] : [],
    frontendBlueprintVersions: frontendBlueprint ? [frontendBlueprint] : [],
    documents: docs ? [docs] : [],
    buildEvents: events,
  }

  return <ProjectOverviewClient project={assembled as any} />
}

/* ── Page ── */
export default async function ProjectOverviewPage({ params }: Props) {
  const { id } = await params

  return (
    <Suspense fallback={<OverviewSkeleton />}>
      <OverviewContent id={id} />
    </Suspense>
  )
}
