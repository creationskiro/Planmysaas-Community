/**
 * Nova Agent OS — single-source version + build info.
 *
 * Surfaced in:
 *   - Nova chat UI header (badge next to "Nova" title)
 *   - /doctor + /status slash command output
 *   - MCP server identification (`buildNovaMcpServer` already reads this)
 *   - X-Nova-Version response header on /api/nova/chat
 *
 * Bump NOVA_VERSION on every meaningful spec change so testers can
 * confirm at a glance which build is live.
 *
 * Numbering convention:
 *   - Aligns with /Plan/v3-agent-os-spec.md amendment versions (v3.0,
 *     v3.1, v3.2, v3.3, v3.4 — current spec is v3.4).
 *   - First implementation pass starts at 3.4.0.
 *   - Patch bumps for tool catalog additions, minor for new subsystems,
 *     major for breaking changes to the loop / tool envelope.
 */

export const NOVA_VERSION = "3.4.0"

/**
 * Build channel — "dev" while we're on v3-agent-os branch, will flip to
 * "rc" / "stable" as we promote toward main. Visible in /doctor.
 */
export const NOVA_CHANNEL: "dev" | "rc" | "stable" = "dev"

/**
 * Tool catalog version — bump when tools are added/removed so external
 * MCP clients can detect drift.
 */
export const NOVA_TOOL_CATALOG_VERSION = 1   // 22 tools as of #10.x

/**
 * Composed display string. Used wherever a single-line version banner
 * is needed (UI badge, /doctor output). The cast widens NOVA_CHANNEL
 * back to the union — TS narrows it to "dev" via the literal-type
 * declaration above and rejects the comparison otherwise.
 */
const channelStr: string = NOVA_CHANNEL
export const NOVA_VERSION_DISPLAY =
  `Nova v${NOVA_VERSION}` +
  (channelStr !== "stable" ? ` · ${channelStr}` : "") +
  ` · catalog ${NOVA_TOOL_CATALOG_VERSION}`
