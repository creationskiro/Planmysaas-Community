// ───────────────────────────────────────────────────────────────────────────
import { MODELS } from "@/lib/ai/models"
// POST /api/projects/[id]/idea/improve
//
// Takes a single field from the Idea form and rewrites it for clarity,
// specificity, and professionalism — without changing the user's intent.
//
// Body: { field: string, value: string, context?: Partial<Idea> }
// Returns: { improved: string, notes?: string }
//
// Uses a small/cheap model because this runs as an inline per-field tool —
// not the full pipeline. Designed to feel instant (<3s on average).
// ───────────────────────────────────────────────────────────────────────────

import { NextRequest, NextResponse } from "next/server"
import { verifyProjectOwnership, requireProjectCapability } from "@/lib/project-guard"
import { generate } from "@/lib/ai/router"
import { charge, CreditError } from "@/lib/credits/ledger"
import { preflightOr402 } from "@/lib/credits/http"
import { startRun } from "@/lib/ai/usage-context"

export const maxDuration = 30

// Per-field guidance so the rewrite has the right shape. Keep prompts tight.
const FIELD_GUIDANCE: Record<string, { role: string; rules: string[]; target: string }> = {
  oneLineSummary: {
    role: "Write a single crisp sentence (15–25 words) that captures what the product does, for whom, and the unique angle.",
    rules: [
      "Active voice. Present tense.",
      "Lead with the user or the outcome, not the tech.",
      "No marketing fluff (‘revolutionize’, ‘disrupt’, ‘seamless’).",
      "If the input names a specific audience, keep it.",
    ],
    target: "One sentence, 15–25 words.",
  },
  problemStatement: {
    role: "Rewrite as a concrete, evidence-rich problem statement a senior PM would accept.",
    rules: [
      "Name the audience and what they do today.",
      "State the friction or cost specifically (time lost, money wasted, error rate).",
      "Finish with why the current workaround fails.",
      "3–5 sentences, no bullet points.",
    ],
    target: "3–5 tight sentences (~80–150 words).",
  },
  targetAudience: {
    role: "Turn a vague audience tag into a specific ICP (ideal customer profile).",
    rules: [
      "Name role / company size / maturity stage when possible.",
      "Avoid ‘everyone’ or ‘small businesses’ — get specific.",
      "One line. No bullets.",
    ],
    target: "One sentence, <= 25 words.",
  },
  businessModel: {
    role: "Rewrite the business model as a clear one-liner a VC would understand.",
    rules: [
      "Name the pricing shape (per user / per workspace / transaction / subscription / one-time).",
      "Include price bracket if inferred from input.",
      "Note trial or free tier only if it was mentioned.",
      "One line.",
    ],
    target: "One sentence, <= 25 words.",
  },
  keyFeaturesText: {
    role: "Rewrite the feature list as 5–10 sharp, newline-separated items.",
    rules: [
      "One feature per line (no bullets, no dashes).",
      "Each feature is a noun phrase of 3–7 words.",
      "No duplicates. No generic items (‘dashboard’ on its own is weak — say what the dashboard does).",
      "Order by perceived importance.",
    ],
    target: "5–10 lines, plain text, newline-separated.",
  },
  founderRules: {
    role: "Rewrite the founder constraints as a tight, imperative-voice list.",
    rules: [
      "One rule per line (no bullets, no numbers).",
      "Imperative tone (‘Ship lean v1’, ‘Avoid X in phase 1’, ‘Prioritise Y’).",
      "Preserve every constraint the founder wrote.",
      "Group into: priorities, non-goals, style.",
    ],
    target: "5–10 newline-separated imperative rules.",
  },
  productGoal: {
    role: "Rewrite the product goal as a concrete, measurable sentence.",
    rules: [
      "Include a number when one is implied (users, revenue, %).",
      "Name the timeframe if implied.",
      "Single sentence.",
    ],
    target: "One sentence.",
  },
  mainUserAction: {
    role: "Rewrite the main user action as a single verb phrase.",
    rules: [
      "Start with a verb.",
      "Keep it under 6 words.",
      "Match the actual core value exchange.",
    ],
    target: "A short verb phrase.",
  },
  constraints: {
    role: "Rewrite constraints as a concise, factual list of real-world limits.",
    rules: [
      "One constraint per line.",
      "Include time, money, team, or skill limits only if mentioned or obviously implied.",
      "Don't invent new constraints.",
    ],
    target: "3–6 lines, plain text.",
  },
  designDirection: {
    role: "Rewrite the design direction as a short, evocative style brief.",
    rules: [
      "Use 3–6 adjectives + 1 short supporting phrase.",
      "Name a reference product or aesthetic if implied.",
      "One short paragraph.",
    ],
    target: "One short paragraph (<= 40 words).",
  },
  userRoles: {
    role: "Rewrite the roles list as clean comma-separated names with 1-line descriptions.",
    rules: [
      "Format: ‘Role — short description’ on each line.",
      "Include any roles the founder listed; don’t drop them.",
      "Order by importance (primary user first, admins later).",
    ],
    target: "Newline-separated lines, format ‘Role — description’.",
  },
  integrations: {
    role: "Rewrite integrations as a clean list of specific third-party services.",
    rules: [
      "One integration per line. Include the product name (‘Stripe’, not ‘payments’).",
      "Drop duplicates or generic placeholders.",
    ],
    target: "Newline-separated, one integration per line.",
  },
  competitors: {
    role: "Rewrite the competitor list as concrete product names with a short note each.",
    rules: [
      "Format: ‘Name — short reason it’s a competitor’.",
      "Don’t invent competitors; preserve everything the founder mentioned.",
    ],
    target: "Newline-separated lines, format ‘Name — reason’.",
  },
  existingAssets: {
    role: "Rewrite existing assets as a clean, specific list.",
    rules: [
      "One asset per line.",
      "If an asset has a URL or platform, keep it.",
    ],
    target: "Newline-separated list.",
  },
  successCriteria: {
    role: "Rewrite success criteria as measurable milestones.",
    rules: [
      "Each line is a single measurable milestone (‘1,000 signups in month 1’).",
      "Prefer numbers + timeframes.",
    ],
    target: "3–6 measurable lines.",
  },
  antiGoals: {
    role: "Rewrite anti-goals as concrete ‘we are NOT building’ statements.",
    rules: [
      "One line per anti-goal.",
      "Start each with ‘Not’ or ‘Avoid’.",
      "Preserve every anti-goal the founder wrote.",
    ],
    target: "3–6 lines.",
  },
  notes: {
    role: "Tighten miscellaneous notes into clean, readable bullets.",
    rules: [
      "Preserve everything the founder wrote.",
      "Split into short bullet-style lines.",
      "Remove only filler and repetition.",
    ],
    target: "Newline-separated lines.",
  },
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const guard = await requireProjectCapability(params, "canRunAI")
  if (guard instanceof NextResponse) return guard
  const { project, userId } = guard as any

  const body = await req.json().catch(() => ({}))
  const field = typeof body.field === "string" ? body.field : ""
  const value = typeof body.value === "string" ? body.value : ""
  const context = typeof body.context === "object" && body.context ? body.context : {}

  if (!field || !FIELD_GUIDANCE[field]) {
    return NextResponse.json({ error: "Unsupported field" }, { status: 400 })
  }
  if (!value.trim()) {
    return NextResponse.json({ error: "Nothing to improve — add some text first." }, { status: 400 })
  }

  const block = await preflightOr402({ workspaceId: project.workspaceId, action: "idea.improve", projectId: project.id })
  if (block) return block

  // One metered run: this request's model calls and its charge share an id.
  startRun({ action: "idea.improve", workspaceId: project.workspaceId, userId, projectId: project.id })

  const guide = FIELD_GUIDANCE[field]

  // Build a short context block from other filled idea fields so the rewrite
  // stays coherent with the rest of the form.
  const contextLines: string[] = []
  if (context.oneLineSummary && field !== "oneLineSummary") contextLines.push(`One-line: ${context.oneLineSummary}`)
  if (context.problemStatement && field !== "problemStatement") contextLines.push(`Problem: ${String(context.problemStatement).slice(0, 300)}`)
  if (context.targetAudience && field !== "targetAudience") contextLines.push(`Audience: ${context.targetAudience}`)
  if (context.businessModel && field !== "businessModel") contextLines.push(`Business model: ${context.businessModel}`)
  const contextBlock = contextLines.length
    ? `\n\nSURROUNDING CONTEXT (use for coherence, do not restate):\n${contextLines.join("\n")}`
    : ""

  const systemPrompt = `You are a senior product editor refining a single field of a SaaS project brief. ${guide.role}

Strict rules:
${guide.rules.map(r => `- ${r}`).join("\n")}

Target shape: ${guide.target}

Banned phrases (rewrite to avoid): delve, leverage, seamless, robust, cutting-edge, game-changer, unlock the power of, harness, elevate, empower, revolutionize, world-class, industry-leading, paradigm shift.

Preserve the founder's original intent. If the input is already strong, return it mostly unchanged. Return only the rewritten value — no quotes, no preface, no explanation.`

  const userPrompt = `Field: ${field}
Original value:
"""
${value.trim()}
"""${contextBlock}

Rewrite it.`

  try {
    const result = await generate({
      // Sized to this route's own maxDuration. Without it the provider call
      // inherits a 300s default, which outlives the request on every route
      // allowed less than that: the request is killed mid-generation and the
      // failure surfaces as a stuck run rather than a timeout anyone can act on.
      timeoutMs: 20000,
      provider: "openai",
      model: MODELS.openai.cheap,
      temperature: 0.3,
      maxTokens: 600,
      systemPrompt,
      userPrompt,
    })
    const improved = result.content.trim().replace(/^"+|"+$/g, "")
    // Charge credits only after a successful generation — this way a
    // network/model failure doesn't debit the user.
    let balance: number | undefined
    try {
      const c = await charge({
        workspaceId: project.workspaceId,
        action: "idea.improve",
        projectId: project.id,
        userId,
        note: `Improve field: ${field}`,
      })
      balance = c.balanceAfter
    } catch (e) {
      // If the user hit 0 mid-call, we still return the improved value but
      // surface the balance state so the UI can nudge them to upgrade.
      if (e instanceof CreditError) balance = e.balance
    }
    return NextResponse.json({ improved, balance })
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message ?? "AI improve failed — try again." },
      { status: 500 },
    )
  }
}
