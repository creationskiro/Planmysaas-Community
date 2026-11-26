import { db } from "@/lib/db"
import { verifyProjectOwnership, requireProjectCapability } from "@/lib/project-guard"
import { NextRequest, NextResponse } from "next/server"

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const guard = await verifyProjectOwnership(params)
  if (guard instanceof NextResponse) return guard
  const { project } = guard

  try {
    const [versions, fullProject] = await Promise.all([
      db.productVersion.findMany({
        where: { projectId: project.id },
        orderBy: { createdAt: "desc" },
      }),
      db.project.findUnique({
        where: { id: project.id },
        include: {
          _count: {
            select: {
              architectureVersions: true,
              featureSpecVersions: true,
              technicalDesignVersions: true,
              phasePlanVersions: true,
              documents: true,
              frontendBlueprintVersions: true,
              analysisRuns: true,
            },
          },
        },
      }),
    ])
    return NextResponse.json({
      versions,
      artifacts: {
        architectureVersions:       fullProject?._count.architectureVersions ?? 0,
        featureSpecVersions:        fullProject?._count.featureSpecVersions ?? 0,
        technicalDesignVersions:    fullProject?._count.technicalDesignVersions ?? 0,
        phasePlanVersions:          fullProject?._count.phasePlanVersions ?? 0,
        documents:                  fullProject?._count.documents ?? 0,
        frontendBlueprintVersions:  fullProject?._count.frontendBlueprintVersions ?? 0,
        analysisRuns:               fullProject?._count.analysisRuns ?? 0,
      },
    })
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 })
  }
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const guard = await requireProjectCapability(params, "canWrite")
  if (guard instanceof NextResponse) return guard
  const { project } = guard

  try {
    const body = await req.json().catch(() => ({}))

    // Block creation if no artifacts have been generated
    const artifactCounts = await db.project.findUnique({
      where: { id: project.id },
      include: {
        _count: {
          select: {
            architectureVersions: true,
            featureSpecVersions: true,
            technicalDesignVersions: true,
            phasePlanVersions: true,
            documents: true,
            frontendBlueprintVersions: true,
          },
        },
      },
    })
    const total = artifactCounts
      ? Object.values(artifactCounts._count).reduce((a, b) => a + b, 0)
      : 0
    if (total === 0) {
      return NextResponse.json(
        { error: "Generate at least one artifact (architecture, features, etc.) before creating a version." },
        { status: 400 }
      )
    }

    // Block if last version has no changes since it was created
    const lastVersion = await db.productVersion.findFirst({
      where: { projectId: project.id },
      orderBy: { createdAt: "desc" },
    })
    if (lastVersion) {
      // Check if any new artifact was generated after last version
      const since = lastVersion.createdAt
      const [newArch, newFeat, newTech, newPhase, newDocs, newBp] = await Promise.all([
        db.architectureVersion.count({ where: { projectId: project.id, createdAt: { gt: since } } }),
        db.featureSpecVersion.count({ where: { projectId: project.id, createdAt: { gt: since } } }),
        db.technicalDesignVersion.count({ where: { projectId: project.id, createdAt: { gt: since } } }),
        db.phasePlanVersion.count({ where: { projectId: project.id, createdAt: { gt: since } } }),
        db.document.count({ where: { projectId: project.id, createdAt: { gt: since } } }),
        db.frontendBlueprintVersion.count({ where: { projectId: project.id, createdAt: { gt: since } } }),
      ])
      const newChanges = newArch + newFeat + newTech + newPhase + newDocs + newBp
      if (newChanges === 0) {
        return NextResponse.json(
          { error: "No new changes since last version. Generate or update something first." },
          { status: 400 }
        )
      }
    }

    const count = await db.productVersion.count({ where: { projectId: project.id } })
    const major = Math.floor(count / 10) + 1
    const minor = (count % 10) + 1
    const tag = body.type === "major" ? `v${major}.0` : `v${major}.${minor}`

    // Snapshot current artifact counts + recent change details
    const [recentFeatures, recentDocs, recentPhases, recentArch] = await Promise.all([
      db.featureSpec.findMany({
        where: { featureSpecVersion: { projectId: project.id } },
        orderBy: { featureSpecVersion: { createdAt: "desc" } },
        take: 10,
        select: { title: true, module: true },
      }),
      db.document.findMany({
        where: { projectId: project.id, status: "complete" },
        orderBy: { createdAt: "desc" },
        take: 5,
        select: { title: true, type: true },
      }),
      db.developmentPhase.findMany({
        where: { phasePlanVersion: { projectId: project.id } },
        orderBy: { phasePlanVersion: { createdAt: "desc" } },
        take: 5,
        select: { name: true, phaseNumber: true },
      }),
      db.architectureNode.findMany({
        where: { architectureVersion: { projectId: project.id } },
        orderBy: { architectureVersion: { createdAt: "desc" } },
        take: 10,
        select: { label: true, type: true },
      }),
    ])

    const snapshot = {
      architectureVersions: artifactCounts?._count.architectureVersions ?? 0,
      featureSpecVersions: artifactCounts?._count.featureSpecVersions ?? 0,
      technicalDesignVersions: artifactCounts?._count.technicalDesignVersions ?? 0,
      phasePlanVersions: artifactCounts?._count.phasePlanVersions ?? 0,
      documents: artifactCounts?._count.documents ?? 0,
      frontendBlueprintVersions: artifactCounts?._count.frontendBlueprintVersions ?? 0,
      // Detailed changes for changelog
      details: {
        features: recentFeatures.map(f => `${f.title} [${f.module}]`),
        documents: recentDocs.map(d => d.title),
        phases: recentPhases.map(p => `Phase ${p.phaseNumber}: ${p.name}`),
        architecture: recentArch.map(n => `${n.label} (${n.type})`),
      },
    }

    const version = await db.productVersion.create({
      data: {
        projectId: project.id,
        tag,
        type: body.type ?? "minor",
        status: "draft",
        goal: body.goal,
        snapshot: snapshot,
      },
    })
    return NextResponse.json(version)
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 })
  }
}
