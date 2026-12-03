// ───────────────────────────────────────────────────────────────────────────
import { MODELS } from "@/lib/ai/models"
// POST /api/projects/[id]/idea/suggest-tags
//
// Suggests context-aware Founder-Rules chips based on the idea snapshot.
// Example: a B2B SaaS for enterprises → "SOC2 readiness", "SSO required",
//           "Audit trail from day one", "Seat-based pricing", "Weekly releases".
// A mobile consumer app → "Mobile-first", "Offline mode", "Sub-60s value",
//           "App Store-ready", "Privacy by default".
//
// Returns: { tags: string[] } (up to 8 short imperative chips).
// ───────────────────────────────────────────────────────────────────────────

import { NextRequest, NextResponse } from "next/server"
import { verifyProjectOwnership, requireProjectCapability } from "@/lib/project-guard"
import { generate, safeParseJSON } from "@/lib/ai/router"
import { db } from "@/lib/db"
import { charge } from "@/lib/credits/ledger"
import { preflightOr402 } from "@/lib/credits/http"
import { startRun } from "@/lib/ai/usage-context"

export const maxDuration = 20

// Sensible default chips when the idea is still thin — good for discovery.
const DEFAULT_TAGS = [
  "Keep MVP lean",
  "Mobile-first",
  "Revenue-focused",
  "One market first",
  "No unnecessary AI in v1",
  "Solo founder",
  "Privacy by default",
  "Ship weekly",
]

export async function POST(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const guard = await requireProjectCapability(params, "canRunAI")
  if (guard instanceof NextResponse) return guard
  const { project, userId } = guard as any

  const idea = await db.projectIdea.findUnique({ where: { projectId: project.id } })

  // Build a short signal — just enough for the model to pick a shape.
  const signal = {
    oneLine: idea?.oneLineSummary ?? "",
    audience: idea?.targetAudience ?? "",
    model: idea?.businessModel ?? "",
    geo: idea?.geoMarket ?? "",
    constraints: idea?.constraints ?? "",
    existing: idea?.founderRules ?? "",
  }

  // If the signal is empty, just return defaults — no AI call (free).
  const hasSignal = Object.values(signal).some(v => typeof v === "string" && v.trim().length > 8)
  if (!hasSignal) return NextResponse.json({ tags: DEFAULT_TAGS })

  const block = await preflightOr402({ workspaceId: project.workspaceId, action: "idea.suggest-tags", projectId: project.id })
  if (block) return block

  // One metered run: this request's model calls and its charge share an id.
  startRun({ action: "idea.suggest-tags", workspaceId: project.workspaceId, userId, projectId: project.id })

  const systemPrompt = `You propose short, imperative chips a founder can click to add to their Founder Rules / Planning Rules section.

Rules:
- Return 6–8 chips.
- Each chip is 2–5 words, imperative voice ("Ship weekly", "Mobile-first", "SOC2 from day one", "Avoid custom billing").
- Tailor to the product's shape: B2B vs B2C, Mobile vs Web, AI-heavy vs simple CRUD, enterprise vs SMB, single-country vs global, subscription vs usage-based.
- Do NOT repeat anything already in the founder's existing rules.
- Banned words: delve, leverage, seamless, robust, world-class, cutting-edge, game-changer.

Return JSON only: { "tags": string[] }.`

  try {
    const result = await generate({
      // Sized to this route's own maxDuration. Without it the provider call
      // inherits a 300s default, which outlives the request on every route
      // allowed less than that: the request is killed mid-generation and the
      // failure surfaces as a stuck run rather than a timeout anyone can act on.
      timeoutMs: 15000,
      provider: "openai",
      model: MODELS.openai.cheap,
      temperature: 0.4,
      maxTokens: 250,
      systemPrompt,
      userPrompt: `Project: ${project.name}\n\nSignal:\n${JSON.stringify(signal, null, 2)}`,
      jsonMode: true,
    })
    const parsed = safeParseJSON(result.content) as any
    const tags: string[] = Array.isArray(parsed?.tags)
      ? parsed.tags.filter((t: any) => typeof t === "string" && t.length > 1 && t.length < 40).slice(0, 8)
      : []
    let balance: number | undefined
    try {
      const c = await charge({
        workspaceId: project.workspaceId,
        action: "idea.suggest-tags",
        projectId: project.id,
        userId,
      })
      balance = c.balanceAfter
    } catch { /* ignore */ }
    return NextResponse.json({ tags: tags.length ? tags : DEFAULT_TAGS, balance })
  } catch {
    return NextResponse.json({ tags: DEFAULT_TAGS })
  }
}
