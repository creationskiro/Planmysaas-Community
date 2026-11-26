/**
 * /status — show current session state.
 *
 * Faster than /doctor — only reads session row + capabilities. Useful when
 * the user wants a quick "where am I" check mid-conversation.
 */

import { db } from "@/lib/db"
import { listTools } from "../tools/registry"
import { registerCommand } from "./registry"
import { NOVA_VERSION_DISPLAY } from "../version"

registerCommand({
  name:        "status",
  description: "Show current session: mode, capabilities, tools, token usage.",
  scope:       "platform",
  requiresProject: false,

  async execute({ ctx, args }) {
    void args

    let session: { totalTokens: number; totalCostUsd: number; createdAt: Date; status: string } | null = null
    if (ctx.sessionId) {
      session = await db.novaSession.findUnique({
        where: { id: ctx.sessionId },
        select: { totalTokens: true, totalCostUsd: true, createdAt: true, status: true },
      }).catch(() => null)
    }

    const allTools = listTools()
    const allowedTools = allTools.filter(t => ctx.capabilities.includes(t.capability))

    const lines = [
      "## /status",
      "",
      `**Build:** ${NOVA_VERSION_DISPLAY}`,
      `**Session:** ${ctx.sessionId ?? "(no chat session — direct API call)"}`,
      `**Permission mode:** ${ctx.permissionMode}`,
      `**HITL mode:** ${ctx.hitlMode}`,
      `**Capabilities:** ${ctx.capabilities.join(", ")}`,
      `**Tools available:** ${allowedTools.length} of ${allTools.length} registered`,
    ]
    if (session) {
      lines.push("", `**Tokens used:** ${session.totalTokens.toLocaleString()}`)
      lines.push(`**Cost (running):** $${session.totalCostUsd.toFixed(4)}`)
      lines.push(`**Started:** ${session.createdAt.toISOString()}`)
      lines.push(`**Status:** ${session.status}`)
    }

    return {
      ok: true,
      text: lines.join("\n"),
      data: {
        sessionId: ctx.sessionId,
        permissionMode: ctx.permissionMode,
        hitlMode: ctx.hitlMode,
        capabilities: ctx.capabilities,
        toolsAllowed: allowedTools.length,
        toolsTotal: allTools.length,
        session,
      },
    }
  },
})
