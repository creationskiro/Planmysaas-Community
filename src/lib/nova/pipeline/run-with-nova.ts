/**
 * runWithNovaPipeline — the universal v3 wrapper for ANY generation flow.
 *
 * Existing per-page generation endpoints (architecture / features /
 * phases / etc.) call domain-specific generators directly. This wrapper
 * lifts every one of them into the Nova v3 quality + reliability stack
 * WITHOUT replacing the generator itself:
 *
 *   ┌── Pipeline lock ──────────── prevent concurrent regenerates
 *   │ ┌── BYOK auth ─────────────── per-user / per-workspace key picks Anthropic
 *   │ │ ┌── NovaTask + lifecycle ── status events nova.task.{queued,started,complete,failed}
 *   │ │ │ ┌── Memory + Lessons ──── inject applicable lessons into the generator's context
 *   │ │ │ │ ┌── User generator ──── (the existing generateArchitecture / etc.)
 *   │ │ │ │ │ ┌── Sentinel ──────── cheap output checks (NaN, schema, stage consistency)
 *   │ │ │ │ │ │ ┌── Auto-Critic ─── PROCEED / REFINE / PIVOT decision
 *   │ │ │ │ │ │ │ ┌── Lesson capture on PIVOT
 *   │ │ │ │ │ │ │ └── Event emit (nova.critic.* / nova.sentinel.flagged)
 *
 * UI compatibility: still returns 202 Accepted with a small JSON body.
 * Callers only check res.ok, then SWR mutate / SSE auto-refresh picks up
 * the new draft when the task completes.
 */

import { headers } from "next/headers"
import { db } from "@/lib/db"
import { after } from "next/server"

import { tryAcquirePipelineLock } from "../pipeline-lock"
import { resolveAnthropicAuth } from "../settings/byok"
import { createTask, runWithLifecycle } from "../tasks/runner"
import { runSentinelForRegen } from "../sentinel/runner"
import { triggerCriticForRegen } from "../agents/auto-critic"
import { readTopK, renderLessonBlock } from "../lessons"
import { searchForGeneration } from "../memory/search"
import { renderMemoryBlock } from "../memory/render"
import { emitEvent } from "../events"
import { meteredAction } from "@/lib/ai/usage-context"

export type NovaStage =
  | "product_definition"
  | "architecture"
  | "features"
  | "phases"
  | "tech_design"
  | "prompts"
  | "research"
  | "analysis"
  | "decisions"
  | "documentation"
  | "documentation_polish"
  | "documentation_stream"
  | "event_flows"
  | "frontend_blueprint"
  | "initiatives"
  | "release_planning"
  | "autopilot"
  | "generate_all"

export interface NovaPipelineContext {
  userId:      string
  workspaceId: string
  projectId:   string
  /** Optional chat session id when called from the panel. */
  sessionId?:  string
}

export interface NovaPipelineRunArgs<TOutput> {
  stage:        NovaStage
  ctx:          NovaPipelineContext
  /**
   * The actual generator. Receives `extras` (BYOK key, lesson block) it
   * can splice into the prompt. Returns the worker output that gets
   * stamped onto NovaTask.output + reviewed by Sentinel + Critic.
   */
  generator:    (extras: NovaGeneratorExtras) => Promise<TOutput>
  /**
   * Free-form input snapshot stored on NovaTask.input for audit. Keep
   * small — large blobs blow up the activity log.
   */
  inputSnapshot?: Record<string, unknown>
  /**
   * Whether to run Sentinel + Critic after the generator returns. Most
   * regenerates want both. Pass `{sentinel:false, critic:false}` for
   * lightweight stages (e.g. prompts.download) where review is overkill.
   */
  postChecks?: { sentinel?: boolean; critic?: boolean }
  /**
   * When true, AWAIT the generator inline instead of scheduling it via
   * after(). Caller blocks until completion. Used by sync endpoints
   * (e.g. /api/projects/[id]/generate, /documentation/[docId]/polish)
   * that need the result before returning to the UI. Default false.
   */
  sync?: boolean
  /**
   * Optional override for the corpus retrieval query. When omitted, we
   * compose a default of `<stage> ; <first ~500 chars of inputSnapshot>`
   * which is enough to anchor retrieval to the user's idea + the stage
   * being generated. Override for cases where the caller has a richer
   * intent string (e.g. a freeform user prompt from the chat panel).
   */
  memoryQuery?: string
  /**
   * Limit which memory kinds get retrieved. Defaults to the broad
   * corpus that's useful for generation: validated patterns, exemplars,
   * anti-patterns, success case studies, plus personal context
   * (lessons, decisions, preferences). Stages that want a tighter cut
   * can pass e.g. ["pattern","exemplar"] for "give me inspiration only".
   */
  memoryKinds?: string[]
}

export interface NovaGeneratorExtras {
  /** Anthropic key the generator should use (BYOK > workspace > platform). */
  anthropicApiKey?: string
  /** Pre-rendered lessons block to splice into the system / user prompt. */
  lessonBlock:     string
  /**
   * Pre-rendered semantic-retrieval block. Top-K relevant patterns,
   * exemplars, anti-patterns, lessons, etc. from the workspace +
   * system corpus. Empty string if pgvector returned no hits or the
   * embedding call failed (fail-open — generation never blocks on
   * retrieval being healthy).
   */
  memoryBlock:     string
  /** Auth-source label for telemetry — "user" / "workspace" / "platform". */
  authSource:      "user" | "workspace" | "platform"
}

/**
 * Internal callers (the autopilot orchestrator) ask for synchronous execution
 * with an `x-nova-sync: 1` header on their loopback fetch.
 *
 * Why this exists: every stage endpoint except /prompts ran async, answered
 * 202 "queued", and did the work in after(). The orchestrator then asked the
 * database whether the artifact existed — immediately, before the worker had
 * even started — saw nothing, and filed "endpoint reported success but
 * produced no output" for the stage, which then blocked everything downstream.
 * Running inline for internal calls makes the response mean what the
 * orchestrator assumes it means: the work is done and written.
 *
 * User-facing calls are untouched — no header, still async, spinner + polling
 * behave exactly as before.
 */
async function internalSyncRequested(): Promise<boolean> {
  try {
    const h = await headers()
    return h.get("x-nova-sync") === "1"
  } catch {
    // Outside a request scope (cron, script). Nothing to read — stay async.
    return false
  }
}

export interface NovaPipelineResult {
  /** "queued" — async; "complete" — sync ran inline; "lock-conflict" — 409; "error" — 500 */
  status:    "queued" | "complete" | "lock-conflict" | "error"
  taskId?:   string
  reason?:   string
  /** Set when status === "lock-conflict" — caller can surface details. */
  existingTaskId?: string
  /** Set when status === "complete" — the generator's worker output. */
  output?:   Record<string, unknown>
}

/**
 * One-line wrap around any generator call. Returns immediately with the
 * NovaTask id — generator runs in background via after().
 */
export async function runWithNovaPipeline<TOutput extends Record<string, unknown>>(
  args: NovaPipelineRunArgs<TOutput>,
): Promise<NovaPipelineResult> {
  // ── 1. Pipeline lock — prevent two concurrent regenerates of same stage.
  const lock = await tryAcquirePipelineLock(args.ctx.projectId, args.stage)
  if (!lock.acquired) {
    return {
      status:         "lock-conflict",
      reason:         lock.reason,
      existingTaskId: lock.existing.taskId,
    }
  }

  // Everything from here — retrieval, the generator, Sentinel and the Critic,
  // whether inline or in after() — is one metered run of this stage: every
  // model call shares its id, and so does the stage's credit charge
  // (lib/ai/usage-context.ts, lib/credits/metered.ts).
  return meteredAction(
    { action: args.stage, userId: args.ctx.userId, workspaceId: args.ctx.workspaceId, projectId: args.ctx.projectId },
    () => runLockedStage(args),
  )
}

async function runLockedStage<TOutput extends Record<string, unknown>>(
  args: NovaPipelineRunArgs<TOutput>,
): Promise<NovaPipelineResult> {

  // ── 2. Resolve BYOK key (user > workspace > platform default).
  const auth = await resolveAnthropicAuth({
    userId:      args.ctx.userId,
    workspaceId: args.ctx.workspaceId,
  })

  // ── 3a. Load applicable lessons for this stage.
  // Returns empty when the project has none — cheap query.
  const lessons = await readTopK({
    workspaceId:  args.ctx.workspaceId,
    projectId:    args.ctx.projectId,
    stageContext: args.stage,
    limit:        5,
  }).catch(() => [])
  const lessonBlock = lessons.length > 0 ? renderLessonBlock(lessons) : ""

  // ── 3b. Semantic retrieval from corpus (Cursor-style "right context first").
  // Patterns + exemplars + anti-patterns + the user's own past lessons /
  // decisions / preferences, ranked by cosine similarity to the query.
  // Fail-open: if the embedder or pgvector is down, we just skip — the
  // pipeline continues with the v0 prompt + lessons block alone.
  const memoryQuery = composeMemoryQuery(args)
  const memoryHits = memoryQuery
    ? await searchForGeneration({
        query:       memoryQuery,
        userId:      args.ctx.userId,
        workspaceId: args.ctx.workspaceId,
        projectId:   args.ctx.projectId,
        kinds:       args.memoryKinds ?? DEFAULT_MEMORY_KINDS,
        limit:       6,
        // Tighter than the tool default (0.25) — we want signal, not noise,
        // because injected context is precious in the prompt budget.
        minSimilarity: 0.30,
      }).catch(e => {
        console.warn("[nova/pipeline] memory search failed (pipeline continues):", (e as Error)?.message)
        return []
      })
    : []
  const memoryBlock = memoryHits.length > 0
    ? renderMemoryBlock(memoryHits, { maxHits: 6 })
    : ""

  // ── 4. Create the NovaTask + register the background worker.
  const task = await createTask({
    projectId:   args.ctx.projectId,
    workspaceId: args.ctx.workspaceId,
    userId:      args.ctx.userId,
    kind:        `${args.stage}.regenerate`,
    input:       {
      ...(args.inputSnapshot ?? {}),
      authSource:     auth.source,
      lessonsCount:   lessons.length,
      memoryHitCount: memoryHits.length,
      memoryQueryLen: memoryQuery?.length ?? 0,
      pipelineWrap:   "v3",
    },
    sessionId:    args.ctx.sessionId,
  })

  // ── 5. Worker body — runs either inline (sync mode) or via after() (async).
  // An explicit args.sync always wins; otherwise an internal caller can ask
  // for inline execution via the x-nova-sync header (see internalSyncRequested).
  const runSync = args.sync ?? await internalSyncRequested()

  const extras: NovaGeneratorExtras = {
    anthropicApiKey: auth.isUserOwned ? auth.apiKey : undefined,
    lessonBlock,
    memoryBlock,
    authSource:      auth.source,
  }

  let inlineOutput: Record<string, unknown> | undefined

  const worker = runWithLifecycle(
    task.id,
    async () => {
      // ── 5a. The actual generator.
      const workerOutput = await args.generator(extras)
      // Capture output via closure so sync mode can return it (runWithLifecycle's
      // own return type is Promise<void>; we surface the data this way).
      inlineOutput = workerOutput as Record<string, unknown>

      // ── 5b. Sentinel (cheap rule-based checks). Default ON; opt-out for
      // lightweight stages by passing postChecks.sentinel = false.
      if (args.postChecks?.sentinel !== false) {
        void runSentinelForRegen({
          taskId:      task.id,
          kind:        `${args.stage}.regenerate`,
          projectId:   args.ctx.projectId,
          workspaceId: args.ctx.workspaceId,
          sessionId:   args.ctx.sessionId,
          userId:      args.ctx.userId,
          workerOutput: workerOutput as Record<string, unknown>,
        }).catch(e => console.warn("[nova/pipeline] sentinel failed:", (e as Error).message))
      }

      // ── 5c. Auto-Critic (model-based review). Default ON. Spawns a
      // sub-agent that returns PROCEED / REFINE / PIVOT.
      if (args.postChecks?.critic !== false) {
        void triggerCriticForRegen({
          taskId:           task.id,
          kind:             `${args.stage}.regenerate`,
          userId:           args.ctx.userId,
          workspaceId:      args.ctx.workspaceId,
          projectId:        args.ctx.projectId,
          parentSessionId:  args.ctx.sessionId,
          workerOutput:     workerOutput as Record<string, unknown>,
          // Advisory here: the stage already deliberated and passed the
          // consistency gate before saving. See auto-critic.ts autoRefine.
          autoRefine:       false,
        }).catch(e => console.warn("[nova/pipeline] critic failed:", (e as Error).message))
      }

      return workerOutput as Record<string, unknown>
    },
    { rethrow: runSync }
  )

  // ── 6. Surface the auth source for the response.
  void emitEvent({
    projectId: args.ctx.projectId,
    sessionId: args.ctx.sessionId,
    taskId:    task.id,
    type:      "nova.task.queued",
    severity:  "info",
    payload: {
      stage:      args.stage,
      authSource: auth.source,
      lessons:    lessons.length,
      via:        "pipeline-wrapper",
      mode:       runSync ? "sync" : "async",
    },
  })

  // ── 7. Sync vs async mode.
  if (runSync) {
    try {
      await worker
      if (!inlineOutput) {
        throw new Error(`Stage "${args.stage}" generator finished without producing output`)
      }
      return { status: "complete", taskId: task.id, output: inlineOutput }
    } catch (e) {
      return { status: "error", taskId: task.id, reason: e instanceof Error ? e.message : "worker failed" }
    }
  }
  after(worker)
  return { status: "queued", taskId: task.id }
}

// ─── HTTP helper for routes ───────────────────────────────────────────

/**
 * Convenience: convert a NovaPipelineResult into the shape every legacy
 * /api/projects/[id]/<stage> endpoint should return. UI just checks
 * res.ok so the body shape matters less than the status code.
 */
import { NextResponse } from "next/server"

export function pipelineResponse(result: NovaPipelineResult): NextResponse {
  if (result.status === "complete") {
    return NextResponse.json(
      { taskId: result.taskId, status: "complete", ...result.output },
      { status: 200 },
    )
  }
  if (result.status === "queued") {
    return NextResponse.json(
      { taskId: result.taskId, status: "queued", message: "Generation queued — Nova v3 pipeline (Sentinel + Critic + auto-refine + recovery)." },
      { status: 202 },
    )
  }
  if (result.status === "lock-conflict") {
    return NextResponse.json(
      {
        error:   "Another generation for this stage is already running.",
        details: result.reason,
        existingTaskId: result.existingTaskId,
      },
      { status: 409 },
    )
  }
  return NextResponse.json(
    { error: result.reason ?? "Pipeline error" },
    { status: 500 },
  )
}

// Quietly used by db imports above — keep here so the file is portable
// without callers needing to also import db.
void db

// ── Helpers ─────────────────────────────────────────────────────────────

/**
 * Default kinds for retrieval — what's load-bearing for plan generation.
 * Anti-patterns sit alongside patterns/exemplars because "what failed for
 * similar ideas" is just as informative as "what worked." Lessons and
 * decisions cover the user-personal context.
 */
const DEFAULT_MEMORY_KINDS = [
  "pattern",
  "exemplar",
  "anti_pattern",
  "case_success",
  "lesson",
  "decision",
  "preference",
  "founder_note",
]

/**
 * Compose the retrieval query string. When the caller passes
 * `memoryQuery` we use it as-is. Otherwise we synthesise:
 *
 *   "<stage> for <truncated inputSnapshot json>"
 *
 * which gives the embedding model both the stage signal (architecture
 * vs features vs pricing) and the actual idea content. Capped so we
 * never spend tokens on enormous JSON dumps.
 */
function composeMemoryQuery<T>(args: NovaPipelineRunArgs<T>): string | null {
  if (args.memoryQuery && args.memoryQuery.trim().length > 0) {
    return args.memoryQuery.trim().slice(0, 500)
  }
  const stageLabel = args.stage.replace(/_/g, " ")
  const snap = args.inputSnapshot
  if (!snap) return stageLabel
  let serialised: string
  try {
    serialised = JSON.stringify(snap)
  } catch {
    return stageLabel
  }
  // Trim to ~480 chars so combined query stays under embedder's sweet spot.
  const trimmed = serialised
    .replace(/[\s\n\r\t]+/g, " ")
    .slice(0, 480)
  return `${stageLabel} for ${trimmed}`
}
