import { NextRequest, NextResponse } from "next/server"
import { db } from "@/lib/db"
import { requireProjectCapability } from "@/lib/project-guard"
import { composeBuilderPack } from "@/lib/builder-pack/compose"
import { buildMarkdown, loadExportProject, slugify } from "@/lib/exports/blueprint"
import JSZip from "jszip"

// GET ?format=zip (default) — streams the whole prompt pack as a ZIP, with the
//                             full blueprint as one Markdown file beside it
// GET ?format=json          — returns the composed pack for previewing in the UI
// Deterministic endpoint, zero AI tokens.
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const guard = await requireProjectCapability(params, "canExport")
  if (guard instanceof NextResponse) return guard
  const { project } = guard

  const full = await db.project.findUnique({
    where: { id: project.id },
    include: {
      idea: true,
      productDefinition: true,
      architectureVersions: { orderBy: { createdAt: "desc" }, take: 1, include: { nodes: true } },
      featureSpecVersions:  { orderBy: { createdAt: "desc" }, take: 1, include: { specs: true } },
      technicalDesignVersions: {
        orderBy: { createdAt: "desc" }, take: 1,
        include: { dataModels: true, services: true, apiGroups: { include: { endpoints: true } }, jobs: true },
      },
      phasePlanVersions: { orderBy: { createdAt: "desc" }, take: 1, include: { phases: true } },
    },
  })
  if (!full) return NextResponse.json({ error: "Project not found" }, { status: 404 })

  const pack = composeBuilderPack(full)
  const format = req.nextUrl.searchParams.get("format") ?? "zip"

  if (format === "json") {
    return NextResponse.json(pack)
  }

  const zip = new JSZip()
  for (const f of pack.files) zip.file(f.path, f.content)

  // The whole blueprint in one file, the same Markdown as Exports → Full
  // Blueprint, so the prompts travel with the plan they were written from.
  // A failure here must not cost the founder the prompts, so the ZIP ships
  // without it rather than not at all.
  try {
    const exportProject = await loadExportProject(project.id)
    if (exportProject) {
      zip.file(`${slugify(exportProject.name)}-full-blueprint.md`, buildMarkdown(exportProject, "full"))
    }
  } catch (e) {
    console.error("[prompts/download] full blueprint markdown failed:", e instanceof Error ? e.message : e)
  }

  const buf = await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE", compressionOptions: { level: 6 } })

  return new NextResponse(new Uint8Array(buf), {
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="${pack.meta.projectSlug}-prompt-pack.zip"`,
      "Cache-Control": "no-store",
    },
  })
}
