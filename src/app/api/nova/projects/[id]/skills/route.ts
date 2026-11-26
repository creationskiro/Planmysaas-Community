/**
 * GET  /api/nova/projects/[id]/skills          → list visible skills
 * POST /api/nova/projects/[id]/skills          → resolve a skill into a runnable prompt
 *
 * "Resolve" returns the materialised prompt + recommended toolset; the
 * chat panel then drops it into the message stream as if the user typed
 * the long-form version. Actual tool execution is handled by the existing
 * /api/nova/chat loop, so this route stays cheap and side-effect-free.
 */

import { NextRequest, NextResponse } from "next/server"
import { z } from "zod"
import { verifyProjectOwnership } from "@/lib/project-guard"
import { withErrorLog } from "@/lib/observability/wrap"
import { listSkillsForWorkspace, resolveSkill } from "@/lib/nova/skills/repo"

const PostSchema = z.object({
  skillName: z.string().min(1).max(80),
  args:      z.record(z.string(), z.string().max(2000)).optional(),
}).strict()

export const GET = withErrorLog(
  async (_req: NextRequest, { params }: { params: Promise<{ id: string }> }) => {
    const guard = await verifyProjectOwnership(params)
    if (guard instanceof NextResponse) return guard
    const { project } = guard

    const skills = await listSkillsForWorkspace(project.workspaceId)

    return NextResponse.json(
      {
        skills: skills.map(s => ({
          id:               s.id,
          name:             s.name,
          displayName:      s.displayName,
          description:      s.description,
          category:         s.category,
          argSchema:        s.argSchema ?? [],
          recommendedTools: s.recommendedTools ?? [],
          ownerType:        s.ownerType,
          enabled:          s.enabled,
        })),
      },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    )
  },
)

export const POST = withErrorLog(
  async (req: NextRequest, { params }: { params: Promise<{ id: string }> }) => {
    const guard = await verifyProjectOwnership(params)
    if (guard instanceof NextResponse) return guard
    const { project } = guard

    let body: unknown
    try { body = await req.json() } catch { return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 }) }

    const parsed = PostSchema.safeParse(body)
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid input", details: parsed.error.format() }, { status: 400 })
    }

    const result = await resolveSkill(project.workspaceId, parsed.data.skillName, parsed.data.args ?? {})
    if (!result.ok) return NextResponse.json({ error: result.reason }, { status: 400 })

    return NextResponse.json(
      { skill: result.skill },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    )
  },
)
