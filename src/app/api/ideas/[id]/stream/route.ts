/**
 * GET /api/ideas/[id]/stream — Server-Sent Events stream of generation progress
 * ───────────────────────────────────────────────────────────────────────────
 * The UI subscribes via `new EventSource(this URL)`. We push events as the
 * orchestrator updates IdeaSection rows in the background:
 *
 *   event: section-update
 *   data: { sectionKey, status, phase, qualityScore, completedAt }
 *
 *   event: report-update
 *   data: { status, verdict, verdictScore, verdictBlurb }
 *
 *   event: report-done | report-failed
 *   data: { ... }
 *
 * Implementation: DB polling (every 1s) — works across serverless function
 * instances, no in-process pub/sub needed. The orchestrator runs in one
 * function via `after()`; this stream runs in another. Both share Postgres.
 *
 * Lifecycle:
 *   • Open: send a snapshot of current state immediately (no waiting).
 *   • Loop: poll every 1s, send only DELTAS (changes vs last poll).
 *   • Close: when idea reaches a terminal status (done / failed) OR client
 *           disconnects OR we've been streaming >20 min (safety cap).
 */

import { NextRequest } from "next/server"
import { db } from "@/lib/db"
import { getSessionPayload } from "@/lib/jwt"
import type { IdeaStatus } from "@/lib/idea-validation/types"

export const runtime = "nodejs"
// SSE connections are long-lived — give them headroom. Caps at Vercel Pro's
// 15-min function ceiling. Client auto-reconnects via EventSource if dropped.
export const maxDuration = 900

const POLL_INTERVAL_MS = 1_000
const MAX_STREAM_MS = 20 * 60 * 1_000

const TERMINAL_STATUSES = new Set<IdeaStatus>([
  "quick_done",
  "full_done",
  "upgrade_done",
  "promoted",
  "abandoned",
])

/**
 * Snapshot of a single section row — the granularity SSE events report at.
 * Keep this lightweight (no `content` field!) so events are tiny.
 *
 * Field name MUST match `SectionState.sectionKey` on the client (in
 * report-client.tsx). Previously this field was named `key` here but the
 * client reads `sectionKey` — leading to undefined Map keys, missing-key
 * React warnings, and a downstream `humanizeKey(undefined)` crash.
 */
interface SectionSnapshot {
  sectionKey: string
  phase: number
  tier: string
  status: string
  qualityScore: number | null
  startedAt: string | null
  completedAt: string | null
  errorMsg: string | null
  // MUST be carried through: the client REPLACES its section Map from this
  // payload, so omitting `stale` silently wiped the "inputs edited after this
  // ran" flag on every load — killing the whole Re-run-updated-sections
  // banner. (A customer's report: only Re-validate ever showed.)
  stale: boolean
}

interface IdeaSnapshot {
  status: IdeaStatus
  verdict: string | null
  verdictScore: number | null
  verdictBlurb: string | null
  roastText: string | null
}

/**
 * One round-trip to fetch current idea state + all sections. Cheap enough
 * to call every second.
 */
async function readSnapshot(ideaId: string): Promise<{
  idea: IdeaSnapshot
  sections: Map<string, SectionSnapshot>
} | null> {
  const idea = await db.idea.findUnique({
    where: { id: ideaId },
    select: {
      status: true,
      verdict: true,
      verdictScore: true,
      verdictBlurb: true,
      roastText: true,
      sections: {
        orderBy: [{ phase: "asc" }, { sectionKey: "asc" }],
        select: {
          sectionKey: true, phase: true, tier: true, status: true,
          qualityScore: true, startedAt: true, completedAt: true,
          errorMsg: true, stale: true,
        },
      },
    },
  })
  if (!idea) return null

  const sections = new Map<string, SectionSnapshot>()
  for (const s of idea.sections) {
    sections.set(s.sectionKey, {
      sectionKey: s.sectionKey,
      phase: s.phase,
      tier: s.tier,
      status: s.status,
      qualityScore: s.qualityScore,
      startedAt: s.startedAt?.toISOString() ?? null,
      completedAt: s.completedAt?.toISOString() ?? null,
      errorMsg: s.errorMsg,
      stale: s.stale === true,
    })
  }

  return {
    idea: {
      status: idea.status as IdeaStatus,
      verdict: idea.verdict,
      verdictScore: idea.verdictScore,
      verdictBlurb: idea.verdictBlurb,
      roastText: idea.roastText,
    },
    sections,
  }
}

/**
 * Compare two section snapshots for any user-visible field change.
 * Fields not in this list (e.g., qualityScore mutation alone) still trigger
 * a re-emit because UI shows them in the badge.
 */
function sectionChanged(a: SectionSnapshot, b: SectionSnapshot): boolean {
  return (
    a.status !== b.status ||
    a.qualityScore !== b.qualityScore ||
    a.completedAt !== b.completedAt ||
    a.errorMsg !== b.errorMsg ||
    a.stale !== b.stale
  )
}

function ideaChanged(a: IdeaSnapshot, b: IdeaSnapshot): boolean {
  return (
    a.status !== b.status ||
    a.verdict !== b.verdict ||
    a.verdictScore !== b.verdictScore ||
    a.verdictBlurb !== b.verdictBlurb ||
    a.roastText !== b.roastText
  )
}

export async function GET(
  req: NextRequest,
  ctx: { params: Promise<{ id: string }> },
) {
  const payload = await getSessionPayload()
  if (!payload?.sub) {
    return new Response("Unauthorized", { status: 401 })
  }
  if (payload.emailVerified === false) {
    return new Response("Email not verified", { status: 403 })
  }
  const userId = payload.sub
  const { id: ideaId } = await ctx.params

  // Workspace gate — same predicate as the rest of the API.
  const ok = await db.idea.findFirst({
    where: {
      id: ideaId,
      deletedAt: null,
      workspace: {
        deletedAt: null,
        OR: [
          { ownerId: userId },
          { members: { some: { userId } } },
        ],
      },
    },
    select: { id: true },
  })
  if (!ok) return new Response("Idea not found", { status: 404 })

  const startedAt = Date.now()
  const encoder = new TextEncoder()

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      // Helper — write a single SSE message.
      function emit(event: string, data: unknown) {
        try {
          const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`
          controller.enqueue(encoder.encode(payload))
        } catch {
          /* controller already closed (client disconnect) — no-op */
        }
      }

      // Periodic comment to keep proxies from buffering / closing the
      // connection during quiet stretches (between sections completing).
      function heartbeat() {
        try {
          controller.enqueue(encoder.encode(`: ping\n\n`))
        } catch {
          /* ignore */
        }
      }

      // 1. Initial snapshot — sent immediately so UI doesn't render a blank
      //    skeleton even when sections are mid-flight.
      let last = await readSnapshot(ideaId)
      if (!last) {
        emit("report-failed", { error: "Idea disappeared mid-stream." })
        controller.close()
        return
      }
      emit("snapshot", {
        idea: last.idea,
        sections: [...last.sections.values()],
      })

      // Already terminal? Send done event + close.
      if (TERMINAL_STATUSES.has(last.idea.status)) {
        emit("report-done", { idea: last.idea })
        controller.close()
        return
      }

      // 2. Poll loop. Sends DELTA events only. Sleeps 1s between polls.
      // Heartbeat every 15s prevents idle-timeout disconnect on some hosts.
      let lastHeartbeat = Date.now()
      const aborted = req.signal

      while (!aborted.aborted) {
        if (Date.now() - startedAt > MAX_STREAM_MS) {
          emit("report-failed", {
            error: "Stream timed out — refresh the page to resume.",
          })
          break
        }

        await new Promise((r) => setTimeout(r, POLL_INTERVAL_MS))
        if (aborted.aborted) break

        const snap = await readSnapshot(ideaId).catch(() => null)
        if (!snap) {
          emit("report-failed", { error: "Idea no longer accessible." })
          break
        }

        // Diff sections
        for (const s of snap.sections.values()) {
          const prev = last.sections.get(s.sectionKey)
          if (!prev || sectionChanged(prev, s)) {
            emit("section-update", s)
          }
        }

        // Diff idea-level fields
        if (ideaChanged(last.idea, snap.idea)) {
          emit("report-update", snap.idea)
        }

        last = snap

        if (TERMINAL_STATUSES.has(snap.idea.status)) {
          emit("report-done", { idea: snap.idea })
          break
        }

        if (Date.now() - lastHeartbeat > 15_000) {
          heartbeat()
          lastHeartbeat = Date.now()
        }
      }

      try { controller.close() } catch { /* already closed */ }
    },

    cancel() {
      // Client disconnected — nothing to clean up, generation continues
      // independently in `after()` from run-quick.
    },
  })

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      // Helps Vercel + Cloudflare edge proxies forward bytes immediately.
      "X-Accel-Buffering": "no",
    },
  })
}
