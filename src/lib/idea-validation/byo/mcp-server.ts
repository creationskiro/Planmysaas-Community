/**
 * Own-AI MCP tools (Community Edition) — served at /api/mcp, see
 * src/lib/mcp/server.ts
 * ───────────────────────────────────────────────────────────────────────────
 * The tools a founder's AI (Claude, ChatGPT, Gemini, Claude Code, Cursor…)
 * uses to write a Plan My SaaS validation report with its own model:
 *
 *   list_ideas            → ideas in the workspace with a finished intake
 *   validation_progress   → which sections are done
 *   next_validation_step  → the next section's instructions + data
 *   submit_section        → hand the section back; checked and saved
 *
 * and a project's core blueprint (lib/blueprint/byo/steps.ts):
 *
 *   list_projects            → projects in the workspace
 *   blueprint_progress       → which core stages are written
 *   next_blueprint_step      → the next prompt of the next stage
 *   submit_blueprint_answer  → answer it; the stage saves
 *                              once every prompt it needs is answered
 *
 * One server per request, bound to the API key's workspace (same as the Nova
 * MCP server). All the logic lives in ./steps.ts; this file only maps tools.
 */

import { z } from "zod"

import {
  ByoError,
  getByoProgress,
  listByoIdeas,
  nextByoStep,
  submitByoStep,
} from "./steps"
import {
  ByoBlueprintError,
  getBlueprintProgress,
  listByoProjects,
  nextBlueprintStep,
  submitBlueprintAnswer,
  type BlueprintStep,
} from "@/lib/blueprint/byo/steps"

export interface ByoMcpContext {
  workspaceId: string
  userId: string
  /** MCP client name from the User-Agent, when it names one. */
  clientName: string | null
}

export const BYO_INSTRUCTIONS = [
  "Plan My SaaS work written by you (the user's own AI) instead of Plan My SaaS's models.",
  "Idea validation: call next_validation_step for an idea, write the section exactly as its instructions say,",
  "then call submit_section with the JSON. Repeat until next_validation_step says the report is done.",
  "If submit_section returns problems, fix only those and submit again.",
  "Project blueprint: call next_blueprint_step for a project, answer its prompt with the JSON it asks for,",
  "and call submit_blueprint_answer; each reply carries the next prompt until the stage is saved.",
  "Then call next_blueprint_step again for the next stage, until it says the core plan is done.",
  "Everything you write appears in the user's Plan My SaaS account like any other run.",
].join(" ")

type ToolResult = { content: { type: "text"; text: string }[]; isError?: boolean }

const text = (s: string, isError = false): ToolResult => ({ content: [{ type: "text", text: s }], ...(isError ? { isError } : {}) })
const json = (data: unknown): ToolResult => text(JSON.stringify(data, null, 2))

async function guarded(fn: () => Promise<ToolResult>): Promise<ToolResult> {
  try {
    return await fn()
  } catch (e) {
    if (e instanceof ByoError || e instanceof ByoBlueprintError) {
      return text(JSON.stringify({ error: { code: e.code, message: e.message } }, null, 2), true)
    }
    console.error("[byo-mcp] tool failed:", (e as Error)?.message)
    return text(JSON.stringify({ error: { code: "internal", message: "Something went wrong on Plan My SaaS. Try again." } }, null, 2), true)
  }
}

export type Register = (name: string, config: Record<string, unknown>, cb: (args: never) => Promise<ToolResult>) => void

/** The tools where the member's own AI writes the work. lib/mcp/server.ts
 *  puts them on one server with the app-driving tools. */
export function registerByoTools(register: Register, ctx: ByoMcpContext): void {

  register(
    "list_ideas",
    {
      title: "List ideas",
      description: "Ideas in this Plan My SaaS workspace that are ready to validate (intake finished), newest first.",
      inputSchema: z.object({ limit: z.number().int().min(1).max(50).optional() }),
      annotations: { readOnlyHint: true },
    },
    (args: { limit?: number }) => guarded(async () => json(await listByoIdeas(ctx.workspaceId, args.limit ?? 20))),
  )

  register(
    "validation_progress",
    {
      title: "Validation progress",
      description: "Which sections of an idea's validation report are complete, pending or failed.",
      inputSchema: z.object({ ideaId: z.string().min(1) }),
      annotations: { readOnlyHint: true },
    },
    (args: { ideaId: string }) => guarded(async () => json(await getByoProgress(args.ideaId, ctx.workspaceId))),
  )

  register(
    "next_validation_step",
    {
      title: "Next validation step",
      description:
        "The next section of the idea's validation report to write: its instructions, the founder's data and the exact JSON to return. " +
        "Free on this install. " +
        "Pass sectionKey to (re)write a specific section whose earlier sections are done.",
      inputSchema: z.object({ ideaId: z.string().min(1), sectionKey: z.string().min(1).optional() }),
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    (args: { ideaId: string; sectionKey?: string }) => guarded(async () => {
      const next = await nextByoStep({ ideaId: args.ideaId, workspaceId: ctx.workspaceId, sectionKey: args.sectionKey })
      if (next.done) {
        return text(
          `The report is complete: all ${next.progress.total} sections are saved. ` +
          "The founder can open it in Plan My SaaS now.",
        )
      }
      const s = next.step
      return text([
        `Section ${s.position} of ${s.total}: ${s.label} (sectionKey "${s.sectionKey}") · ${s.completed} done so far`,
        "",
        "# Instructions",
        s.instructions,
        "",
        "# Task",
        s.task,
        "",
        `When the JSON is ready, call submit_section with ideaId "${s.ideaId}", sectionKey "${s.sectionKey}" and the JSON as output.`,
      ].join("\n"))
    }),
  )

  register(
    "submit_section",
    {
      title: "Submit section",
      description:
        "Save one written section. It is checked against the section's schema; if it fails you get the problems back to fix. " +
        "On success the section is saved to the founder's report.",
      inputSchema: z.object({
        ideaId: z.string().min(1),
        sectionKey: z.string().min(1),
        output: z.union([z.string().min(2), z.record(z.string(), z.unknown())]).describe("The section JSON — an object, or the JSON text."),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
    },
    (args: { ideaId: string; sectionKey: string; output: unknown }) => guarded(async () => {
      const r = await submitByoStep({
        ideaId: args.ideaId,
        workspaceId: ctx.workspaceId,
        userId: ctx.userId,
        sectionKey: args.sectionKey,
        output: args.output,
        client: ctx.clientName,
      })
      if (!r.ok) {
        return text(JSON.stringify({
          saved: false,
          problems: r.problems,
          next: "Fix these problems and call submit_section again with the corrected JSON.",
        }, null, 2), true)
      }
      return json({
        saved: true,
        sectionKey: r.sectionKey,
        progress: `${r.completed} of ${r.total} sections`,
        reportDone: r.reportDone,
        warnings: r.warnings,
        next: r.reportDone ? "The report is complete." : "Call next_validation_step for the next section.",
      })
    }),
  )

  // ── Project blueprint (core plan) ─────────────────────────────────────────

  register(
    "list_projects",
    {
      title: "List projects",
      description: "Projects in this Plan My SaaS workspace, newest first.",
      inputSchema: z.object({ limit: z.number().int().min(1).max(50).optional() }),
      annotations: { readOnlyHint: true },
    },
    (args: { limit?: number }) => guarded(async () => json(await listByoProjects(ctx.workspaceId, args.limit ?? 20))),
  )

  register(
    "blueprint_progress",
    {
      title: "Blueprint progress",
      description: "Which core blueprint stages of a project are written: product definition, architecture, feature specs, technical design, phase plan.",
      inputSchema: z.object({ projectId: z.string().min(1) }),
      annotations: { readOnlyHint: true },
    },
    (args: { projectId: string }) => guarded(async () => json(await getBlueprintProgress(args.projectId, ctx.workspaceId))),
  )

  register(
    "next_blueprint_step",
    {
      title: "Next blueprint step",
      description:
        "The next prompt to answer for a project's core blueprint: the next unwritten stage (or the one you name), and the exact instructions and task Plan My SaaS's own models would get. " +
        "Free on this install. " +
        "Pass stage to (re)write a specific stage; reset: true starts that stage over.",
      inputSchema: z.object({
        projectId: z.string().min(1),
        stage: z.enum(["product_definition", "architecture", "features", "tech_design", "phases"]).optional(),
        reset: z.boolean().optional(),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
    },
    (args: { projectId: string; stage?: string; reset?: boolean }) => guarded(async () => {
      const next = await nextBlueprintStep({ projectId: args.projectId, workspaceId: ctx.workspaceId, stage: args.stage, reset: args.reset })
      if (next.done) {
        return text(
          `The core plan is written: ${next.progress.completed} of ${next.progress.total} stages saved. ` +
          "The founder can open the project in Plan My SaaS now.",
        )
      }
      return text(renderBlueprintStep(next.step))
    }),
  )

  register(
    "submit_blueprint_answer",
    {
      title: "Submit blueprint answer",
      description:
        "Answer one blueprint prompt. An answer that is not valid JSON comes back to you to fix. " +
        "The reply carries the stage's next prompt, or says the stage is saved.",
      inputSchema: z.object({
        projectId: z.string().min(1),
        stage: z.enum(["product_definition", "architecture", "features", "tech_design", "phases"]),
        promptKey: z.string().min(8),
        answer: z.union([z.string().min(2), z.record(z.string(), z.unknown()), z.array(z.unknown())])
          .describe("The JSON the prompt asked for — an object or array, or its JSON text."),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
    },
    (args: { projectId: string; stage: string; promptKey: string; answer: unknown }) => guarded(async () => {
      const r = await submitBlueprintAnswer({
        projectId: args.projectId,
        workspaceId: ctx.workspaceId,
        userId: ctx.userId,
        stage: args.stage,
        promptKey: args.promptKey,
        answer: args.answer,
        client: ctx.clientName,
      })
      if (!r.ok) {
        return text([
          `Not saved. Problem: ${r.problems.join("; ")}`,
          "Answer the same prompt again with corrected JSON:",
          "",
          renderBlueprintStep(r.step),
        ].join("\n"), true)
      }
      if (!r.stageSaved) {
        return text([`Answer stored. The ${r.step.label.toLowerCase()} needs another answer:`, "", renderBlueprintStep(r.step)].join("\n"))
      }
      return json({
        saved: true,
        stage: r.stage,
        result: r.saved,
        progress: `${r.progress.completed} of ${r.progress.total} core stages`,
        next: r.progress.completed >= r.progress.total ? "The core plan is complete." : "Call next_blueprint_step for the next stage.",
      })
    }),
  )

}

function renderBlueprintStep(s: BlueprintStep): string {
  return [
    `${s.label} (stage "${s.stage}") · prompt ${s.promptKey} · ${s.answered} answer(s) so far`,
    ...(s.problem ? ["", `Your previous answer to this prompt could not be used: ${s.problem}`] : []),
    ...(s.maxTokens ? ["", `Size: Plan My SaaS's model would have had up to ${s.maxTokens} output tokens for this answer.`] : []),
    "",
    "# Instructions",
    s.instructions,
    "",
    "# Task",
    s.task,
    "",
    `When the JSON is ready, call submit_blueprint_answer with projectId "${s.projectId}", stage "${s.stage}", promptKey "${s.promptKey}" and the JSON as answer.`,
  ].join("\n")
}
