/**
 * /compact — manually trigger the auto-compactor for the current session.
 *
 * Auto-compaction normally runs in the background after each chat turn
 * once a session crosses the token threshold (spec §7.2). This command
 * lets the user force it early — useful before kicking off a long
 * regeneration that needs maximum context headroom.
 */

import { maybeCompactSession } from "@/lib/nova/compactor/compact"
import { registerCommand } from "./registry"

registerCommand({
  name:        "compact",
  description: "Force-compact the current chat session — older turns get summarised so the context window has room.",
  scope:       "chat",
  requiresProject: true,

  async execute({ ctx }) {
    if (!ctx.sessionId) {
      return { ok: false, error: "/compact needs an active chat session." }
    }
    const result = await maybeCompactSession(ctx.sessionId, { force: true })
    if (!result.ran) {
      return {
        ok: true,
        text: [
          "## /compact",
          "",
          `Skipped — ${result.reason.replace(/-/g, " ")}.`,
          result.beforeTokens != null ? `\nCurrent session tokens: ${result.beforeTokens.toLocaleString()}` : "",
        ].filter(Boolean).join("\n"),
        data: result as unknown as Record<string, unknown>,
      }
    }
    return {
      ok: true,
      text: [
        "## /compact — done",
        "",
        `Summarised **${result.compactedCount}** older turn(s) into a single summary turn.`,
        "Most recent 5 turns kept verbatim. Older turns hidden from the model but preserved in DB.",
      ].join("\n"),
      data: result as unknown as Record<string, unknown>,
    }
  },
})
