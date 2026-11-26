import { NextRequest, NextResponse } from "next/server"
import { requireProjectCapability } from "@/lib/project-guard"
import { buildJson, buildMarkdown, buildPdf, loadExportProject, slugify } from "@/lib/exports/blueprint"

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const guard = await requireProjectCapability(params, "canExport")
  if (guard instanceof NextResponse) return guard
  const { project } = guard

  try {
    const { searchParams } = new URL(req.url)
    const format = searchParams.get("format") ?? "json"
    const VALID_FORMATS = ["markdown", "json", "pdf"] as const
    if (!VALID_FORMATS.includes(format as any)) {
      return NextResponse.json({ error: `Invalid format. Must be one of: ${VALID_FORMATS.join(", ")}` }, { status: 400 })
    }
    const bundle = searchParams.get("bundle") ?? "full"
    if (!bundle.trim()) {
      return NextResponse.json({ error: "bundle must be a non-empty string" }, { status: 400 })
    }

    const fullProject = await loadExportProject(project.id)
    if (!fullProject) return NextResponse.json({ error: "Not found" }, { status: 404 })

    if (format === "markdown") {
      try {
        const md = buildMarkdown(fullProject, bundle)
        return new NextResponse(md, {
          status: 200,
          headers: {
            "Content-Type": "text/markdown; charset=utf-8",
            "Content-Disposition": `attachment; filename="${slugify(fullProject.name)}-${bundle}.md"`,
          },
        })
      } catch (err: any) {
        return NextResponse.json({ error: `Markdown generation failed: ${err?.message ?? "unknown error"}` }, { status: 500 })
      }
    }

    if (format === "pdf") {
      try {
        const pdfBuffer = await buildPdf(fullProject, bundle)
        return new NextResponse(new Uint8Array(pdfBuffer), {
          status: 200,
          headers: {
            "Content-Type": "application/pdf",
            "Content-Disposition": `attachment; filename="${slugify(fullProject.name)}-${bundle}.pdf"`,
          },
        })
      } catch (err: any) {
        return NextResponse.json({ error: `PDF generation failed: ${err?.message ?? "unknown error"}` }, { status: 500 })
      }
    }

    try {
      const data = buildJson(fullProject, bundle)
      return new NextResponse(JSON.stringify(data, null, 2), {
        status: 200,
        headers: {
          "Content-Type": "application/json",
          "Content-Disposition": `attachment; filename="${slugify(fullProject.name)}-${bundle}.json"`,
        },
      })
    } catch (err: any) {
      return NextResponse.json({ error: `JSON generation failed: ${err?.message ?? "unknown error"}` }, { status: 500 })
    }
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 })
  }
}
