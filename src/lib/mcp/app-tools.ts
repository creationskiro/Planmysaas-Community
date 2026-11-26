/**
 * MCP tools that drive the app the way a member does in the browser: create
 * an idea, run its validation on this install's AI key, turn it into a
 * project, generate the blueprint, and read every result back.
 *
 * Each tool calls the app's own API routes over loopback (127.0.0.1), signed
 * in as the key's member with a short-lived session token. So an agent gets
 * exactly the member's permissions, limits and checks, and nothing here
 * re-implements a route. The own-AI tools (byo, where the agent writes the
 * report itself) live in lib/idea-validation/byo and lib/blueprint/byo.
 */

import { z } from "zod"
import { signToken, SESSION_COOKIE } from "@/lib/jwt"
import type { McpAuth } from "./keys"

type ToolResult = { content: { type: "text"; text: string }[]; isError?: boolean }
export type Register = (name: string, config: Record<string, unknown>, cb: (args: never) => Promise<ToolResult>) => void

const text = (s: string, isError = false): ToolResult => ({ content: [{ type: "text", text: s }], ...(isError ? { isError } : {}) })
const json = (data: unknown, isError = false): ToolResult => text(JSON.stringify(data, null, 2), isError)

const WORKSPACE_COOKIE = "active_workspace_id"
/** Longest text a read tool returns, so one call cannot flood the agent. */
const MAX_TEXT = 60_000

function baseUrl(): string {
  // Loopback, not APP_URL: a container often cannot reach its own public
  // address (hairpin NAT, DNS, TLS).
  return `http://127.0.0.1:${process.env.PORT || 3000}`
}

async function cookieFor(auth: McpAuth): Promise<string> {
  const token = await signToken({
    sub: auth.userId,
    email: auth.email,
    name: auth.name,
    emailVerified: true,
    tokenVersion: auth.tokenVersion,
    onboardingDone: true,
  }, "10m")
  return `${SESSION_COOKIE}=${token}; ${WORKSPACE_COOKIE}=${auth.workspaceId}`
}

interface CallResult { ok: boolean; status: number; data: unknown }

async function call(auth: McpAuth, method: string, path: string, body?: unknown): Promise<CallResult> {
  const res = await fetch(`${baseUrl()}${path}`, {
    method,
    headers: {
      Cookie: await cookieFor(auth),
      ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
      "User-Agent": "planmysaas-mcp",
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
    cache: "no-store",
    redirect: "manual",
  })
  const raw = await res.text()
  let data: unknown = raw
  try { data = JSON.parse(raw) } catch { /* not JSON */ }
  return { ok: res.ok, status: res.status, data }
}

/** Start a long route (research, blueprint) without waiting for it: the
 *  route keeps running in this server after the MCP call returns. Waits a few
 *  seconds first, so a refusal (missing research, plan gate, busy) comes back
 *  to the agent instead of being lost in the background. */
async function start(auth: McpAuth, path: string, body?: unknown): Promise<CallResult | null> {
  const run = call(auth, "POST", path, body ?? {})
  run.catch((e) => console.error("[mcp] background call failed:", path, (e as Error)?.message))
  const early = await Promise.race([
    run.catch(() => null),
    new Promise<"running">((r) => setTimeout(() => r("running"), 5000)),
  ])
  return early === "running" ? null : early
}

/** The reply for a started long route: its early refusal or answer, or "started". */
function started(early: CallResult | null, next: string): ToolResult {
  if (early && !early.ok) return result(early)
  return json({ started: true, ...(early ? { response: early.data } : {}), next })
}

function result(r: CallResult, okNote?: string): ToolResult {
  if (!r.ok) {
    const msg = typeof r.data === "object" && r.data && "error" in r.data ? (r.data as { error: unknown }).error : r.data
    return json({ error: { status: r.status, message: typeof msg === "string" ? msg.slice(0, 2000) : msg } }, true)
  }
  const out = JSON.stringify(okNote ? { result: r.data, next: okNote } : r.data, null, 2)
  return text(out.length > MAX_TEXT ? `${out.slice(0, MAX_TEXT)}\n… (cut at ${MAX_TEXT} characters)` : out)
}

const id = (what: string) => z.string().min(1).max(64).describe(what)

/** Blueprint parts a member can read, and the route each lives at. */
const BLUEPRINT_PARTS = {
  product_definition: "product-definition",
  architecture: "architecture",
  features: "features",
  tech_design: "technical-design",
  phases: "phases",
  prompts: "prompts",
  frontend: "frontend-blueprint",
  decisions: "decisions",
  release_planning: "release-planning",
} as const

export function registerAppTools(register: Register, auth: McpAuth): void {
  register(
    "create_idea",
    {
      title: "Create an idea",
      description:
        "Save a new SaaS idea in the workspace. Describe it in plain words (what it is, who it is for, the problem). " +
        "Optional intake answers sharpen the validation; pass finalize: true (the default) to mark the intake done so it can be validated. " +
        "Returns the idea id for run_validation or next_validation_step.",
      inputSchema: {
        description: z.string().min(20).max(4000).describe("The idea in the founder's words."),
        intake: z.record(z.string(), z.unknown()).optional().describe(
          "Optional intake answers: targetUser {type: B2B|B2C|B2B2C, role?, industry?}, geography (global, india, us, …), " +
          "geographyCustom, founderAdvantage, budget (<5k | 5-25k | 25-100k | 100k+), timeline (this-month | 3mo | 6mo | …), competitorWatch. " +
          "The app rejects unknown keys or values with a message naming the allowed ones.",
        ),
        finalize: z.boolean().optional(),
      },
    },
    async ({ description, intake, finalize }: { description: string; intake?: Record<string, unknown>; finalize?: boolean }) => {
      const created = await call(auth, "POST", "/api/ideas", { kind: "new", rawInput: description })
      if (!created.ok) return result(created)
      const idea = (created.data as { idea?: { id?: string }; id?: string })
      const ideaId = idea.idea?.id ?? idea.id
      if (!ideaId) return json({ error: { message: "The app did not return an idea id." }, response: created.data }, true)
      const fin = finalize !== false
      const intakeRes = await call(auth, "PATCH", `/api/ideas/${ideaId}/intake${fin ? "?finalize=true" : ""}`, intake ?? {})
      if (!intakeRes.ok) return json({ ideaId, created: true, intakeError: intakeRes.data }, true)
      return json({ ideaId, ready: fin, next: "Call run_validation (this install's AI) or next_validation_step (you write it)." })
    },
  )

  register(
    "run_validation",
    {
      title: "Validate an idea on this install's AI",
      description:
        "Start the full validation report for an idea using this install's AI key (or the member's own key from Settings). " +
        "Runs in the background for several minutes; poll validation_progress, then read it with get_validation_report. " +
        "Set retryFailed to re-run sections that failed.",
      inputSchema: { ideaId: id("Idea id"), retryFailed: z.boolean().optional() },
    },
    async ({ ideaId, retryFailed }: { ideaId: string; retryFailed?: boolean }) => {
      const r = await call(auth, "POST", `/api/ideas/${ideaId}/run-v2`, retryFailed ? { retryFailed: true } : {})
      return result(r, "Running in the background. Poll validation_progress until every section is complete.")
    },
  )

  register(
    "get_validation_report",
    {
      title: "Read a validation report",
      description: "The idea with its report: verdict, score and every finished section's content.",
      inputSchema: { ideaId: id("Idea id") },
    },
    async ({ ideaId }: { ideaId: string }) => result(await call(auth, "GET", `/api/ideas/${ideaId}`)),
  )

  register(
    "create_project_from_idea",
    {
      title: "Turn a validated idea into a project",
      description:
        "Create a project from an idea whose validation is done (the same as Build this in the app). " +
        "Pass at least a project name; other fields are optional and default from the report. Returns the project id.",
      inputSchema: {
        ideaId: id("Idea id"),
        name: z.string().min(2).max(80),
        oneLineSummary: z.string().max(500).optional(),
        keyFeatures: z.array(z.string().max(200)).max(60).optional(),
        techStack: z.array(z.string().max(200)).max(50).optional(),
        targetPlatform: z.array(z.string().max(200)).max(20).optional(),
        founderNotes: z.string().max(8000).optional(),
      },
    },
    async ({ ideaId, ...fields }: { ideaId: string } & Record<string, unknown>) =>
      result(await call(auth, "POST", `/api/ideas/${ideaId}/promote`, fields), "Call generate_blueprint, or next_blueprint_step to write it yourself."),
  )

  register(
    "create_project",
    {
      title: "Create a project without a validation report",
      description:
        "Start a project straight from a name and a description, with no idea validation (the same as New project in the app). " +
        "The blueprint needs market research first: run Research in the app, or use create_project_from_idea for a validated idea. Returns the project id.",
      inputSchema: {
        name: z.string().min(2).max(80),
        description: z.string().max(2000).optional().describe("What the product is, who it is for and the problem it solves."),
        category: z.string().max(120).optional(),
        projectType: z.string().max(120).optional(),
      },
    },
    async (fields: Record<string, unknown>) => {
      const r = await call(auth, "POST", "/api/projects", fields)
      if (!r.ok) return result(r)
      const p = r.data as { id?: string; name?: string }
      return json({ projectId: p.id, name: p.name, next: "Call blueprint_progress, then generate_blueprint or next_blueprint_step." })
    },
  )

  register(
    "run_research",
    {
      title: "Run market research for a project",
      description:
        "Start the market research a project made with create_project needs before its blueprint (projects from a validated idea already have it). " +
        "Runs on this install's AI in the background for a few minutes; poll project_status until research is done.",
      inputSchema: { projectId: id("Project id") },
    },
    async ({ projectId }: { projectId: string }) => {
      return started(await start(auth, `/api/projects/${projectId}/research`),
        "Poll project_status until the research stage is done, then generate_blueprint or next_blueprint_step.")
    },
  )

  register(
    "generate_blueprint",
    {
      title: "Generate a project's core blueprint on this install's AI",
      description:
        "Start the core plan (product definition, architecture, features, technical design, phases, build prompts) on this install's AI. " +
        "Runs in the background for several minutes; poll blueprint_progress, then read parts with get_blueprint.",
      inputSchema: { projectId: id("Project id") },
    },
    async ({ projectId }: { projectId: string }) => {
      return started(await start(auth, `/api/projects/${projectId}/generate`),
        "Poll blueprint_progress (every minute or so) until the core stages are written.")
    },
  )

  register(
    "get_blueprint",
    {
      title: "Read part of a blueprint",
      description: `One part of a project's blueprint. Parts: ${Object.keys(BLUEPRINT_PARTS).join(", ")}. "prompts" is the step-by-step build prompts for a coding AI.`,
      inputSchema: {
        projectId: id("Project id"),
        part: z.enum(Object.keys(BLUEPRINT_PARTS) as [keyof typeof BLUEPRINT_PARTS, ...(keyof typeof BLUEPRINT_PARTS)[]]),
      },
    },
    async ({ projectId, part }: { projectId: string; part: keyof typeof BLUEPRINT_PARTS }) =>
      result(await call(auth, "GET", `/api/projects/${projectId}/${BLUEPRINT_PARTS[part]}`)),
  )

  register(
    "project_status",
    {
      title: "Blueprint pipeline status",
      description: "Which blueprint stages are running, done or failed for a project.",
      inputSchema: { projectId: id("Project id") },
    },
    async ({ projectId }: { projectId: string }) => result(await call(auth, "GET", `/api/projects/${projectId}/pipeline-status`)),
  )
}
