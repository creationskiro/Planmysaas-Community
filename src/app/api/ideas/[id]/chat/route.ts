/**
 * POST /api/ideas/[id]/chat
 * ───────────────────────────────────────────────────────────────────────────
 * Report-level "discuss" — the founder asks questions about THIS validation
 * report and gets answers grounded in the report's own data (verdict + every
 * completed section). The credit-charged section-level "improve" path is
 * separate (run-v2 { reRunSections: [{ key, feedback }] }); this endpoint is
 * read-only Q&A, so it's rate-limited rather than credit-charged.
 *
 * Non-streaming (mirrors /api/ai/project-chat): one request → one answer. Uses
 * the shared AI router so provider failover + ops alerting come for free.
 */

import { NextRequest, NextResponse } from "next/server"
import { getSessionPayload } from "@/lib/jwt"
import { startRun } from "@/lib/ai/usage-context"
import { billRunQuietly } from "@/lib/credits/ledger"
import { db } from "@/lib/db"
import { rateLimit } from "@/lib/security"
import { generate } from "@/lib/ai/router"
import { balanceGateOr402 } from "@/lib/credits/http"

export const runtime = "nodejs"
export const maxDuration = 60

// Per-section context cap — keeps the grounding prompt bounded regardless of
// how large a section's narrative is.
const PER_SECTION_CHARS = 1200
const MAX_HISTORY_TURNS = 8

interface ChatMessage { role: "user" | "assistant"; content: string }

function humanizeKey(key: string): string {
  return key.replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase())
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params

  const payload = await getSessionPayload()
  if (!payload?.sub) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  const userId = payload.sub

  // Generous per-user rate limit — bounds AI cost without getting in the way.
  const rl = await rateLimit(`ideas:chat:${userId}`, { limit: 20, windowMs: 60_000 })
  if (!rl.allowed) {
    return NextResponse.json({ error: "You're sending messages too fast — wait a moment and try again." }, { status: 429 })
  }

  let body: { messages?: ChatMessage[] } = {}
  try { body = await req.json() } catch { /* handled below */ }
  const messages = Array.isArray(body.messages) ? body.messages : []
  const lastUser = [...messages].reverse().find((m) => m.role === "user")
  if (!lastUser || typeof lastUser.content !== "string" || lastUser.content.trim().length === 0) {
    return NextResponse.json({ error: "A question is required." }, { status: 400 })
  }

  // Load the idea + its completed sections, workspace-gated to the owner/member.
  const idea = await db.idea.findFirst({
    where: {
      id, deletedAt: null,
      workspace: { deletedAt: null, OR: [{ ownerId: userId }, { members: { some: { userId } } }] },
    },
    select: {
      id: true, workspaceId: true, rawInput: true, verdict: true, verdictScore: true, verdictBlurb: true,
      sections: {
        where: { status: "complete" },
        orderBy: [{ phase: "asc" }, { sectionKey: "asc" }],
        select: { sectionKey: true, rawText: true, content: true, qualityScore: true },
      },
    },
  })
  if (!idea) return NextResponse.json({ error: "Idea not found" }, { status: 404 })
  if (idea.sections.length === 0) {
    return NextResponse.json({ error: "This report hasn't been generated yet — run the validation first." }, { status: 409 })
  }

  // Metered credits: no balance, no AI work (a no-op on fixed credits).
  const outOfCredits = await balanceGateOr402(idea.workspaceId)
  if (outOfCredits) return outOfCredits
  startRun({ action: "idea.chat", workspaceId: idea.workspaceId, userId, ideaId: idea.id })

  // ── Assemble grounding context from the report ──────────────────────────
  const sectionBlocks = idea.sections.map((s) => {
    let text = s.rawText?.trim() ?? ""
    if (!text && s.content) {
      try { text = JSON.stringify(s.content) } catch { text = "" }
    }
    if (text.length > PER_SECTION_CHARS) text = text.slice(0, PER_SECTION_CHARS) + " …"
    return `## ${humanizeKey(s.sectionKey)}\n${text || "(no narrative)"}`
  })

  const verdictLine = idea.verdict
    ? `VERDICT: ${idea.verdict}${typeof idea.verdictScore === "number" ? ` (${idea.verdictScore}/100)` : ""}${idea.verdictBlurb ? ` — ${idea.verdictBlurb}` : ""}`
    : "VERDICT: not available"

  const systemPrompt = [
    `You are a sharp, honest startup-validation advisor. The founder is asking questions about THEIR validation report for this idea. Answer ONLY from the report data below — it is the ground truth. If the report doesn't cover something, say so plainly and suggest which section could be refined to answer it.`,
    ``,
    `Rules:`,
    `- Be concise and direct. Short paragraphs or tight bullet points. No filler, no restating the question.`,
    `- Be honest, including about weaknesses — you are an advisor, not a cheerleader.`,
    `- Ground every claim in the report. Reference section names when useful.`,
    `- If asked to change or improve a section, explain that they can open that section and use "Refine this section" to regenerate it with their instruction.`,
    `- Plain, easy English. Explain jargon in a few words.`,
    ``,
    `─── THE IDEA ───`,
    idea.rawInput.slice(0, 1500),
    ``,
    `─── ${verdictLine} ───`,
    ``,
    `─── REPORT SECTIONS ───`,
    sectionBlocks.join("\n\n"),
  ].join("\n")

  // Flatten recent conversation into the user prompt (router.generate is
  // single-turn). Keep the last few turns for coherence.
  const history = messages.slice(-MAX_HISTORY_TURNS)
  const transcript = history
    .map((m) => `${m.role === "user" ? "Founder" : "Advisor"}: ${String(m.content).slice(0, 4000)}`)
    .join("\n\n")
  const userPrompt = `${transcript}\n\nAdvisor:`

  try {
    const result = await generate({
      // Sized to this route's own maxDuration. Without it the provider call
      // inherits a 300s default, which outlives the request on every route
      // allowed less than that: the request is killed mid-generation and the
      // failure surfaces as a stuck run rather than a timeout anyone can act on.
      timeoutMs: 50000,
      systemPrompt,
      userPrompt,
      temperature: 0.4,
      maxTokens: 1000,
      reasoningEffort: "low",
    })
    const message = result.content.trim()
    if (!message) {
      return NextResponse.json({ error: "The advisor had nothing to say — try rephrasing." }, { status: 502 })
    }
    // Metered credits: bill the answer (a no-op on fixed credits).
    await billRunQuietly({ workspaceId: idea.workspaceId, action: "idea.chat", userId })
    return NextResponse.json({ message })
  } catch (err) {
    console.error(`[ideas/chat] ${id} generate failed:`, (err as Error)?.message)
    return NextResponse.json({ error: "The advisor is temporarily unavailable. Please try again." }, { status: 503 })
  }
}
