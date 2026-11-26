import { NextRequest, NextResponse } from "next/server"
import { getUser } from "@/lib/auth"
import { startRun } from "@/lib/ai/usage-context"
import { billRunQuietly } from "@/lib/credits/ledger"
import { getActiveWorkspaceId } from "@/lib/actions/workspace"
import { generate } from "@/lib/ai/router"
import { rateLimit } from "@/lib/security"
import { buildProjectContext } from "@/lib/ai/project-context"
import { balanceGateOr402 } from "@/lib/credits/http"

/**
 * POST /api/ai/command
 *
 * Context-aware AI co-pilot. Injects full project data into the prompt
 * so Nova can answer detailed questions about the user's project.
 *
 * Body: { message: string, projectId?: string, conversationHistory?: { role: string, text: string }[] }
 */

const BASE_SYSTEM_PROMPT = `You are Nova — the AI co-pilot built into "Plan My SaaS", an AI-powered SaaS product architect platform.

You have DEEP KNOWLEDGE of the user's project. The full project context (idea, architecture, features, phases, research, technical design) is provided below. Use this data to give specific, accurate answers.

Your capabilities:
1. Answer detailed questions about the project (architecture, features, modules, phases, etc.)
2. Execute project actions (generate architecture, run research, etc.)
3. Navigate the user to specific pages
4. Give strategic advice based on the project's actual data

Available project actions (require a projectId):
- "run_research"              – Run market research and competitor analysis
- "run_analysis"              – Generate product definition / analysis
- "generate_architecture"     – Generate system architecture
- "generate_features"         – Generate feature specifications
- "generate_technical_design" – Generate technical design (DB models, APIs)
- "generate_phases"           – Generate development phase plan
- "generate_prompts"          – Generate AI prompt pack for Cursor/Claude
- "generate_all"              – Run the full pipeline end-to-end (autopilot)

General actions (no projectId needed):
- "navigate"    – Navigate to a page (returns href)
- "answer"      – Answer a question using project context or general knowledge

You MUST respond with valid JSON ONLY, no markdown:
{
  "intent": "<one of the action keys above>",
  "confidence": 0.0-1.0,
  "message": "<your detailed, helpful response. Use project data when answering questions. Be specific — mention actual module names, feature names, phase details, etc.>",
  "href": "<only for navigate intent>",
  "needsProject": true/false
}

Rules:
- When the user asks about their project, reference ACTUAL data from the context below
- If asked "what modules do I have?", list the actual modules from the architecture
- If asked about features, phases, or tech stack, use the real data
- If the user wants to generate something but no projectId, set needsProject: true
- Be encouraging, specific, and reference the project by name
- For general questions unrelated to the project, answer normally with intent "answer"`

const ACTION_ENDPOINTS: Record<string, string> = {
  run_research:              "research",
  run_analysis:              "analysis",
  generate_architecture:     "architecture",
  generate_features:         "features",
  generate_technical_design: "technical-design",
  generate_phases:           "phases",
  generate_prompts:          "prompts",
  generate_all:              "autopilot",
}

export async function POST(req: NextRequest) {
  // Rate limit: 20 AI requests per minute per IP
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0].trim() ?? "unknown"
  const rl = await rateLimit(ip, { limit: 20, windowMs: 60_000 })
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many requests. Please wait a moment before asking again." },
      { status: 429, headers: { "Retry-After": String(Math.ceil((rl.resetAt - Date.now()) / 1000)) } }
    )
  }

  const user = await getUser()
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  // One metered run, on the account the founder is working in.
  const workspaceId = await getActiveWorkspaceId()
  // Metered credits: no balance, no AI work (a no-op on fixed credits).
  const outOfCredits = await balanceGateOr402(workspaceId)
  if (outOfCredits) return outOfCredits
  startRun({ action: "ai.command", userId: user.userId, workspaceId })

  const body = await req.json().catch(() => ({}))
  const { message, projectId, conversationHistory } = body

  if (!message?.trim()) {
    return NextResponse.json({ error: "Message required" }, { status: 400 })
  }
  if (message.length > 2000) {
    return NextResponse.json({ error: "Message too long (max 2000 characters)" }, { status: 400 })
  }

  // ── Step 1: Build project context ────────────────────────────────────────
  let projectContext = ""
  if (projectId) {
    try {
      projectContext = await buildProjectContext(projectId, user.dbUser.id)
    } catch {
      projectContext = "Could not load project context."
    }
  }

  const systemPrompt = projectContext
    ? `${BASE_SYSTEM_PROMPT}\n\n--- PROJECT CONTEXT ---\n${projectContext}\n--- END CONTEXT ---`
    : `${BASE_SYSTEM_PROMPT}\n\nNo project is currently open. The user may ask general questions.`

  // ── Step 2: Build conversation history for multi-turn ────────────────────
  const historyMessages: { role: string; content: string }[] = []
  if (Array.isArray(conversationHistory)) {
    // Include last 10 messages for context (skip welcome message)
    const recent = conversationHistory
      .filter((m: any) => m.id !== "welcome")
      .slice(-10)
    for (const msg of recent) {
      historyMessages.push({
        role: msg.role === "user" ? "user" : "assistant",
        content: msg.text,
      })
    }
  }

  // ── Step 3: Classify intent with full context ────────────────────────────
  let intentResult: {
    intent: string
    confidence: number
    message: string
    href?: string
    needsProject?: boolean
  }

  try {
    // Build the user prompt with conversation history
    const conversationContext = historyMessages.length > 0
      ? `\nRecent conversation:\n${historyMessages.map(m => `${m.role}: ${m.content}`).join("\n")}\n\n`
      : ""

    const aiResult = await generate({
      systemPrompt,
      userPrompt: `${conversationContext}User message: "${message}"\nCurrent project ID: ${projectId ?? "none"}`,
      temperature: 0.3,
      maxTokens: 1500,
    })

    intentResult = JSON.parse(aiResult.content)
    // Metered credits: bill the reading of the command (a no-op on fixed credits).
    if (workspaceId) await billRunQuietly({ workspaceId, action: "ai.command", userId: user.userId })
  } catch {
    return NextResponse.json({
      intent: "answer",
      message: "I had trouble understanding that. Could you rephrase? For example: 'what modules does my project have?' or 'generate architecture'.",
      executed: false,
    })
  }

  // ── Step 4: If it's a project action, execute it ─────────────────────────
  const endpoint = ACTION_ENDPOINTS[intentResult.intent]

  if (endpoint && projectId) {
    // Loopback, not the public origin — a Coolify container can't fetch its own
    // public URL (hairpin/DNS/SSL → "fetch failed"). Same fix as the autopilot.
    const baseUrl = `http://127.0.0.1:${process.env.PORT || 3000}`
    const actionUrl = `${baseUrl}/api/projects/${projectId}/${endpoint}`

    // Fire the action but don't wait for completion (generation is async)
    fetch(actionUrl, {
      method: "POST",
      headers: {
        "Cookie": req.headers.get("cookie") ?? "",
        "Content-Type": "application/json",
      },
    }).catch(() => {}) // fire-and-forget

    return NextResponse.json({
      intent: intentResult.intent,
      message: intentResult.message,
      executed: true,
      projectId,
      endpoint,
    })
  }

  // ── Step 5: Navigate intent ──────────────────────────────────────────────
  if (intentResult.intent === "navigate" && intentResult.href) {
    return NextResponse.json({
      intent: "navigate",
      message: intentResult.message,
      href: intentResult.href,
      executed: false,
    })
  }

  // ── Step 6: Needs project context ────────────────────────────────────────
  if (intentResult.needsProject && !projectId) {
    return NextResponse.json({
      intent: intentResult.intent,
      message: intentResult.message + " Please open a project first, then I can run this for you.",
      executed: false,
      needsProject: true,
    })
  }

  // ── Step 7: General / context-aware answer ───────────────────────────────
  return NextResponse.json({
    intent: "answer",
    message: intentResult.message,
    executed: false,
  })
}
