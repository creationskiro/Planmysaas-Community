/**
 * GET /api/nova/projects/[id]/events/stream
 *
 * Server-Sent Events (SSE) live feed of new NovaEvent rows for this
 * project. Spec §29.6.
 *
 * Wire format (text/event-stream):
 *   event: nova.task.complete
 *   id:    cmXXX...
 *   data:  { ...full event row... }
 *
 *   event: ping
 *   data:  { ts: 1761234567890 }
 *
 * Heartbeat every 25s so proxies don't kill idle connections.
 *
 * Implementation: server polls listEvents() every 2s with a sliding
 * sinceMs cursor. Postgres LISTEN/NOTIFY would be lower-latency but
 * needs an additional connection per stream — polling is simpler for
 * this first cut and totally adequate at ≤2s perceived latency.
 *
 * Auto-closes after 5 minutes; client reconnects via EventSource's
 * built-in retry. Vercel function timeout cap is 300s anyway.
 */

import { NextRequest, NextResponse } from "next/server"
import { verifyProjectOwnership } from "@/lib/project-guard"
import { withErrorLog } from "@/lib/observability/wrap"
import { listEvents } from "@/lib/nova/events"

// Vercel: keep alive close to the 5-min cap so reconnects are infrequent.
export const maxDuration = 300

const POLL_INTERVAL_MS = 2_000   // event poll cadence
const HEARTBEAT_MS     = 25_000  // ping interval to keep proxies happy
const TOTAL_LIFETIME_MS = 290_000 // close just before maxDuration

export const GET = withErrorLog(
  async (req: NextRequest, { params }: { params: Promise<{ id: string }> }) => {
    const guard = await verifyProjectOwnership(params)
    if (guard instanceof NextResponse) return guard
    const { project } = guard

    // Optional: accept a starting cursor so reconnecting clients don't
    // miss events emitted between disconnect + reconnect.
    const url = new URL(req.url)
    const sinceMsRaw = url.searchParams.get("sinceMs")
    const initialCursor =
      sinceMsRaw && Number.isFinite(parseInt(sinceMsRaw, 10))
        ? parseInt(sinceMsRaw, 10)
        : Date.now()

    let cursorMs = initialCursor

    const encoder = new TextEncoder()
    const stream = new ReadableStream<Uint8Array>({
      async start(controller) {
        const startedAt = Date.now()
        let closed = false

        // Helper — write one SSE message. Wraps in try so a controller-
        // closed by client doesn't throw uncaught.
        function send(eventName: string, payload: unknown, id?: string): void {
          if (closed) return
          try {
            const lines: string[] = []
            if (id) lines.push(`id: ${id}`)
            lines.push(`event: ${eventName}`)
            lines.push(`data: ${JSON.stringify(payload)}`)
            lines.push("", "")  // blank line terminator
            controller.enqueue(encoder.encode(lines.join("\n")))
          } catch {
            closed = true
          }
        }

        // Initial preamble — tell the client we're connected + the cursor.
        send("connected", { projectId: project.id, cursorMs, version: "v1" })

        // Heartbeat ticker — proxies kill silent streams after 30-60s.
        const heartbeat = setInterval(() => send("ping", { ts: Date.now() }), HEARTBEAT_MS)

        // Poll loop — fetch new events every POLL_INTERVAL_MS.
        const poll = setInterval(async () => {
          if (closed) return
          if (Date.now() - startedAt > TOTAL_LIFETIME_MS) {
            send("close", { reason: "lifetime_reached", reconnect: true })
            cleanup()
            return
          }
          try {
            const rows = await listEvents({ projectId: project.id, sinceMs: cursorMs, limit: 100 })
            for (const row of rows) {
              send(row.type, row, row.id)
              cursorMs = row.createdAt.getTime()
            }
          } catch (e) {
            // DB blip — skip this tick, keep streaming.
            console.warn("[nova/events/stream] poll failed:", (e as Error).message)
          }
        }, POLL_INTERVAL_MS)

        // Client disconnect — abort signal fires when EventSource closes.
        req.signal.addEventListener("abort", cleanup)

        function cleanup() {
          if (closed) return
          closed = true
          clearInterval(heartbeat)
          clearInterval(poll)
          try { controller.close() } catch { /* already closed */ }
        }
      },
    })

    return new Response(stream, {
      status: 200,
      headers: {
        "Content-Type":      "text/event-stream",
        "Cache-Control":     "no-store, no-transform",
        "Connection":        "keep-alive",
        "X-Accel-Buffering": "no",   // disable nginx buffering if any reverse proxy
      },
    })
  },
)
