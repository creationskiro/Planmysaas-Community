/**
 * POST /api/ideas/[id]/run-v2
 * ───────────────────────────────────────────────────────────────────────────
 * Phase C.3 of the v2 rebuild (2026-05-18). Unified replacement for the
 * three old endpoints (/run-quick, /run-full, /run-upgrade). One route,
 * kind-aware via `Idea.kind`:
 *
 *   • Greenfield ideas (kind="new")  → runs the 25 greenfield sections
 *   • Upgrade ideas    (kind="upgrade") → runs the 5 U.1–U.5 sections
 *
 * Distinguishing v1 from v2:
 *   • v1 charged upfront-flat per tier (100/1200/100). v2 charges PER
 *     SECTION as the orchestrator reaches it.
 *   • v1 had separate routes per tier. v2 has one route, dispatches by
 *     `Idea.kind`.
 *   • v1 caller passed `body.tier`. v2 ignores body — kind is on the Idea.
 *
 * Resume semantics:
 *   • If the idea has any sections at status "pending" (e.g. previous run
 *     stopped at insufficient credits), invoking this route again resumes
 *     from the first pending section. Completed sections are skipped (no
 *     recharge). Failed sections stay failed unless `retryFailed=true`.
 *
 * Request body (optional):
 *   { retryFailed?: boolean }   // if true, failed/blocked rows reset → pending
 *
 * Response:
 *   202 — generation spawned/resumed in background
 *   200 (idempotent: true) — already running or finished
 *   401 — unauthenticated
 *   403 — email unverified
 *   404 — idea not found / no workspace access
 *   409 — status doesn't allow a run from here (rare; usually self-resolves)
 *
 * Failure semantics: 402 (insufficient credits) is NOT returned from this
 * route — the orchestrator handles credit exhaustion gracefully mid-run
 * by pausing. Use `/api/ideas/[id]/run-v2` again after topup to resume.
 */

import { NextRequest, NextResponse } from "next/server"
import { after } from "next/server"
import { db } from "@/lib/db"
import { gateIdeaRunRequest, enforceDailyValidationLimit } from "@/lib/idea-validation/run-gate"
// V2 orchestrator kept imported-but-unused for the moment: in-flight V2 runs
// from before 2026-05-28 still exist in the DB. Dropping the import would
// require a separate cleanup pass + admin migration. Leave for now.
//
// eslint-disable-next-line @typescript-eslint/no-unused-vars
import { runIdeaPipelineV2 } from "@/lib/idea-validation/orchestrator-v2"
import { claimDeadRun, runValidationGuarded } from "@/lib/idea-validation/dispatch-run"
import { getKeyStatus } from "@/lib/ai/user-keys"
import { releaseOrphanedSections, runLiveness } from "@/lib/idea-validation/run-recovery"
import { generateIdeaTitle } from "@/lib/idea-validation/title-generator"
import { meteredAction } from "@/lib/ai/usage-context"
import {
  type IdeaStatus,
  type UpgradeIntakeAnswers,
} from "@/lib/idea-validation/types"

export const runtime = "nodejs"
export const maxDuration = 30  // synchronous part only; orchestrator runs in after()

// Statuses where invoking this endpoint is a no-op (return current state).
// Mirrors v1's tier-specific sets but unified — any "running" or "done" or
// "promoted" state means "don't re-spawn".
const ALREADY_HANDLED: ReadonlySet<IdeaStatus> = new Set([
  "quick_running",
  "full_running",
  "upgrade_running",
  "quick_done",
  "full_done",
  "upgrade_done",
  "promoted",
])

// Statuses from which a v2 run can be (re-)started.
//   - draft / intake_complete: fresh first-run
//   - Any "_done" or "_running" state is rejected via ALREADY_HANDLED above
//   - We DO accept `intake_complete` even mid-pipeline because that's how
//     orchestrator-v2 marks "ran out of credits before any section finished" —
//     the user tops up and we want them to resume from here.
const ELIGIBLE_TO_START: ReadonlySet<IdeaStatus> = new Set([
  "draft",
  "intake_complete",
])

interface PostBody {
  /** Run on the founder's own Anthropic key (Settings → Your AI key): the
   *  model calls are billed to them by Anthropic, each section costs the flat
   *  own-AI step fee. Omitted → the founder's "use my key" setting. */
  ownKey?: boolean
  retryFailed?: boolean
  // Targeted re-run: specific already-complete sections whose inputs changed
  // (flagged `stale` by a context edit). Reset to pending + regenerated,
  // downstream completed sections are left as-is (the affected set is curated
  // to already include the important dependents like the verdict). Charged
  // per section like any run; exempt from the daily-validation ceiling since
  // it's refreshing existing paid work, not a fresh validation.
  // Each entry is either a section key (plain re-run) or { key, feedback } —
  // the feedback is a free-text refinement instruction ("tighten persona to
  // droppers only") threaded into that section's draft-stage prompt. This is
  // the section-level "discuss & improve" path.
  reRunSections?: (string | { key: string; feedback?: string })[]
  // Full re-validate in place: regenerate the WHOLE report within this same
  // Idea (no clone into a new Idea row) and snapshot it as a new "Re-validated"
  // report version. Counts against the daily ceiling like a fresh full run.
  revalidate?: boolean
}

export async function POST(
  req: NextRequest,
  ctx: { params: Promise<{ id: string }> },
) {
  // ── 1. Auth ──────────────────────────────────────────────────────────
  const gate = await gateIdeaRunRequest(ctx)
  if (!gate.ok) return gate.response
  const { userId, ideaId } = gate

  // ── 2. Parse body (lenient — body is optional) ───────────────────────
  let body: PostBody = {}
  try {
    body = await req.json() as PostBody
  } catch {
    // empty body is fine — route works without it
  }
  const retryFailed = body.retryFailed === true
  // Accept both shapes: "key" (plain re-run) and { key, feedback } (refine).
  const reRunRaw: string[] = []
  const feedbackByKey: Record<string, string> = {}
  if (Array.isArray(body.reRunSections)) {
    for (const item of body.reRunSections) {
      if (typeof item === "string" && item.length > 0) {
        reRunRaw.push(item)
      } else if (item && typeof item === "object" && typeof item.key === "string" && item.key.length > 0) {
        reRunRaw.push(item.key)
        if (typeof item.feedback === "string" && item.feedback.trim().length > 0) {
          feedbackByKey[item.key] = item.feedback.trim().slice(0, 2000)
        }
      }
    }
  }
  const reRunRequested = [...new Set(reRunRaw)].slice(0, 60)
  const isReRun = reRunRequested.length > 0
  // Full re-validate ignores any targeted list — it regenerates everything.
  const revalidate = body.revalidate === true && !isReRun

  // ── 3. Fetch + workspace gate. Only the idea's creator can run validation
  //      (same rule as v1). Membership is via Workspace.OR(owner, member).
  const idea = await db.idea.findFirst({
    where: {
      id:        ideaId,
      deletedAt: null,
      userId,
      workspace: {
        deletedAt: null,
        OR: [
          { ownerId: userId },
          { members: { some: { userId } } },
        ],
      },
    },
    select: {
      id:            true,
      workspaceId:   true,
      rawInput:      true,
      intakeAnswers: true,
      status:        true,
      kind:          true,
      updatedAt:     true,
    },
  })
  if (!idea) {
    return NextResponse.json({ error: "Idea not found" }, { status: 404 })
  }

  // Own key: asked for in the body, else the founder's setting (Settings →
  // Your AI, on once a key is saved). Asked for and missing → refuse, never
  // quietly run on ours instead.
  const savedKey = await getKeyStatus(userId)
  const ownKey = typeof body.ownKey === "boolean" ? body.ownKey : !!savedKey?.useForRuns
  if (ownKey && !savedKey) {
    return NextResponse.json(
      { error: "Add your Anthropic API key in Settings → Your AI key first, or run on Plan My SaaS credits.", code: "own_key_missing" },
      { status: 409 },
    )
  }

  // Validate targeted re-run keys: the section must belong to THIS idea (so a
  // bad client can never reset arbitrary rows) and must not be mid-flight.
  //
  // This used to require `status: "complete"`, which quietly made the cheap
  // per-section path unavailable in the case that needs it most. When a run
  // stops early — credits exhausted, a failure, a user pause — the sections it
  // never reached stay `pending`, and a pending section could not be targeted
  // at all. The only remaining option was a full re-validate: every section
  // regenerated, roughly 1500 credits, to fill in one ~35-credit gap. Robert
  // Park hit exactly this (Sep 2026) with a single `pending` section left on an
  // otherwise finished report, and no way to run just it.
  //
  // `generating` is the only status excluded now: that section is already in
  // flight and resetting it would double-run it.
  let reRunKeys: string[] = []
  if (isReRun) {
    const rows = await db.ideaSection.findMany({
      where: {
        ideaId:     idea.id,
        sectionKey: { in: reRunRequested },
        status:     { notIn: ["generating"] },
      },
      select: { sectionKey: true },
    })
    reRunKeys = rows.map((r) => r.sectionKey)
    if (reRunKeys.length === 0) {
      return NextResponse.json(
        { error: "No re-runnable sections in the request — they must belong to this idea and not already be generating." },
        { status: 400 },
      )
    }
  }
  const reRun = reRunKeys.length > 0

  const status = idea.status as IdeaStatus
  const kind   = (idea.kind === "upgrade" ? "upgrade" : "new") as "new" | "upgrade"
  // A promoted idea can be re-run in place (to refresh stale sections) without
  // losing its "promoted" state — the orchestrator restores it at the end and
  // the project keeps its own snapshot regardless.
  const wasPromoted = status === "promoted"

  // ── 4. Idempotency / re-entry rules ────────────────────────────────────
  //
  // The "_running" statuses always short-circuit — a pipeline is in flight
  // and double-spawning would clash. The "_done" / "promoted" statuses
  // normally short-circuit too… UNLESS the client explicitly asks for a
  // failed-section resume (`retryFailed: true`). In that case the run is
  // EXACTLY the state we want to retry from: it ended with some sections
  // failed, and the founder hit "Continue" to drive them to completion.
  //
  // Without this bypass the route would 200-idempotent silently and the UI
  // would refresh to no effect — the founder sees a dead button, which is
  // exactly the bug the user hit on 2026-05-24.
  const isRunning = status.endsWith("_running")

  // Stale-running recovery. A pipeline whose background process died (a
  // deploy, a restart) never resets its status, and it usually dies with a
  // section left "running" — which the old check read as proof of life, so
  // Retry answered "already in progress" forever (prod, 2026-10-06). Dead =
  // this server is not running it and nothing moved for DEAD_AFTER_MS
  // (run-recovery.ts). Its interrupted sections are refunded and reset.
  let staleRunningRecovery = false
  if (isRunning) {
    const live = await runLiveness(idea.id, idea.updatedAt.getTime())
    if (live.dead && await claimDeadRun(idea.id, idea.updatedAt, status)) {
      staleRunningRecovery = true
      const rel = await releaseOrphanedSections({ ideaId: idea.id, workspaceId: idea.workspaceId, userId })
      console.warn(`[run-v2] ${idea.id} recovering dead ${status} (idle ~${Math.round((live.idleMs ?? 0) / 60000)}m; released ${rel.released.join(",") || "none"}; refunded ${rel.refunded})`)
    }
  }

  if (isRunning && !staleRunningRecovery) {
    return NextResponse.json(
      {
        ok:         true,
        idempotent: true,
        ideaId:     idea.id,
        status,
        message:    "Report generation already in progress.",
      },
      { status: 200 },
    )
  }
  if (ALREADY_HANDLED.has(status) && !retryFailed && !reRun && !revalidate) {
    return NextResponse.json(
      {
        ok:         true,
        idempotent: true,
        ideaId:     idea.id,
        status,
        message:    "Report already generated. Open it to view.",
      },
      { status: 200 },
    )
  }

  // ── 5. Status check ──────────────────────────────────────────────────
  //
  // Eligible to start fresh: draft / intake_complete. Eligible to resume
  // (retryFailed=true): also any *_done state — that's literally the state
  // a finished-with-failures pipeline lands in, and resume is what the
  // founder is asking for.
  const eligibleForResume =
    ((retryFailed || reRun || revalidate) && (status === "quick_done" || status === "full_done" || status === "upgrade_done" || status === "promoted"))
    || staleRunningRecovery   // a dead *_running pipeline is always resumable

  if (!ELIGIBLE_TO_START.has(status) && !eligibleForResume) {
    return NextResponse.json(
      { error: `Cannot start validation from status "${status}".` },
      { status: 409 },
    )
  }

  // ── 5b. Plan-tier daily ceiling (R6 — free-tier abuse mitigation).
  //       Runs AFTER idempotency + eligibility so retries/idempotent calls
  //       never burn quota. Workspace-scoped: members of a team share one
  //       budget. Returns 429 with structured `code: "daily_limit_reached"`.
  //
  // EXEMPTION: resume-failed (retryFailed=true) does NOT count against the
  // daily ceiling. The founder already paid one daily slot for the original
  // run; making them wait 24h to finish a pipeline that errored mid-flight
  // (Anthropic API blip, schema miss, etc.) would be punishing them for our
  // failures, not theirs. Per-section credit charges still gate cost — the
  // ceiling is for fresh-validation abuse, not finishing existing work.
  if (!retryFailed && !staleRunningRecovery && !reRun) {
    const dailyGate = await enforceDailyValidationLimit({ workspaceId: idea.workspaceId })
    if (!dailyGate.allowed) return dailyGate.response
  }

  console.log(
    `[run-v2] ${idea.id} kind=${kind} status=${status} retryFailed=${retryFailed} → dispatching pipeline`,
  )

  // ── 6. Kind-specific intake validation. Upgrade requires a non-trivial
  //      upgradeGoal (re-validates the v1 run-upgrade gate, since we now
  //      route both kinds through this endpoint).
  if (kind === "upgrade") {
    const upgradeIntake = idea.intakeAnswers as unknown as UpgradeIntakeAnswers | null
    if (!upgradeIntake?.upgradeGoal || upgradeIntake.upgradeGoal.trim().length < 40) {
      return NextResponse.json(
        {
          error:
            "Upgrade analysis requires a clear upgrade goal (≥40 chars). Edit the idea's intake and try again.",
        },
        { status: 409 },
      )
    }
  }

  // ── 7. Flip Idea.status to the matching "running" state before dispatch.
  //      Orchestrator-v2 will also call update() but we want SSE listeners
  //      to see the flip immediately rather than waiting for the first
  //      section's row to land.
  //
  //      Resume cleanup — if the idea was previously paused (either by the
  //      user via /pause or by the credit-exhaustion pathway), clear the
  //      pause flag from the report metadata so the UI doesn't lingeringly
  //      treat this as paused. The flag's data shape matches both write
  //      sites (orchestrator + /pause), so this single clear covers both.
  const runningStatus: IdeaStatus = kind === "upgrade" ? "upgrade_running" : "full_running"
  const reportField = kind === "upgrade" ? "quickReport" : "fullReport"
  const priorReport = await db.idea.findUnique({
    where: { id: idea.id },
    select: { [reportField]: true },
  }).catch(() => null) as { fullReport?: Record<string, unknown> | null; quickReport?: Record<string, unknown> | null } | null
  const priorBlob = (priorReport ? (kind === "upgrade" ? priorReport.quickReport : priorReport.fullReport) : null) as Record<string, unknown> | null
  const clearedBlob = priorBlob
    ? (() => {
        const { ranOutOfCredits: _r, userPausedAt: _u, ...rest } = priorBlob as { ranOutOfCredits?: boolean; userPausedAt?: string } & Record<string, unknown>
        void _r; void _u
        return rest
      })()
    : null
  await db.idea.update({
    where: { id: idea.id },
    data:  {
      status:        runningStatus,
      runKeySource:  ownKey ? "user" : null,
      ...(clearedBlob !== null ? { [reportField]: clearedBlob } : {}),
    },
  }).catch(() => null)

  // ── 7b. Fire-and-forget title auto-generation (Phase X UX, 2026-05-24).
  //        Idea.title backfills the directory row label so the user sees
  //        "AI tax assistant for Indian CAs" instead of a 60-char rawInput
  //        substring. Runs in parallel with the pipeline; if the row already
  //        has a non-empty title we skip (user-edited titles win).
  after(async () => {
    try {
      const fresh = await db.idea.findUnique({
        where:  { id: idea.id },
        select: { title: true },
      })
      if (fresh?.title && fresh.title.trim().length > 0) return
      // Its own run, never charged — a byproduct of the validation, whose
      // price covers it (well under $0.01).
      const result = await meteredAction(
        { action: "idea-validation.title", workspaceId: idea.workspaceId, userId, ideaId: idea.id },
        () => generateIdeaTitle(idea.rawInput),
      )
      if (result.title) {
        await db.idea.update({
          where: { id: idea.id },
          data:  { title: result.title },
        }).catch(() => null)
      }
    } catch (e) {
      console.warn(
        `[run-v2] title gen failed (non-fatal) for ${idea.id}:`,
        (e as Error)?.message,
      )
    }
  })

  // ── 8. Spawn the pipeline in the background. `after()` returns BEFORE
  //      the orchestrator finishes, so the HTTP response lands in <500ms
  //      and the client switches over to SSE.
  //
  // 2026-05-28: V3 is the ONLY pipeline now. The /run-v2 route name kept
  // for backward-compat with existing client code; internally it dispatches
  // to runIdeaPipelineV3. V2 orchestrator code stays in the repo for
  // reference + resumes of pre-2026-05-28 in-flight runs, but no new run
  // ever hits it. A/B routing layer removed. Single workflow, one quality.
  console.log(`[run-v2] ${idea.id} dispatching to V3 pipeline (single-workflow mode)`)
  after(() => runValidationGuarded({
    ideaId:        idea.id,
    workspaceId:   idea.workspaceId,
    userId,
    rawInput:      idea.rawInput,
    intakeAnswers: idea.intakeAnswers,
    kind,
    // Recovering a dead run also resets failed+blocked → pending so the
    // leftover sections re-run, same as an explicit retry.
    retryFailedAndBlocked: retryFailed || staleRunningRecovery,
    // Targeted re-run: reset exactly these already-complete sections back to
    // pending (clearing their stale flag) so they regenerate with the edited
    // intake. Empty for a normal run/resume.
    reRunSectionKeys: reRun ? reRunKeys : undefined,
    // Full re-validate: regenerate the whole report in place (new
    // "Re-validated" report version, no Idea clone).
    fullReValidate: revalidate,
    // Per-section free-text refinement instructions, filtered to the sections
    // actually being re-run. Threaded into each section's draft.
    reRunFeedback: reRun
      ? Object.fromEntries(reRunKeys.filter((k) => feedbackByKey[k]).map((k) => [k, feedbackByKey[k]]))
      : undefined,
    // Preserve "promoted" across an in-place re-run instead of ending on
    // full_done — the idea stays promoted, project snapshot untouched.
    keepPromoted: wasPromoted,
    ownKey,
  }))

  // ── 9. Respond — generation is in flight. Client opens SSE on streamUrl.
  return NextResponse.json(
    {
      ok:         true,
      idempotent: false,
      ideaId:     idea.id,
      status:     runningStatus,
      kind,
      retryFailed,
      reRunSections: reRun ? reRunKeys : [],
      ownKey,
      streamUrl:  `/api/ideas/${idea.id}/stream`,
    },
    { status: 202 },
  )
}
