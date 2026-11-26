import { NextRequest, NextResponse } from "next/server"
import { db } from "@/lib/db"
import { verifyProjectOwnership } from "@/lib/project-guard"
import { generate } from "@/lib/ai/router"
import { preflightOr402, chargeAndReturn } from "@/lib/credits/http"
import { startRun } from "@/lib/ai/usage-context"
import { rateLimit } from "@/lib/security"

export const maxDuration = 60

type ChatMessage = { role: "user" | "assistant"; content: string }

/**
 * Conversational AI improve endpoint.
 *
 * Request body:
 *   - messages: ChatMessage[]  (prior conversation)
 *   - businessDetails?: string (extra context the user wants AI to incorporate)
 *   - apply?: boolean          (when true, AI returns ONLY the new section content, and we persist it)
 *
 * Response:
 *   - { reply: string, applied?: boolean, newContent?: string }
 */
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string; sectionId: string }> }
) {
  const { id, sectionId } = await params
  const guard = await verifyProjectOwnership(Promise.resolve({ id }))
  if (guard instanceof NextResponse) return guard
  if (!guard.canRunAI) {
    return NextResponse.json({ error: "Your role does not permit running AI generation actions." }, { status: 403 })
  }
  const { project, userId } = guard as any

  const section = await db.documentSection.findUnique({
    where: { id: sectionId },
    include: {
      document: { select: { id: true, projectId: true, title: true, type: true } },
    },
  })
  if (!section || section.document.projectId !== project.id) {
    return NextResponse.json({ error: "Section not found" }, { status: 404 })
  }

  const body = await req.json().catch(() => ({}))
  // security audit 2026-10-14: bound the prompt size (cost / prompt-stuffing)
  // and rate-limit the paid AI call per user.
  const rl = await rateLimit(`doc-chat:${userId}`, { limit: 20, windowMs: 60_000 })
  if (!rl.allowed) return NextResponse.json({ error: "Too many requests - slow down." }, { status: 429 })

  const rawMessages: unknown[] = Array.isArray(body.messages) ? body.messages : []
  if (rawMessages.length > 30) {
    return NextResponse.json({ error: "Too many messages (max 30)" }, { status: 400 })
  }
  const messages: ChatMessage[] = []
  for (const m of rawMessages as any[]) {
    if (!m || typeof m.content !== "string" || m.content.length > 4000 || (m.role !== "user" && m.role !== "assistant")) {
      return NextResponse.json({ error: "Invalid message (role user|assistant, content max 4000 chars)" }, { status: 400 })
    }
    messages.push({ role: m.role, content: m.content })
  }
  if (body.businessDetails != null && (typeof body.businessDetails !== "string" || body.businessDetails.length > 4000)) {
    return NextResponse.json({ error: "businessDetails must be a string up to 4000 characters" }, { status: 400 })
  }
  const businessDetails: string = typeof body.businessDetails === "string" ? body.businessDetails : ""
  const apply: boolean = !!body.apply

  if (!messages.length) {
    return NextResponse.json({ error: "messages required" }, { status: 400 })
  }

  const block = await preflightOr402({ workspaceId: project.workspaceId, action: "documentation.doc-chat", projectId: project.id })
  if (block) return block

  // One metered run: this request's model calls and its charge share an id.
  startRun({ action: "documentation.doc-chat", workspaceId: project.workspaceId, userId, projectId: project.id })

  const systemPrompt = apply
    ? [
        "You are Nova, an expert technical writer. You are rewriting a section of a project document based on a conversation with the user.",
        "Return ONLY the final, improved section content in plain text/markdown. No preamble, no explanations, no code fences — just the section body.",
        "Preserve useful structure (headings, bullet lists, tables) from the original where appropriate.",
        "Incorporate any business details the user shared. Keep the tone professional and concise.",
      ].join("\n")
    : [
        "You are Nova, an expert technical writer helping the user improve a section of a project document.",
        "Have a normal conversation: answer questions, suggest improvements, or ask the user for specifics when needed.",
        "Do NOT output the full rewritten section in this mode — that happens only when the user explicitly asks to apply changes.",
      ].join("\n")

  const context = [
    `Project: ${project.name}`,
    `Document: ${section.document.title} (type: ${section.document.type})`,
    `Section title: ${section.title}`,
    "",
    "---- Current section content ----",
    section.content || "(empty)",
    "---- End of section ----",
    businessDetails ? `\nBusiness details the user provided:\n${businessDetails}` : "",
  ]
    .filter(Boolean)
    .join("\n")

  const convo = messages
    .slice(-20)
    .map(m => `${m.role === "user" ? "User" : "Nova"}: ${m.content}`)
    .join("\n\n")

  const userPrompt = apply
    ? `${context}\n\nConversation so far:\n${convo}\n\nNow output the full improved section content.`
    : `${context}\n\nConversation so far:\n${convo}\n\nRespond as Nova.`

  const result = await generate({
      // Sized to this route's own maxDuration. Without it the provider call
      // inherits a 300s default, which outlives the request on every route
      // allowed less than that: the request is killed mid-generation and the
      // failure surfaces as a stuck run rather than a timeout anyone can act on.
      timeoutMs: 50000,
    provider: "openai",
    systemPrompt,
    userPrompt,
    temperature: apply ? 0.4 : 0.6,
    maxTokens: 2000,
  })

  const balance = await chargeAndReturn({ workspaceId: project.workspaceId, action: "documentation.doc-chat", projectId: project.id, userId })

  if (apply) {
    const newContent = result.content.trim()
    await db.documentSection.update({
      where: { id: sectionId },
      data: { content: newContent },
    })
    return NextResponse.json({ reply: "Section updated.", applied: true, newContent, balance })
  }

  return NextResponse.json({ reply: result.content, applied: false, balance })
}
