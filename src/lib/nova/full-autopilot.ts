/**
 * Full first-version autopilot — fixes the gap where the legacy "Generate
 * All" only ran 8 of 14 stages. Adds Research → Analysis BEFORE the core
 * 8 (so architecture / features get real market context), and Decisions
 * + Event Flows + Initiatives + Release Planning AFTER (the cross-cutting
 * artifacts).
 *
 * Strategy: HTTP-internal calls to each per-page endpoint. They're all
 * already v3-wrapped (Sentinel + Critic + recovery + lessons + BYOK), so
 * each stage gets the full Nova quality stack — no logic duplication here.
 *
 * Skip-if-exists: when `skipExisting` is true, snapshot project state
 * and skip stages whose isComplete check passes. UI shows skipped count.
 */

import { failureReason } from "@/lib/ai/coerce"
import { db } from "@/lib/db"
import { reportError } from "@/lib/observability/report"
import {
  AUTOPILOT_FULL_ORDER,
  STAGE_DEPS,
  prettyLabel,
  planAutopilotRun,
  snapshotProjectStages,
  type GenerationStage,
} from "./dependencies"

/**
 * Emit a BuildEvent so the AutoPilotButton's polling client (it reads
 * autopilot_<step> events from /api/projects/[id]/autopilot?since=...)
 * can render per-stage progress in the modal.
 */
async function emitStep(
  projectId: string,
  stage:    GenerationStage,
  status:   "running" | "success" | "error" | "skipped",
  meta?:    Record<string, unknown>,
): Promise<void> {
  // Map the dependency-stage key to the existing autopilot_<key> convention
  // so the legacy polling client keeps working without UI changes.
  await db.buildEvent.create({
    data: {
      projectId,
      type: `autopilot_${stage}`,
      // Polling client treats "skipped" the same as "success" for progress
      // counting — both = "this stage isn't in flight."
      status: status === "skipped" ? "success" : status,
      meta: { ...(meta ?? {}), ...(status === "skipped" ? { skipped: true } : {}) },
    },
  }).catch(() => { /* logging never blocks pipeline */ })
}

export interface FullAutopilotOptions {
  /** Skip stages that already have a complete version. Default true. */
  skipExisting?: boolean
  /** Cookie + base URL for HTTP-internal calls back into our own routes. */
  baseUrl: string
  cookie:  string
  /** Subset of stages to run. Default = full order. */
  only?:   GenerationStage[]
  /** Triggering user ID for attribution and email dispatch. */
  userId?: string
}

export interface FullAutopilotResult {
  ran:      Array<{ stage: GenerationStage; status: "ok" | "failed" | "skipped" | "blocked"; httpStatus: number; reason?: string; attempts?: number }>
  totalMs:  number
}

// Map a GenerationStage → the route path under /api/projects/[id]
// that triggers its generation.
const STAGE_ROUTE: Partial<Record<GenerationStage, string>> = {
  research:           "research",
  analysis:           "analysis",
  // Its own endpoint since 2026-10-02. It used to be the legacy /generate
  // route, which also rebuilt architecture, features, phases and prompts and
  // charged the 150-credit bundle — then this loop rebuilt and charged them
  // again.
  product_definition: "product-definition",
  architecture:       "architecture",
  features:           "features",
  tech_design:        "technical-design",
  phases:             "phases",
  event_flows:        "event-flows",
  decisions:          "decisions",
  initiatives:        "initiatives",
  release_planning:   "release-planning",
  frontend_blueprint: "frontend-blueprint",
  prompts:            "prompts",
  documentation:      "documentation",
}

// Some endpoints expect specific bodies (decisions/initiatives need
// {generate: true} to trigger the AI path; documentation needs a docType).
/** Stages now run INLINE for internal calls (see the x-nova-sync header on the
 *  fetch below), so this timeout has to cover the slowest generation rather than
 *  a queue acknowledgement. /prompts alone caps its generator at 900s, so sit
 *  outside that. These calls go over loopback, so the reverse proxy's own
 *  ceiling does not apply. */
const STAGE_FETCH_TIMEOUT_MS = 960_000

/** A stage that still answers 202 is working in the background. Poll the
 *  database instead of declaring failure the moment the response lands — that
 *  instant check is what turned every async stage into a false failure. */
const QUEUED_GRACE_MS = 300_000
const QUEUED_POLL_MS  = 5_000

/** Attempts per stage, counting the first. Only transient failures that also
 *  produced nothing are retried — see the loop for why that pairing matters. */
const STAGE_MAX_ATTEMPTS = 3
const STAGE_RETRY_BACKOFF_MS = 4_000

const STAGE_BODY: Partial<Record<GenerationStage, Record<string, unknown>>> = {
  decisions:     { generate: true },
  initiatives:   { generate: true },
  documentation: { type: "prd" }, // start with PRD; user can polish/regenerate others
}

/**
 * Did this stage actually produce its artifact? Asked of the database, not of
 * the HTTP response.
 *
 * The two are not the same thing, and the difference is what broke a real run.
 * A stage can answer 200 and leave nothing behind, and — more often — it can
 * finish its work perfectly and still fail to deliver the response, because
 * the socket timed out or the container was replaced mid-generation. Trusting
 * the response alone means the first case poisons every downstream stage with
 * a phantom success, and the second throws away completed work and charges the
 * customer to redo it.
 */
async function stageProduced(projectId: string, stage: GenerationStage): Promise<boolean> {
  try {
    const snap = await snapshotProjectStages(projectId)
    return snap.find(s => s.stage === stage)?.isComplete === true
  } catch {
    // Cannot tell — say no. A retry that turns out to be unnecessary is
    // cheaper than declaring success we cannot see.
    return false
  }
}

/**
 * Wait for a queued stage to write its artifact, polling the database until the
 * budget runs out. Used only when a stage answered 202 — a background worker is
 * running and the only honest way to know whether it finished is to look.
 */
async function waitForStageOutput(
  projectId: string,
  stage:     GenerationStage,
  budgetMs:  number,
): Promise<boolean> {
  const deadline = Date.now() + budgetMs
  while (Date.now() < deadline) {
    await new Promise(r => setTimeout(r, QUEUED_POLL_MS))
    if (await stageProduced(projectId, stage)) return true
  }
  return false
}

/** HTTP statuses worth trying again. A 422 means the request was understood
 *  and refused on its merits — repeating it changes nothing. */
function isTransient(httpStatus: number): boolean {
  return httpStatus === 0 || httpStatus === 429 || httpStatus >= 500
}

export async function runFullAutopilot(
  projectId: string,
  options:   FullAutopilotOptions,
): Promise<FullAutopilotResult> {
  const startedAt = Date.now()
  const skipExisting = options.skipExisting !== false

  // Project owner context so a studio failure can be recorded in /admin/errors
  // + emailed to the founder (deduped by fingerprint → one report per cause,
  // not one per failing studio).
  const proj = await db.project.findUnique({
    where:  { id: projectId },
    select: { workspaceId: true, workspace: { select: { ownerId: true } } },
  }).catch(() => null)

  const order = options.only ?? AUTOPILOT_FULL_ORDER
  const snapshot = skipExisting ? await snapshotProjectStages(projectId) : []
  // A stage is skipped only when it exists, is not stale, and nothing it
  // reads is being regenerated earlier in this run (planAutopilotRun).
  const plan = planAutopilotRun(snapshot, order, skipExisting)
  const skipSet = new Set(plan.skip)

  const ran: FullAutopilotResult["ran"] = []

  // Stages that did not produce output in THIS run, either because they
  // failed or because something they needed failed. A stage in here cannot
  // give a downstream stage its input, so anything depending on it is
  // blocked rather than attempted.
  const unavailable = new Set<GenerationStage>()

  for (const stage of order) {
    if (skipSet.has(stage)) {
      ran.push({ stage, status: "skipped", httpStatus: 0, reason: "already exists" })
      await emitStep(projectId, stage, "skipped", { reason: "already exists" })
      continue
    }
    // ── Do not run a stage whose inputs never got produced ─────────────
    // The orchestrator used to march on through every remaining stage after
    // a failure. The comment said it would "continue with downstream stages
    // that don't depend on this one", but nothing actually checked that, so
    // a single early failure produced a cascade: each dependent stage ran,
    // was rejected 422 by enforceStageDeps, and filed its own error report.
    // The founder then saw "documentation failed — missing dependencies",
    // which is a symptom several steps removed from the real cause, while
    // the stage that actually broke was buried among the noise.
    const blockedBy = (STAGE_DEPS[stage] ?? []).filter(d => unavailable.has(d))
    if (blockedBy.length > 0) {
      const reason = `needs ${blockedBy.map(prettyLabel).join(", ")}, which did not complete in this run`
      unavailable.add(stage)   // its own dependents are blocked too
      ran.push({ stage, status: "blocked", httpStatus: 0, reason })
      await emitStep(projectId, stage, "skipped", { reason, blockedBy })
      // Deliberately no reportError: this stage did nothing wrong, and one
      // real cause should produce one alert, not one per downstream stage.
      continue
    }

    const route = STAGE_ROUTE[stage]
    if (!route) {
      ran.push({ stage, status: "skipped", httpStatus: 0, reason: "no route mapped" })
      await emitStep(projectId, stage, "skipped", { reason: "no route mapped" })
      continue
    }

    // Tell the UI a stage just started — flips its row to the spinning state.
    await emitStep(projectId, stage, "running")

    const url  = `${options.baseUrl}/api/projects/${projectId}/${route}`
    const body = STAGE_BODY[stage] ?? {}

    // ── Attempt → verify → retry ──────────────────────────────────────
    // A stage is only finished when its artifact exists, not when a response
    // says so. Each attempt therefore ends by asking the database. That one
    // change makes both failure modes recoverable: work that completed but
    // whose response was lost is recognised as done instead of being redone
    // at the customer's expense, and a response that claimed success while
    // writing nothing no longer poisons everything downstream.
    let status:     "ok" | "failed" = "failed"
    let httpStatus  = 0
    let reason: string | undefined
    let attempt     = 0

    while (attempt < STAGE_MAX_ATTEMPTS) {
      attempt++
      try {
        const res = await fetch(url, {
          // Outlast the server deliberately. Stage endpoints run to
          // maxDuration = 300s and undici's default fetch timeout is also
          // 300s, so both sides used to expire at the same instant — and when
          // the client won that race it threw a bare "fetch failed" with
          // nothing to say it had been a timeout.
          signal:  AbortSignal.timeout(STAGE_FETCH_TIMEOUT_MS),
          method:  "POST",
          headers: {
            "Content-Type": "application/json",
            // Forward the user's session cookie so the inner endpoint
            // passes verifyProjectOwnership.
            cookie: options.cookie,
            // Run the generation INLINE instead of queueing it via after().
            // Without this the endpoint answers 202 before doing any work, and
            // the produced-check below sees an empty database every time.
            "x-nova-sync": "1",
          },
          body: JSON.stringify(body),
        })
        httpStatus = res.status
        // The line that says what went wrong, not the first 200 characters of
        // a Prisma dump (which kept the record and lost the reason).
        reason = res.ok ? undefined : await res.text().then(t => failureReason(t)).catch(() => `HTTP ${res.status}`)
      } catch (e) {
        const isTimeout = e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError")
        httpStatus = 0
        reason = isTimeout
          ? `stage did not respond within ${Math.round(STAGE_FETCH_TIMEOUT_MS / 1000)}s`
          : e instanceof Error ? `${e.name}: ${e.message}` : "fetch failed"
      }

      // The database is the authority, whatever the response said.
      let produced = await stageProduced(projectId, stage)

      // Two cases where the work is probably still running and the honest
      // answer is "wait and look again", not "declare failure":
      //   202 — accepted and queued (a route that did not honour the sync
      //         header, or one that queues deliberately).
      //   0   — no HTTP status: our fetch timed out or the socket was closed.
      //         Node closes an idle request at its own requestTimeout while the
      //         handler keeps running in the same process, so the artifact can
      //         still land seconds later. Retrying immediately would pay for the
      //         same generation twice.
      if (!produced && (httpStatus === 202 || httpStatus === 0)) {
        await emitStep(projectId, stage, "running", { waiting: true, httpStatus })
        produced = await waitForStageOutput(projectId, stage, QUEUED_GRACE_MS)
      } else if (!produced && httpStatus >= 200 && httpStatus < 300) {
        // Brief grace poll in case database commit / replication is slightly delayed
        produced = await waitForStageOutput(projectId, stage, 8_000)
      }

      if (produced) {
        status = "ok"
        if (!httpStatus || httpStatus >= 400) {
          // The work landed even though the call did not come back cleanly.
          reason = `recovered: ${reason ?? "call failed"} — but the stage did produce its output`
        } else {
          reason = undefined
        }
        break
      }

      if (httpStatus >= 200 && httpStatus < 300) {
        // If an endpoint returned 200 but produced nothing, retry if under STAGE_MAX_ATTEMPTS
        if (httpStatus === 200 && attempt < STAGE_MAX_ATTEMPTS) {
          reason = "endpoint reported 200 but produced no output — retrying"
          await emitStep(projectId, stage, "running", { retrying: attempt, reason })
          await new Promise(r => setTimeout(r, STAGE_RETRY_BACKOFF_MS * attempt))
          continue
        }
        reason = httpStatus === 202
          ? `queued but produced no output within ${Math.round(QUEUED_GRACE_MS / 1000)}s`
          : "endpoint reported success but produced no output"
        break
      }

      if (!isTransient(httpStatus) || attempt >= STAGE_MAX_ATTEMPTS) break

      // Transient and nothing was produced — worth another go.
      await emitStep(projectId, stage, "running", { retrying: attempt, reason })
      await new Promise(r => setTimeout(r, STAGE_RETRY_BACKOFF_MS * attempt))
    }

    ran.push({ stage, status, httpStatus, reason, ...(attempt > 1 ? { attempts: attempt } : {}) })
    await emitStep(projectId, stage, status === "ok" ? "success" : "error", {
      httpStatus,
      ...(reason ? { reason } : {}),
      ...(attempt > 1 ? { attempts: attempt } : {}),
    })

    if (status !== "ok") {
      unavailable.add(stage)
      void reportError({
        level: "error", kind: "job",
        message: `Build studio "${stage}" failed after ${attempt} attempt(s)${httpStatus ? ` (HTTP ${httpStatus})` : ""}: ${reason ?? "unknown"}`,
        route: `projects/autopilot/${stage}`,
        projectId, workspaceId: proj?.workspaceId ?? null, userId: proj?.workspace?.ownerId ?? null,
        ...(httpStatus ? { statusCode: httpStatus } : {}),
        meta: { stage, httpStatus, attempts: attempt },
      })
    }
  }

  // Final completion / failure event so the polling client can flip
  // the modal to the done/error state.
  const failedCount = ran.filter(r => r.status === "failed").length
  await db.buildEvent.create({
    data: {
      projectId,
      type: failedCount > 0 ? "autopilot_failed" : "autopilot_complete",
      status: failedCount > 0 ? "error" : "success",
      meta: {
        okCount:      ran.filter(r => r.status === "ok").length,
        skippedCount: ran.filter(r => r.status === "skipped").length,
        // Reported separately from failures: a blocked stage never ran and
        // never went wrong — it was waiting on something that did. Rolling
        // the two together is what made a single failure look like six.
        blockedCount: ran.filter(r => r.status === "blocked").length,
        failedCount,
        totalMs:      Date.now() - startedAt,
      },
    },
  }).catch(() => {})

  // Fire blueprint-ready email if the automated full/core pipeline succeeded.
  // Negative constraint: Only fires on full automated pipeline runs (never on manual single-stage runs).
  if (failedCount === 0 && (!options.only || options.only.length >= 4)) {
    const { sendBlueprintReadyEmail } = await import("./blueprint-notification")
    sendBlueprintReadyEmail({
      projectId,
      userId: options.userId,
    }).catch((err) => {
      console.warn(`[autopilot] ${projectId} blueprint email failed:`, (err as Error)?.message)
    })
  }

  return { ran, totalMs: Date.now() - startedAt }
}
