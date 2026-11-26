/**
 * NovaLesson — self-learning loop (spec §20).
 *
 * MetaClaw pattern: extract lessons from session signals, inject top-K
 * into future sessions' system prompt. Lessons compound — the more
 * sessions run, the better Nova adapts to this user / workspace.
 *
 * v0 surface (this commit):
 *   - writeLesson()        — insert a NovaLesson row
 *   - readTopK()           — fetch the most relevant lessons for a context
 *   - updateConfidence()   — bump validated/negated counters
 *   - renderLessonBlock()  — markdown block for system-prompt injection
 *
 * Triggers wired in #7.3:
 *   - User rejects a pending change with a reason → lesson kind:negative_outcome.
 *
 * Future triggers (later commits):
 *   - User accepts pending change after critic review → positive_outcome.
 *   - Sub-agent (Critic) emits high-severity flag → quality_gap.
 *   - Tool fails Zod validation 2+ times in a session → tool_friction.
 *   - Cost overrun (session > budget) → cost_friction.
 */

import { db } from "@/lib/db"
import { emitEvent } from "../events"

export type LessonKind =
  | "negative_outcome"
  | "positive_outcome"
  | "tool_friction"
  | "quality_gap"
  | "regression"
  | "cost_friction"

// ─── Write ────────────────────────────────────────────────────────────

export interface WriteLessonInput {
  workspaceId:    string
  projectId?:     string         // null = workspace-wide
  userId?:        string
  agentId?:       string         // "nova" | "subagent.architect" | ...
  toolName?:      string
  stageContext?:  string         // "architecture" | "features" | ...
  kind:           LessonKind
  observation:    string         // what happened
  recommendation: string         // what to do about it
  confidence?:    number         // 0-1, default 0.5
  sourceSessionId?: string
  sourceTurnId?:    string
  ttlDays?:       number         // default 30 (MetaClaw time-decay)
}

export async function writeLesson(input: WriteLessonInput): Promise<{ id: string } | null> {
  const expiresAt = new Date(Date.now() + (input.ttlDays ?? 30) * 86_400_000)
  try {
    const row = await db.novaLesson.create({
      data: {
        workspaceId:     input.workspaceId,
        projectId:       input.projectId  ?? null,
        userId:          input.userId     ?? null,
        agentId:         input.agentId    ?? null,
        toolName:        input.toolName   ?? null,
        stageContext:    input.stageContext ?? null,
        kind:            input.kind,
        observation:     input.observation.slice(0, 4000),
        recommendation:  input.recommendation.slice(0, 4000),
        confidence:      Math.min(1, Math.max(0, input.confidence ?? 0.5)),
        sourceSessionId: input.sourceSessionId ?? null,
        sourceTurnId:    input.sourceTurnId    ?? null,
        expiresAt,
      },
      select: { id: true },
    })
    if (input.projectId) {
      void emitEvent({
        projectId: input.projectId,
        type:      "nova.lesson.captured",
        severity:  input.kind === "negative_outcome" || input.kind === "regression" || input.kind === "quality_gap" ? "warning" : "info",
        payload:   {
          lessonId:    row.id,
          kind:        input.kind,
          observation: input.observation.slice(0, 200),
          confidence:  input.confidence ?? 0.5,
          ...(input.toolName     ? { toolName: input.toolName } : {}),
          ...(input.stageContext ? { stageContext: input.stageContext } : {}),
        },
        sessionId: input.sourceSessionId,
      })
    }
    return row
  } catch (e) {
    console.error("[nova/lessons] writeLesson failed:", (e as Error).message)
    return null
  }
}

// ─── Read top-K ───────────────────────────────────────────────────────

export interface ReadTopKArgs {
  workspaceId:   string
  projectId?:    string
  toolName?:     string
  stageContext?: string
  limit?:        number    // default 5 (spec §20.6)
}

interface LessonRow {
  id:             string
  kind:           string
  observation:    string
  recommendation: string
  confidence:     number
  timesValidated: number
  timesNegated:   number
  toolName:       string | null
  stageContext:   string | null
  createdAt:      Date
}

/**
 * Returns the top lessons for a context, ranked by validated-confidence.
 * Filters by:
 *   - workspaceId match
 *   - projectId either matches OR is null (workspace-wide)
 *   - not expired
 *   - optionally toolName + stageContext for tool/stage-specific lessons
 *
 * Ranking: confidence × max(1, timesValidated) / max(1, timesNegated).
 * The Postgres ORDER BY is by `confidence` (clamped 0-1) then by
 * recency — full ranking is computed in JS post-fetch since Postgres
 * window functions for our use are overkill at this scale.
 */
export async function readTopK(args: ReadTopKArgs): Promise<LessonRow[]> {
  const limit = args.limit ?? 5
  const candidatePool = limit * 5  // overfetch then post-rank

  try {
    const rows = await db.novaLesson.findMany({
      where: {
        AND: [
          { workspaceId: args.workspaceId },
          { OR: [
              { projectId: null },
              ...(args.projectId ? [{ projectId: args.projectId }] : []),
          ]},
          { OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }] },
          ...(args.toolName     ? [{ toolName: args.toolName }] : []),
          ...(args.stageContext ? [{ stageContext: args.stageContext }] : []),
        ],
      },
      orderBy: [
        { confidence:  "desc" },
        { lastAppliedAt: { sort: "desc", nulls: "last" } },
        { createdAt:   "desc" },
      ],
      take: candidatePool,
      select: {
        id: true, kind: true, observation: true, recommendation: true,
        confidence: true, timesValidated: true, timesNegated: true,
        toolName: true, stageContext: true, createdAt: true,
      },
    })

    // Post-rank with the validated/negated weighting.
    const ranked = rows
      .map(r => ({
        row: r,
        score: r.confidence
          * Math.max(1, r.timesValidated)
          / Math.max(1, r.timesNegated || 1),
      }))
      .sort((a, b) => b.score - a.score)
      .slice(0, limit)
      .map(x => x.row)

    return ranked
  } catch (e) {
    console.error("[nova/lessons] readTopK failed:", (e as Error).message)
    return []
  }
}

// ─── Confidence updates (idempotent-ish — counters always advance) ───

export async function recordValidated(lessonId: string): Promise<void> {
  try {
    await db.novaLesson.update({
      where: { id: lessonId },
      data: {
        timesApplied:   { increment: 1 },
        timesValidated: { increment: 1 },
        confidence:     { increment: 0.05 },
        lastAppliedAt:  new Date(),
      },
    })
    // Clamp confidence 0..1 — Prisma can't do that in a single op.
    const cur = await db.novaLesson.findUnique({ where: { id: lessonId }, select: { confidence: true } })
    if (cur && cur.confidence > 1) {
      await db.novaLesson.update({ where: { id: lessonId }, data: { confidence: 1 } })
    }
  } catch (e) {
    console.error("[nova/lessons] recordValidated failed:", (e as Error).message)
  }
}

export async function recordNegated(lessonId: string): Promise<void> {
  try {
    await db.novaLesson.update({
      where: { id: lessonId },
      data: {
        timesApplied:  { increment: 1 },
        timesNegated:  { increment: 1 },
        confidence:    { increment: -0.1 },
        lastAppliedAt: new Date(),
      },
    })
    // Auto-soft-delete if confidence dropped below 0.2 after 3+ negations.
    const cur = await db.novaLesson.findUnique({
      where: { id: lessonId },
      select: { confidence: true, timesNegated: true },
    })
    if (cur) {
      if (cur.confidence < 0) {
        await db.novaLesson.update({ where: { id: lessonId }, data: { confidence: 0 } })
      }
      if (cur.confidence < 0.2 && cur.timesNegated >= 3) {
        await db.novaLesson.update({ where: { id: lessonId }, data: { expiresAt: new Date() } })
      }
    }
  } catch (e) {
    console.error("[nova/lessons] recordNegated failed:", (e as Error).message)
  }
}

// ─── Render block for system prompt ───────────────────────────────────

/**
 * Markdown block to inject into the system prompt. Empty string when no
 * lessons — caller can concat without conditional gymnastics.
 *
 * Format optimized for the model: short, scannable, kind-tagged so the
 * model can weight conflicting lessons (positive vs. negative on the
 * same topic).
 */
export function renderLessonBlock(rows: LessonRow[]): string {
  if (rows.length === 0) return ""
  const lines = [
    "",
    "LESSONS LEARNED (extracted from past sessions — apply unless contradicted by current context):",
  ]
  for (const r of rows) {
    const tag = r.kind.replace(/_/g, " ")
    // Tighter cap than memory (250 chars vs 280) — prompt budget matters.
    const obs = r.observation.length > 200 ? r.observation.slice(0, 200) + "…" : r.observation
    const rec = r.recommendation.length > 200 ? r.recommendation.slice(0, 200) + "…" : r.recommendation
    lines.push(`- [${tag}] ${obs} → ${rec}`)
  }
  return lines.join("\n") + "\n"
}
