/**
 * Slash command barrel — same pattern as tools/index.ts.
 * Importing this triggers all command registrations.
 */

import "./doctor"
import "./status"
import "./cost"
import "./skill"
import "./compact"
// More commands land later:
//   - /model <alias>     (switch tier mid-session)
//   - /runbook <name>    (execute a runbook — P2.x)
//   - /agents            (list sub-agents)
//   - /memory            (open memory panel)
//   - /permissions       (show + change perm mode)
//   - /export            (download session as markdown)
//   - /clear             (end session, start fresh)

export { listCommands, getCommand, registerCommand } from "./registry"
export type { NovaCommand, CommandContext, CommandResult } from "./types"
