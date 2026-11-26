// ───────────────────────────────────────────────────────────────────────────
import { MODELS } from "@/lib/ai/models"
// POST /api/projects/[id]/idea/detect-gaps
//
// Reads the current Idea record and returns up to 5 specific, actionable
// weaknesses a senior product reviewer would flag. Each gap names the
// affected field and a concrete fix the user can apply in one edit.
//
// Returns: { gaps: [{ field, title, message, severity }] }
// ───────────────────────────────────────────────────────────────────────────

import { NextRequest, NextResponse } from "next/server"
import { verifyProjectOwnership, requireProjectCapability } from "@/lib/project-guard"
import { generate, safeParseJSON } from "@/lib/ai/router"
import { db } from "@/lib/db"
import { charge } from "@/lib/credits/ledger"
import { preflightOr402 } from "@/lib/credits/http"
import { startRun } from "@/lib/ai/usage-context"

export const maxDuration = 30

export async function POST(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const guard = await requireProjectCapability(params, "canRunAI")
  if (guard instanceof NextResponse) return guard
  const { project, userId } = guard as any

  const idea = await db.projectIdea.findUnique({ where: { projectId: project.id } })
  if (!idea) return NextResponse.json({ gaps: [] })

  const block = await preflightOr402({ workspaceId: project.workspaceId, action: "idea.detect-gaps", projectId: project.id })
  if (block) return block

  // One metered run: this request's model calls and its charge share an id.
  startRun({ action: "idea.detect-gaps", workspaceId: project.workspaceId, userId, projectId: project.id })

  const keyFeatures = Array.isArray(idea.keyFeatures) ? (idea.keyFeatures as string[]).join("\n") : ""

  const snapshot = JSON.stringify({
    oneLineSummary:    idea.oneLineSummary ?? "",
    problemStatement:  idea.problemStatement ?? "",
    targetAudience:    idea.targetAudience ?? "",
    businessModel:     idea.businessModel ?? "",
    keyFeatures,
    founderRules:      idea.founderRules ?? "",
    productGoal:       idea.productGoal ?? "",
    mainUserAction:    idea.mainUserAction ?? "",
    geoMarket:         idea.geoMarket ?? "",
    constraints:       idea.constraints ?? "",
    designDirection:   idea.designDirection ?? "",
    userRoles:         idea.userRoles ?? "",
    competitors:       idea.competitors ?? "",
    successCriteria:   idea.successCriteria ?? "",
    antiGoals:         idea.antiGoals ?? "",
  }, null, 2)

  const systemPrompt = `You are a senior product reviewer at a top SaaS studio doing a 5-minute sanity check on a founder's project brief. Flag 3–5 specific, high-value gaps the founder should fix before we spend tokens generating the full blueprint.

Rules for every gap you raise:
- Must be CONCRETE. No generic advice. Bad: "make the problem clearer". Good: "Problem statement names the audience but has no quantified cost — add a number (minutes lost, $ wasted, conversion %)."
- Must name exactly ONE field as the affected field (use the field keys from the input JSON, e.g. "problemStatement", "businessModel").
- Must suggest a single, specific fix the founder can apply in under 2 minutes.
- Severity ladder:
  - "high"   — output quality will suffer badly without this fix.
  - "medium" — noticeably weaker output, worth fixing.
  - "low"    — polish, nice-to-have.
- Skip gaps the founder can't reasonably fix (e.g. "competitor data is thin" when they haven't run research yet).
- If a field is empty but required, don't flag it here — the form already flags required fields. Only flag fields that are filled but weak.

Ban vague editor-speak: "vague", "unclear", "too broad" — replace with the actual reason (missing number, missing audience, missing pricing shape, conflicting with another field, etc.).

Return JSON ONLY in this shape:
{
  "gaps": [
    { "field": "<fieldKey>", "title": "<5-8 word headline>", "message": "<1-2 sentence diagnosis + fix>", "severity": "high" | "medium" | "low" }
  ]
}
Max 5 gaps. No commentary.`

  try {
    const result = await generate({
      // Sized to this route's own maxDuration. Without it the provider call
      // inherits a 300s default, which outlives the request on every route
      // allowed less than that: the request is killed mid-generation and the
      // failure surfaces as a stuck run rather than a timeout anyone can act on.
      timeoutMs: 20000,
      provider: "openai",
      model: MODELS.openai.cheap,
      temperature: 0.2,
      maxTokens: 900,
      systemPrompt,
      userPrompt: `Project: ${project.name}\n\nCurrent idea:\n${snapshot}`,
      jsonMode: true,
    })
    const parsed = safeParseJSON(result.content) as any
    const gaps = Array.isArray(parsed?.gaps) ? parsed.gaps.slice(0, 5) : []
    let balance: number | undefined
    try {
      const c = await charge({
        workspaceId: project.workspaceId,
        action: "idea.detect-gaps",
        projectId: project.id,
        userId,
      })
      balance = c.balanceAfter
    } catch { /* ignore — balance left unspecified */ }
    return NextResponse.json({ gaps, balance })
  } catch (err: any) {
    return NextResponse.json({ error: err?.message ?? "Gap detection failed" }, { status: 500 })
  }
}
