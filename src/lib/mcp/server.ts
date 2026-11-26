/**
 * The Community Edition's MCP server, served at /api/mcp.
 *
 * Two kinds of tools on one server, both acting as the member whose key
 * signed the request:
 *   · app-driving tools (./app-tools.ts): create ideas, run validation and
 *     blueprints on this install's AI key, read every result;
 *   · own-AI tools (lib/idea-validation/byo, lib/blueprint/byo): the agent
 *     writes the validation report or blueprint itself, step by step, and the
 *     app checks and saves each step. No AI key on the server is needed.
 */

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js"
import { registerByoTools, BYO_INSTRUCTIONS, type Register } from "@/lib/idea-validation/byo/mcp-server"
import { registerAppTools } from "./app-tools"
import { CE_VERSION } from "@/lib/edition"
import type { McpAuth } from "./keys"

const INSTRUCTIONS = [
  "Plan My SaaS Community Edition: validate SaaS ideas and turn them into build-ready blueprints.",
  "Two ways to do the work. (1) On this install's AI: create_idea, run_validation, then poll validation_progress",
  "and read get_validation_report; create_project_from_idea (or create_project then run_research), generate_blueprint,",
  "poll project_status, read get_blueprint.",
  "(2) Written by you: next_validation_step / submit_section for the report, next_blueprint_step / submit_blueprint_answer",
  "for the blueprint.",
  BYO_INSTRUCTIONS,
].join(" ")

export function buildMcpServer(auth: McpAuth, clientName: string | null): McpServer {
  const server = new McpServer(
    { name: "planmysaas-community", version: CE_VERSION },
    { capabilities: { tools: {} }, instructions: INSTRUCTIONS },
  )
  // The SDK's overloads tie each schema's generic to its callback; zod still
  // validates every call.
  const register = (server.registerTool as unknown as Register).bind(server)
  registerAppTools(register, auth)
  registerByoTools(register, { workspaceId: auth.workspaceId, userId: auth.userId, clientName })
  return server
}
