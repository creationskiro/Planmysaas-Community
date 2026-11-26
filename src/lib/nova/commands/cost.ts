/**
 * /cost — show running cost for current session + workspace day/month.
 *
 * Pulls from NovaSession.totalCostUsd + NovaTask aggregates. Note that
 * the credit ledger is the source of truth for billable costs; this
 * surfaces token-level estimates for transparency.
 */

import { db } from "@/lib/db"
import { registerCommand } from "./registry"

registerCommand({
  name:        "cost",
  description: "Show running cost (this session, today, month-to-date).",
  scope:       "platform",
  requiresProject: false,

  async execute({ ctx, args }) {
    void args

    // Session-level
    let sessionCost = 0
    let sessionTokens = 0
    if (ctx.sessionId) {
      const s = await db.novaSession.findUnique({
        where: { id: ctx.sessionId },
        select: { totalCostUsd: true, totalTokens: true },
      }).catch(() => null)
      if (s) { sessionCost = s.totalCostUsd; sessionTokens = s.totalTokens }
    }

    // Workspace day + month aggregates from NovaTask (best-effort).
    const startOfDay = new Date()
    startOfDay.setUTCHours(0, 0, 0, 0)
    const startOfMonth = new Date(startOfDay)
    startOfMonth.setUTCDate(1)

    const dayAgg = await db.novaTask.aggregate({
      where: {
        workspaceId: ctx.workspaceId,
        startedAt:   { gte: startOfDay },
        status:      "complete",
      },
      _sum: { costUsd: true, tokensUsed: true },
    }).catch(() => ({ _sum: { costUsd: null, tokensUsed: null } }))

    const monthAgg = await db.novaTask.aggregate({
      where: {
        workspaceId: ctx.workspaceId,
        startedAt:   { gte: startOfMonth },
        status:      "complete",
      },
      _sum: { costUsd: true, tokensUsed: true },
    }).catch(() => ({ _sum: { costUsd: null, tokensUsed: null } }))

    const dayCost   = dayAgg._sum.costUsd ?? 0
    const dayTokens = dayAgg._sum.tokensUsed ?? 0
    const monthCost   = monthAgg._sum.costUsd ?? 0
    const monthTokens = monthAgg._sum.tokensUsed ?? 0

    const lines = [
      "## /cost",
      "",
      `**This session:** $${sessionCost.toFixed(4)} · ${sessionTokens.toLocaleString()} tokens`,
      `**Today (workspace):** $${dayCost.toFixed(4)} · ${dayTokens.toLocaleString()} tokens`,
      `**This month (workspace):** $${monthCost.toFixed(4)} · ${monthTokens.toLocaleString()} tokens`,
      "",
      "_Token-level estimates only. Credit ledger is the source of truth for billable cost._",
    ]

    return {
      ok: true,
      text: lines.join("\n"),
      data: {
        session: { costUsd: sessionCost, tokens: sessionTokens },
        day:     { costUsd: dayCost, tokens: dayTokens },
        month:   { costUsd: monthCost, tokens: monthTokens },
      },
    }
  },
})
