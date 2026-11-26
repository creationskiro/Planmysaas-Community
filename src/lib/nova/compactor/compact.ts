/**
 * Auto-compact (spec §7.2, P2.3).
 *
 * When a session crosses the token threshold, summarize all turns except
 * the most recent K into one synthetic "summary" turn (marked isSummary)
 * and flag the older turns as compacted=true (kept in DB for audit, hidden
 * from history loaders).
 *
 * Runs server-side AFTER each chat response (via Vercel `after()` from the
 * chat route) so the user never waits on the summarisation. Idempotent:
 * if there's already a recent summary turn AND no new "real" turns since,
 * the compactor exits early.
 */

import { db } from "@/lib/db"
import type { Prisma } from "@/generated/prisma/client"
import { generateText } from "ai"
import { anthropic } from "@ai-sdk/anthropic"
import { emitEvent } from "../events"
import { aiSdkTokens, recordUsage } from "@/lib/ai/usage"

// ─── Tuning constants ─────────────────────────────────────────────────

/**
 * Per-model context windows. Sonnet/Opus = 200k, Haiku = 200k. Compaction
 * triggers at 70% of the smallest reasonable budget so we leave headroom
 * for the long-running tool turns to land.
 */
const DEFAULT_CONTEXT_WINDOW = 200_000
const COMPACT_RATIO          = 0.7
const KEEP_RECENT_TURNS      = 5         // §7.2 — keep last 5 turns verbatim
const MIN_TURNS_TO_COMPACT   = 8         // don't bother compacting a 6-turn chat

// ─── Public API ───────────────────────────────────────────────────────

export interface CompactResult {
  ran:                boolean
  reason:             string
  sessionId:          string
  compactedCount?:    number
  summaryTurnId?:     string
  beforeTokens?:      number
  afterTokens?:       number
}

/**
 * Check whether the session needs compaction; if so, run it.
 *
 * `force=true` skips the threshold check (used by the /compact slash command).
 */
export async function maybeCompactSession(
  sessionId: string,
  opts: { force?: boolean } = {},
): Promise<CompactResult> {
  const session = await db.novaSession.findUnique({
    where: { id: sessionId },
    select: {
      id: true, projectId: true, totalTokens: true, status: true,
      systemPrompt: true,
    },
  })
  if (!session) return { ran: false, reason: "session-not-found", sessionId }

  if (session.status === "ended") {
    return { ran: false, reason: "session-ended", sessionId }
  }

  const threshold = Math.floor(DEFAULT_CONTEXT_WINDOW * COMPACT_RATIO)
  if (!opts.force && session.totalTokens < threshold) {
    return { ran: false, reason: "below-threshold", sessionId, beforeTokens: session.totalTokens }
  }

  // Load all non-compacted turns ordered oldest → newest.
  const turns = await db.novaTurn.findMany({
    where:   { sessionId, compacted: false },
    orderBy: { createdAt: "asc" },
    select:  { id: true, role: true, content: true, isSummary: true, createdAt: true },
  })

  if (turns.length < MIN_TURNS_TO_COMPACT) {
    return { ran: false, reason: "not-enough-turns", sessionId, beforeTokens: session.totalTokens }
  }

  // Split: keep the last KEEP_RECENT_TURNS verbatim, summarise everything before.
  const olderTurns  = turns.slice(0, turns.length - KEEP_RECENT_TURNS)
  if (olderTurns.length === 0) {
    return { ran: false, reason: "all-recent", sessionId, beforeTokens: session.totalTokens }
  }

  // Bail out if the only "older" turns are already a summary turn from a
  // previous compaction AND nothing new was added since.
  if (olderTurns.length === 1 && olderTurns[0].isSummary) {
    return { ran: false, reason: "already-summarised", sessionId, beforeTokens: session.totalTokens }
  }

  const summaryText = await summariseTurns(olderTurns)
  const olderIds    = olderTurns.map(t => t.id)

  // Single transaction: insert summary, flag the older turns, mark session.
  const result = await db.$transaction(async (tx) => {
    const summary = await tx.novaTurn.create({
      data: {
        sessionId,
        role:      "user",                                       // synthetic context-injection turn
        content:   { text: summaryText, _kind: "summary" } as Prisma.InputJsonValue,
        isSummary: true,
        compacted: false,
        modelUsed: "claude-haiku-4-5-20251001",
      },
      select: { id: true },
    })
    await tx.novaTurn.updateMany({
      where: { id: { in: olderIds } },
      data:  { compacted: true, compactedAt: new Date() },
    })
    return summary
  })

  // Best-effort: emit observability event. Don't block on it.
  void emitEvent({
    projectId: session.projectId,
    sessionId,
    type:      "nova.session.compacted",
    severity:  "info",
    payload: {
      compactedCount: olderIds.length,
      summaryTurnId:  result.id,
      keptRecent:     KEEP_RECENT_TURNS,
      forced:         opts.force === true,
    },
  })

  return {
    ran:            true,
    reason:         opts.force ? "forced" : "above-threshold",
    sessionId,
    compactedCount: olderIds.length,
    summaryTurnId:  result.id,
    beforeTokens:   session.totalTokens,
  }
}

// ─── Summariser ───────────────────────────────────────────────────────

/**
 * Produce a tight summary of the older portion of a chat. Cheap model
 * (Haiku) so the cost is negligible — the goal is just to preserve the
 * key facts / decisions / open questions.
 */
async function summariseTurns(
  turns: Array<{ role: string; content: Prisma.JsonValue; isSummary: boolean }>,
): Promise<string> {
  // Render turns into a compact transcript. Cap each turn at ~600 chars
  // so a noisy assistant turn doesn't blow the summariser's input budget.
  const lines: string[] = []
  for (const t of turns) {
    const text = extractText(t.content).slice(0, 600)
    if (!text) continue
    lines.push(`${t.role.toUpperCase()}: ${text}`)
  }

  const transcript = lines.join("\n").slice(0, 30_000) // hard cap on input

  const systemPrompt = [
    "You are a session-summary writer. Compress the chat below into:",
    "1. **Key facts** — concrete decisions or values established.",
    "2. **In-flight work** — what's currently being built or asked.",
    "3. **Open questions** — anything the user is waiting on or undecided.",
    "Be terse. Use bullet points. Skip pleasantries. Output plain markdown — no preamble.",
  ].join("\n")

  try {
    const out = await generateText({
      model:    anthropic("claude-haiku-4-5-20251001"),
      system:   systemPrompt,
      prompt:   `Transcript:\n\n${transcript}`,
      maxRetries: 1,
    })
    recordUsage({ provider: "anthropic", model: out.response?.modelId ?? "claude-haiku-4-5-20251001", purpose: "nova.compact", ...aiSdkTokens(out.totalUsage) })
    const text = (out.text ?? "").trim()
    if (text) return `[Summary of ${turns.length} earlier turns]\n\n${text}`
  } catch (e) {
    // Fall through to the deterministic fallback so compaction never blocks.
    void e
  }

  // Fallback — no model summary; keep a deterministic one-liner so we can
  // still mark older turns compacted without hallucinating content.
  return `[Summary of ${turns.length} earlier turns — model summariser unavailable; older turns preserved in DB but hidden from context.]`
}

function extractText(content: Prisma.JsonValue): string {
  if (typeof content === "string") return content
  if (content && typeof content === "object" && !Array.isArray(content)) {
    const obj = content as Record<string, unknown>
    if (typeof obj.text === "string") return obj.text
  }
  return ""
}
