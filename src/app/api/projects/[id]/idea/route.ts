import { NextRequest, NextResponse } from "next/server"
import { db } from "@/lib/db"
import { verifyProjectOwnership, requireProjectCapability } from "@/lib/project-guard"
import { cleanSurfaces } from "@/lib/platforms/product-surfaces"
import { ideaWriteFromBriefForm } from "@/lib/project-brief/form"

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await verifyProjectOwnership(params)
  if (guard instanceof NextResponse) return guard
  const { project } = guard

  const idea = await db.projectIdea.findUnique({ where: { projectId: project.id } })
  return NextResponse.json(idea ?? {})
}

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await requireProjectCapability(params, "canWrite")
  if (guard instanceof NextResponse) return guard
  const { project } = guard

  const body = await req.json().catch(() => null)
  if (!body) return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 })

  // keyFeaturesText comes from the form as a newline-separated string
  const keyFeatures = body.keyFeaturesText
    ? body.keyFeaturesText.split("\n").map((s: string) => s.trim()).filter(Boolean)
    : undefined

  // Build data object from all supported fields
  const data: Record<string, unknown> = {}

  // Layer 1 — Required fields
  const textFields = [
    "oneLineSummary", "problemStatement", "targetAudience", "businessModel",
    "founderRules",
    // Layer 2 — Optional
    "productGoal", "mainUserAction", "geoMarket", "constraints", "designDirection",
    // Layer 3 — Advanced
    "userRoles", "integrations", "competitors", "existingAssets",
    "successCriteria", "antiGoals", "notes",
    // Legacy
    "techPrefs", "ideaSummary",
  ]

  for (const field of textFields) {
    if (body[field] !== undefined) {
      data[field] = body[field]
    }
  }

  // Only update keyFeatures if explicitly provided
  if (keyFeatures !== undefined) {
    data.keyFeatures = keyFeatures
  }

  // What the product ships as (idea page chips + the founder's own words).
  // Kept on the project too: the blueprint reads both (lib/platforms/apple.ts).
  const targetPlatform = body.targetPlatform !== undefined ? cleanSurfaces(body.targetPlatform) : undefined
  if (targetPlatform !== undefined) data.targetPlatform = targetPlatform

  // The project brief (lib/project-brief): the build-context JSON, plus the
  // list forms the Project brief page sends. The idea page sends features as
  // keyFeaturesText, which wins over a stale keyFeatures array in the same body.
  Object.assign(data, ideaWriteFromBriefForm({
    brief:            body.brief,
    advancedFeatures: Array.isArray(body.advancedFeatures) ? body.advancedFeatures : undefined,
    keyFeatures:      Array.isArray(body.keyFeatures) && body.keyFeaturesText === undefined ? body.keyFeatures : undefined,
    integrations:     Array.isArray(body.integrations) ? body.integrations : undefined,
  }))

  // Completeness over the record as it will be after this save — a page that
  // sends only some fields (the Project brief page) must not lower the score.
  const existing = await db.projectIdea.findUnique({ where: { projectId: project.id } })
  const merged = { ...(existing ?? {}), ...data } as Record<string, unknown>
  const filled = (k: string) => {
    const v = merged[k]
    return Array.isArray(v) ? v.length > 0 : typeof v === "string" && v.trim().length > 0
  }
  let score = 0
  if (filled("oneLineSummary")) score += 15
  if (filled("problemStatement")) score += 20
  if (filled("targetAudience")) score += 15
  if (filled("businessModel")) score += 15
  if (filled("keyFeatures")) score += 15
  if (filled("founderRules")) score += 10
  if (filled("productGoal")) score += 5
  if (filled("constraints")) score += 3
  if (filled("designDirection")) score += 2
  data.completenessScore = Math.min(100, score)

  // Autosave sends the whole form on every pause; a save that changes nothing
  // must not touch the row — its updatedAt is what marks the plan out of date
  // (lib/nova/staleness.ts).
  const changed = !existing || Object.keys(data).some(k =>
    stable((existing as Record<string, unknown>)[k]) !== stable(data[k]))

  const idea = changed ? await db.projectIdea.upsert({
    where: { projectId: project.id },
    create: {
      projectId: project.id,
      ...data,
      keyFeatures: keyFeatures ?? [],
    },
    update: data,
  }) : existing!
  if (targetPlatform !== undefined) {
    // Autosave sends the list every time; write the project only when it changed.
    const current = await db.project.findUnique({ where: { id: project.id }, select: { targetPlatform: true } })
    if (JSON.stringify(current?.targetPlatform ?? []) !== JSON.stringify(targetPlatform)) {
      await db.project.update({ where: { id: project.id }, data: { targetPlatform } })
    }
  }
  return NextResponse.json(idea)
}

/** JSON with sorted keys — Postgres stores JSONB keys in its own order, so a
 *  plain stringify would see every brief as changed. */
function stable(v: unknown): string {
  // An emptied field and a never-filled one are the same answer.
  if (v === undefined || v === null || v === "") return "null"
  if (Array.isArray(v)) return `[${v.map(stable).join(",")}]`
  if (v instanceof Date) return JSON.stringify(v.toISOString())
  if (typeof v === "object") {
    const o = v as Record<string, unknown>
    return `{${Object.keys(o).filter(k => o[k] !== undefined).sort().map(k => `${JSON.stringify(k)}:${stable(o[k])}`).join(",")}}`
  }
  return JSON.stringify(v)
}
