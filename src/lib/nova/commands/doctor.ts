/**
 * /doctor — preflight diagnostic (spec §34.4).
 *
 * Reports:
 *   - Auth: which env keys are set (Anthropic / OpenAI)
 *   - DB:   Nova tables exist?
 *   - Tool catalog: count + by-capability breakdown
 *   - Project: pipeline stages present (idea → ... → prompts)
 *   - Cost: current session burn (placeholder until lessons land)
 *   - Pending changes: how many awaiting review
 *
 * One-line per check; fast (≤2 DB roundtrips). Surfaces in chat as a
 * markdown summary the model doesn't see — this is direct user output.
 */

import { db } from "@/lib/db"
import { listTools } from "../tools/registry"
import { registerCommand } from "./registry"
import type { CommandResult } from "./types"
import { NOVA_VERSION_DISPLAY } from "../version"
import { listMcpServerStatuses } from "../mcp/client"

registerCommand({
  name:        "doctor",
  description: "Preflight check — env keys, DB, tool catalog, project pipeline, pending changes.",
  scope:       "platform",
  requiresProject: false,

  async execute({ ctx, args }) {
    void args

    // ── Auth ──────────────────────────────────────────────────────────
    const hasAnthropic = !!(process.env.ANTHROPIC_API_KEY?.length)
    const hasOpenAI    = !!(process.env.OPENAI_API_KEY?.length)

    // ── Tool catalog ──────────────────────────────────────────────────
    const tools = listTools()
    const byCap: Record<string, number> = {}
    for (const t of tools) byCap[t.capability] = (byCap[t.capability] ?? 0) + 1

    // ── Pending changes (project-scoped if available) ─────────────────
    let pendingCount = 0
    if (ctx.projectId) {
      pendingCount = await db.novaPendingChange.count({
        where: { projectId: ctx.projectId, appliedAt: null, rejectedAt: null },
      }).catch(() => 0)
    }

    // ── Project pipeline (project-scoped) ─────────────────────────────
    let pipeline: Record<string, "present" | "missing"> = {}
    if (ctx.projectId) {
      const project = await db.project.findFirst({
        where: { id: ctx.projectId, workspaceId: ctx.workspaceId },
        select: {
          id: true,
          idea:                       { select: { id: true } },
          productDefinition:          { select: { id: true } },
          architectureVersions:       { select: { id: true }, take: 1, orderBy: { createdAt: "desc" } },
          featureSpecVersions:        { select: { id: true }, take: 1, orderBy: { createdAt: "desc" } },
          phasePlanVersions:          { select: { id: true }, take: 1, orderBy: { createdAt: "desc" } },
          technicalDesignVersions:    { select: { id: true }, take: 1, orderBy: { createdAt: "desc" } },
          frontendBlueprintVersions:  { select: { id: true }, take: 1, orderBy: { createdAt: "desc" } },
          promptPacks:                { select: { id: true }, take: 1, orderBy: { createdAt: "desc" } },
        },
      }).catch(() => null)

      if (project) {
        pipeline = {
          idea:               project.idea ? "present" : "missing",
          definition:         project.productDefinition ? "present" : "missing",
          architecture:       project.architectureVersions.length ? "present" : "missing",
          features:           project.featureSpecVersions.length ? "present" : "missing",
          tech_design:        project.technicalDesignVersions.length ? "present" : "missing",
          frontend_blueprint: project.frontendBlueprintVersions.length ? "present" : "missing",
          phases:             project.phasePlanVersions.length ? "present" : "missing",
          prompts:            project.promptPacks.length ? "present" : "missing",
        }
      }
    }

    // ── Session totals (best-effort) ─────────────────────────────────
    let sessionTotals: { tokens: number; costUsd: number } | null = null
    if (ctx.sessionId) {
      const s = await db.novaSession.findUnique({
        where: { id: ctx.sessionId },
        select: { totalTokens: true, totalCostUsd: true },
      }).catch(() => null)
      if (s) sessionTotals = { tokens: s.totalTokens, costUsd: s.totalCostUsd }
    }

    // ── Compose markdown ─────────────────────────────────────────────
    const lines: string[] = [
      "## /doctor — preflight",
      "",
      `**Build:** ${NOVA_VERSION_DISPLAY}`,
      "",
    ]
    lines.push("**Auth**")
    lines.push(`- Anthropic: ${hasAnthropic ? "✓ present" : "✗ missing (ANTHROPIC_API_KEY)"}`)
    lines.push(`- OpenAI: ${hasOpenAI ? "✓ present" : "✗ missing (OPENAI_API_KEY)"}`)
    lines.push("")
    lines.push("**Tool catalog**")
    lines.push(`- Registered: ${tools.length}`)
    lines.push(`- By capability: ${Object.entries(byCap).map(([k, v]) => `${k}=${v}`).join(", ")}`)
    lines.push("")
    if (Object.keys(pipeline).length > 0) {
      lines.push("**Project pipeline**")
      for (const [stage, state] of Object.entries(pipeline)) {
        lines.push(`- ${stage}: ${state === "present" ? "✓" : "○"}`)
      }
      lines.push("")
    }
    if (ctx.projectId) {
      lines.push("**Pending changes**")
      lines.push(`- Awaiting review: ${pendingCount}${pendingCount > 0 ? " — visit /pending" : ""}`)
      lines.push("")
    }
    if (sessionTotals) {
      lines.push("**Current session**")
      lines.push(`- Tokens: ${sessionTotals.tokens.toLocaleString()}`)
      lines.push(`- Cost (running): $${sessionTotals.costUsd.toFixed(4)}`)
      lines.push("")
    }

    // ── External MCP servers (P3.1) ──────────────────────────────────
    let mcpStatus: { servers: Array<{ name: string; transport: string; state: string; toolNames: string[]; lastError?: string }>; toolCount: number } | null = null
    if (ctx.workspaceId) {
      const status = await listMcpServerStatuses(ctx.workspaceId).catch(() => null)
      if (status && status.servers.length > 0) {
        mcpStatus = {
          servers: status.servers.map(s => ({
            name: s.name, transport: s.transport, state: s.state, toolNames: s.toolNames,
            ...(s.lastError ? { lastError: s.lastError } : {}),
          })),
          toolCount: status.toolCount,
        }
        lines.push("**External MCP servers**")
        for (const s of status.servers) {
          const mark = s.state === "ready" ? "✓" : s.state === "degraded" ? "△" : s.state === "connecting" ? "⋯" : "✗"
          const tail = s.state === "ready" ? `${s.toolNames.length} tool(s)` : (s.lastError ?? s.state)
          lines.push(`- ${mark} ${s.name} (${s.transport}) — ${tail}`)
        }
        lines.push(`- Total external tools merged: ${status.toolCount}`)
      }
    }

    const result: CommandResult = {
      ok: true,
      text: lines.join("\n"),
      data: {
        auth: { anthropic: hasAnthropic, openai: hasOpenAI },
        tools: { count: tools.length, byCapability: byCap },
        pendingCount,
        pipeline,
        sessionTotals,
        ...(mcpStatus ? { mcpStatus } : {}),
      },
    }
    return result
  },
})
