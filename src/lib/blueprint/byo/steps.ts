/**
 * Own-AI blueprint steps — the core plan written by the founder's own AI
 * ───────────────────────────────────────────────────────────────────────────
 * The founder's AI (Claude, ChatGPT, Gemini, Claude Code… over MCP, see
 * lib/idea-validation/byo/mcp-server.ts) writes the core blueprint stages —
 * product definition, architecture, feature specs, technical design, phase
 * plan — with the same prompts, consistency gates and saves as our own run:
 *
 *   1. next_blueprint_step   the stage's generator (lib/blueprint/stages.ts)
 *                            is run in a script (lib/ai/byo-script.ts); the
 *                            first model call with no answer is the step:
 *                            its exact system + user prompt.
 *   2. submit_blueprint_answer  the answer is stored against that prompt and
 *                            the generator runs again. Bad JSON comes back to
 *                            the founder's AI to fix, at no charge. A stage
 *                            makes several calls (a consistency refine, one
 *                            call per module…), so the reply carries the next
 *                            prompt straight away.
 *   3. when every call of the stage has an answer, the stage saves exactly as
 *      a normal run does — a new version, the consistency record, the build
 *      event — and the fee is charged: the own-AI step fee for each answer the
 *      stage used. A save that fails gives the fee back. Nothing is charged
 *      before the stage saves.
 *
 * Inside a script no model of ours is called: no JSON repair, no critic, no
 * service-doc research (the specs use whatever service docs are already read).
 * Research itself stays on our pipeline: it reads the live web, and a
 * validated idea promoted to a project brings its research with it.
 */

import { db } from "@/lib/db"
import { Prisma } from "@/generated/prisma/client"
import { runScript, type ByoPrompt } from "@/lib/ai/byo-script"
import { charge, getBalance, refund, CreditError } from "@/lib/credits/ledger"
import { FEATURE_GATES, PLANS, entitlementPlan, planMeetsGate, type CreditAction } from "@/lib/credits/plans"
import { checkStageDependencies, snapshotProjectStages, type GenerationStage } from "@/lib/nova/dependencies"
import { getActiveStageTask } from "@/lib/nova/pipeline-lock"
import { loadBlueprintContext, type BlueprintContext } from "../context"
import {
  draftProductDefinition, saveProductDefinitionStage,
  draftArchitecture, saveArchitectureStage,
  draftFeatureSpecs, saveFeatureSpecsStage,
  draftTechnicalDesign, saveTechnicalDesignStage,
  draftPhasePlan, savePhasePlanStage,
  type StageProject,
} from "../stages"
import { BYO_STEP_ACTION, byoStepFee } from "@/lib/idea-validation/byo/fee"

export { byoStepFee }

export class ByoBlueprintError extends Error {
  constructor(
    public code: "not_found" | "not_ready" | "busy" | "unknown_stage" | "plan_gate" | "credits" | "not_pending" | "too_many_steps",
    message: string,
  ) {
    super(message)
  }
}

/** A stage that grows past this many answers is looping on a prompt that
 *  changes between runs; it is stopped instead of billing on. */
const MAX_STEPS_PER_STAGE = 80

// ── The stages ──────────────────────────────────────────────────────────────

interface StageDef {
  stage: GenerationStage
  label: string
  /** The stage's own credit action — for its plan gate. */
  action: CreditAction
  draft: (ctx: BlueprintContext) => Promise<unknown>
  /** Writes the stage. Creates its version row first where the stage has one. */
  save: (project: StageProject, ctx: BlueprintContext, draft: never, userId: string) => Promise<Record<string, unknown>>
}

/** Versioned stages get a fresh version row at save time, numbered like the routes do. */
async function nextVersion(model: "architectureVersion" | "featureSpecVersion" | "technicalDesignVersion" | "phasePlanVersion", projectId: string) {
  // The four version models share this shape.
  const delegate = db[model] as unknown as {
    count: (a: { where: { projectId: string } }) => Promise<number>
    create: (a: { data: { projectId: string; versionTag: string; status: string } }) => Promise<{ id: string }>
  }
  const count = await delegate.count({ where: { projectId } })
  return delegate.create({ data: { projectId, versionTag: `v${count + 1}`, status: "draft" } })
}

async function markFailed(model: "architectureVersion" | "featureSpecVersion" | "technicalDesignVersion" | "phasePlanVersion", id: string) {
  const delegate = db[model] as unknown as { update: (a: { where: { id: string }; data: { status: string } }) => Promise<unknown> }
  await delegate.update({ where: { id }, data: { status: "failed" } }).catch(() => {})
}

function versioned<T>(
  model: "architectureVersion" | "featureSpecVersion" | "technicalDesignVersion" | "phasePlanVersion",
  save: (project: StageProject, ctx: BlueprintContext, draft: T, versionId: string, userId: string) => Promise<Record<string, unknown>>,
) {
  return async (project: StageProject, ctx: BlueprintContext, draft: T, userId: string) => {
    const version = await nextVersion(model, project.id)
    try {
      return await save(project, ctx, draft, version.id, userId)
    } catch (e) {
      await markFailed(model, version.id)
      throw e
    }
  }
}

export const BYO_BLUEPRINT_STAGES: StageDef[] = [
  {
    stage: "product_definition", label: "Product definition", action: "product-definition",
    draft: (ctx) => draftProductDefinition(ctx),
    save: ((project, ctx, pd) => saveProductDefinitionStage(project, ctx, pd)) as StageDef["save"],
  },
  {
    stage: "architecture", label: "Architecture", action: "architecture",
    draft: (ctx) => draftArchitecture(ctx),
    save: versioned("architectureVersion", (project, ctx, d: Awaited<ReturnType<typeof draftArchitecture>>, versionId, userId) =>
      saveArchitectureStage(project, ctx, d, versionId, { userId, warmServiceDocs: false })) as StageDef["save"],
  },
  {
    stage: "features", label: "Feature specs", action: "features",
    draft: (ctx) => draftFeatureSpecs(ctx),
    save: versioned("featureSpecVersion", (project, ctx, d: Awaited<ReturnType<typeof draftFeatureSpecs>>, versionId, userId) =>
      saveFeatureSpecsStage(project, ctx, d, versionId, { userId })) as StageDef["save"],
  },
  {
    stage: "tech_design", label: "Technical design", action: "technical-design",
    draft: (ctx) => draftTechnicalDesign(ctx),
    save: versioned("technicalDesignVersion", (project, ctx, d: Awaited<ReturnType<typeof draftTechnicalDesign>>, versionId, userId) =>
      saveTechnicalDesignStage(project, ctx, d, versionId, { userId })) as StageDef["save"],
  },
  {
    stage: "phases", label: "Phase plan", action: "phases",
    draft: (ctx) => draftPhasePlan(ctx),
    save: versioned("phasePlanVersion", (project, ctx, d: Awaited<ReturnType<typeof draftPhasePlan>>, versionId, userId) =>
      savePhasePlanStage(project, ctx, d, versionId, { userId })) as StageDef["save"],
  },
]

const stageDef = (stage: string): StageDef => {
  const def = BYO_BLUEPRINT_STAGES.find((s) => s.stage === stage)
  if (!def) {
    throw new ByoBlueprintError("unknown_stage", `Unknown stage "${stage}". Stages: ${BYO_BLUEPRINT_STAGES.map((s) => s.stage).join(", ")}.`)
  }
  return def
}

// ── Projects ────────────────────────────────────────────────────────────────

async function loadProject(projectId: string, workspaceId: string): Promise<StageProject> {
  const project = await db.project.findFirst({
    where: { id: projectId, workspaceId },
    select: { id: true, name: true, workspaceId: true },
  })
  if (!project) throw new ByoBlueprintError("not_found", "No project with that id in this workspace.")
  return project
}

export async function listByoProjects(workspaceId: string, limit = 20) {
  const projects = await db.project.findMany({
    where: { workspaceId },
    orderBy: { updatedAt: "desc" },
    take: Math.min(Math.max(limit, 1), 50),
    select: { id: true, name: true, updatedAt: true, idea: { select: { id: true } } },
  })
  return projects.map((p) => ({ projectId: p.id, name: p.name, hasIdea: !!p.idea, updatedAt: p.updatedAt }))
}

export interface BlueprintProgress {
  projectId: string
  name: string
  research: "done" | "missing"
  completed: number
  total: number
  stages: { stage: string; label: string; status: "done" | "stale" | "in_progress" | "pending"; answers?: number }[]
}

export async function getBlueprintProgress(projectId: string, workspaceId: string): Promise<BlueprintProgress> {
  const project = await loadProject(projectId, workspaceId)
  const [snapshot, runs] = await Promise.all([
    snapshotProjectStages(project.id),
    db.byoBlueprintRun.findMany({ where: { projectId: project.id }, select: { stage: true, answers: true } }),
  ])
  const byStage = new Map(snapshot.map((s) => [s.stage, s]))
  const running = new Map(runs.map((r) => [r.stage, Object.keys(asAnswers(r.answers)).length]))
  const stages = BYO_BLUEPRINT_STAGES.map((d) => {
    const s = byStage.get(d.stage)
    const answers = running.get(d.stage)
    const status: BlueprintProgress["stages"][number]["status"] =
      answers != null ? "in_progress" : s?.isComplete ? (s.stale ? "stale" : "done") : "pending"
    return { stage: d.stage, label: d.label, status, ...(answers != null ? { answers } : {}) }
  })
  return {
    projectId: project.id,
    name: project.name,
    research: byStage.get("research")?.isComplete ? "done" : "missing",
    completed: stages.filter((s) => s.status === "done" || s.status === "stale").length,
    total: stages.length,
    stages,
  }
}

// ── Stage runs ──────────────────────────────────────────────────────────────

const asAnswers = (v: unknown): Record<string, string> => {
  if (!v || typeof v !== "object" || Array.isArray(v)) return {}
  const out: Record<string, string> = {}
  for (const [k, val] of Object.entries(v as Record<string, unknown>)) if (typeof val === "string") out[k] = val
  return out
}

async function readRun(projectId: string, stage: string) {
  const row = await db.byoBlueprintRun.findUnique({ where: { projectId_stage: { projectId, stage } } })
  return row ? { ...row, answers: asAnswers(row.answers) } : null
}

/** Writes the answers, or reports that someone else changed them first. */
async function writeRun(projectId: string, stage: string, answers: Record<string, string>, client: string | null, expectedUpdatedAt: Date | null): Promise<boolean> {
  const data = { answers: answers as Prisma.InputJsonValue, ...(client ? { client } : {}) }
  if (!expectedUpdatedAt) {
    try {
      await db.byoBlueprintRun.create({ data: { projectId, stage, ...data } })
      return true
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") return false
      throw e
    }
  }
  const r = await db.byoBlueprintRun.updateMany({ where: { projectId, stage, updatedAt: expectedUpdatedAt }, data })
  return r.count === 1
}

async function assertNotRunningOnOurs(projectId: string, stage: GenerationStage) {
  const active = await getActiveStageTask(projectId, `${stage}.regenerate`)
  if (active) {
    throw new ByoBlueprintError("busy", `Plan My SaaS is generating the ${stage.replace(/_/g, " ")} on its own AI right now. Wait for it to finish.`)
  }
}

async function assertPlanAllows(workspaceId: string, def: StageDef) {
  const gate = FEATURE_GATES[def.action]
  if (!gate) return
  const { credits, plan, creditsGrantedPlan } = await getBalance(workspaceId)
  if (!planMeetsGate(entitlementPlan(plan, creditsGrantedPlan, credits), gate)) {
    throw new ByoBlueprintError("plan_gate", `The ${def.label.toLowerCase()} needs the ${PLANS[gate].label} plan or higher.`)
  }
}

/** The first core stage that is not written yet, in dependency order. */
async function pickStage(projectId: string): Promise<StageDef | null> {
  const snapshot = await snapshotProjectStages(projectId)
  const done = new Set(snapshot.filter((s) => s.isComplete).map((s) => s.stage))
  return BYO_BLUEPRINT_STAGES.find((d) => !done.has(d.stage)) ?? null
}

// ── Steps ───────────────────────────────────────────────────────────────────

export interface BlueprintStep {
  projectId: string
  stage: string
  label: string
  /** Pass back to submit_blueprint_answer: which prompt the answer is for. */
  promptKey: string
  /** Answers this stage already has (so how far along it is). */
  answered: number
  instructions: string
  task: string
  /** Output budget our model would have had for this call — a size hint. */
  maxTokens: number | null
  /** Credits per answer the stage uses, charged when the stage saves. */
  feePerAnswer: number
  /** The previous answer to this prompt could not be used, and why. */
  problem?: string
}

export type BlueprintNext =
  | { done: false; step: BlueprintStep }
  | { done: true; progress: BlueprintProgress }

/** Wraps a stage prompt for a model that is not ours. */
function clientRules(def: StageDef): string {
  return [
    `You are writing part of the "${def.label}" stage of a Plan My SaaS project blueprint for the founder, in place of Plan My SaaS's own models.`,
    "Follow the instructions and the task below exactly as written. They are the same ones Plan My SaaS's own models get.",
    "Answer with the JSON the task asks for and nothing else: no prose, no code fences. Review your answer against every rule before you submit it — no one reviews it after you.",
    "Then call submit_blueprint_answer with this step's projectId, stage and promptKey, and the JSON as `answer`.",
    "A stage can take several answers (a consistency fix, one call per module). Each reply tells you the next prompt; keep going until it says the stage is saved.",
  ].join("\n")
}

function toStep(project: StageProject, def: StageDef, prompt: ByoPrompt, answered: number, problem?: string): BlueprintStep {
  return {
    projectId: project.id,
    stage: def.stage,
    label: def.label,
    promptKey: prompt.key,
    answered,
    instructions: [clientRules(def), "", prompt.systemPrompt].join("\n"),
    task: prompt.userPrompt,
    maxTokens: prompt.maxTokens,
    feePerAnswer: byoStepFee(),
    ...(problem ? { problem } : {}),
  }
}

type Replay =
  | { kind: "next"; prompt: ByoPrompt; answered: number; problem?: string }
  | { kind: "done"; draft: unknown; ctx: BlueprintContext; used: string[]; answers: Record<string, string> }

/**
 * Runs the stage's generator over the stored answers. An answer that cannot
 * be used is dropped (its prompt comes back as the next step, with the
 * problem), so a stored bad answer never wedges the stage.
 */
async function replay(project: StageProject, def: StageDef, answers: Record<string, string>): Promise<Replay & { answers: Record<string, string>; dropped: boolean; problem?: string }> {
  let dropped = false
  let problem: string | undefined
  for (let attempt = 0; attempt < 4; attempt++) {
    const ctx = await loadBlueprintContext(project.id)
    const run = await runScript(answers, () => def.draft(ctx))
    if (run.bad) {
      const { [run.bad.key]: _removed, ...rest } = answers
      void _removed
      answers = rest
      dropped = true
      problem = run.bad.problem
      continue
    }
    // A dropped answer's prompt is the first unanswered one again, so the
    // problem goes with the prompt offered next.
    if (run.next) return { kind: "next", prompt: run.next, answered: run.used.length, problem, answers, dropped }
    return { kind: "done", draft: run.result, ctx, used: run.used, answers, dropped }
  }
  throw new ByoBlueprintError("too_many_steps", "This stage keeps rejecting its answers. Call next_blueprint_step with reset: true to start it over.")
}

export async function nextBlueprintStep(args: { projectId: string; workspaceId: string; stage?: string; reset?: boolean }): Promise<BlueprintNext> {
  const project = await loadProject(args.projectId, args.workspaceId)
  const def = args.stage ? stageDef(args.stage) : await pickStage(project.id)
  if (!def) return { done: true, progress: await getBlueprintProgress(project.id, args.workspaceId) }

  await assertPlanAllows(args.workspaceId, def)
  const deps = await checkStageDependencies(project.id, def.stage)
  if (!deps.ok) {
    const needsResearch = deps.missing.includes("research")
    throw new ByoBlueprintError("not_ready", needsResearch
      ? "This project has no market research yet. Run Research in the app first (it reads the live web with this install's AI key), or promote a validated idea into the project."
      : deps.message ?? "Earlier stages are missing.")
  }
  await assertNotRunningOnOurs(project.id, def.stage)

  if (args.reset) await db.byoBlueprintRun.deleteMany({ where: { projectId: project.id, stage: def.stage } })
  const run = await readRun(project.id, def.stage)
  const r = await replay(project, def, run?.answers ?? {})
  if (r.dropped && run) await writeRun(project.id, def.stage, r.answers, null, run.updatedAt)

  if (r.kind === "next") return { done: false, step: toStep(project, def, r.prompt, r.answered, r.problem) }
  // Every call already answered (a submit that saved failed half-way) — save now.
  const saved = await finishStage(project, def, r, args.workspaceId, run?.client ?? null, null)
  return { done: true, progress: saved.progress }
}

export type BlueprintSubmitResult =
  | { ok: false; stage: string; problems: string[]; charged: 0; step: BlueprintStep }
  | { ok: true; stage: string; stageSaved: false; charged: 0; step: BlueprintStep }
  | { ok: true; stage: string; stageSaved: true; charged: number; balance: number; saved: Record<string, unknown>; progress: BlueprintProgress }

export async function submitBlueprintAnswer(args: {
  projectId: string
  workspaceId: string
  userId: string
  stage: string
  promptKey: string
  answer: unknown
  client: string | null
}): Promise<BlueprintSubmitResult> {
  const project = await loadProject(args.projectId, args.workspaceId)
  const def = stageDef(args.stage)
  await assertPlanAllows(args.workspaceId, def)
  await assertNotRunningOnOurs(project.id, def.stage)

  const text = typeof args.answer === "string" ? args.answer : JSON.stringify(args.answer)

  for (let attempt = 0; attempt < 3; attempt++) {
    const run = await readRun(project.id, def.stage)
    const answers = run?.answers ?? {}

    // The answer must be for a prompt the stage is actually waiting on.
    const before = await replay(project, def, answers)
    if (before.kind === "done") {
      const saved = await finishStage(project, def, before, args.workspaceId, args.client, run?.updatedAt ?? null)
      return { ok: true, stage: def.stage, stageSaved: true, ...saved }
    }
    if (before.prompt.key !== args.promptKey) {
      const waiting = await waitingKeys(project, def, before.answers)
      if (!waiting.includes(args.promptKey)) {
        throw new ByoBlueprintError("not_pending",
          "That promptKey is not one this stage is waiting on (the project may have changed since). Call next_blueprint_step for the current prompt.")
      }
    }
    if (Object.keys(before.answers).length >= MAX_STEPS_PER_STAGE) {
      throw new ByoBlueprintError("too_many_steps", "This stage has taken too many answers. Call next_blueprint_step with reset: true to start it over.")
    }

    const next = { ...before.answers, [args.promptKey]: text }
    const after = await replay(project, def, next)

    // This very answer could not be used: hand it back, store nothing.
    if (after.kind === "next" && after.dropped && !(args.promptKey in after.answers)) {
      return {
        ok: false, stage: def.stage, charged: 0,
        problems: [after.problem ?? "The answer could not be used."],
        step: toStep(project, def, after.prompt, after.answered, after.problem),
      }
    }

    if (!(await writeRun(project.id, def.stage, after.answers, args.client, run?.updatedAt ?? null))) continue

    if (after.kind === "next") {
      return { ok: true, stage: def.stage, stageSaved: false, charged: 0, step: toStep(project, def, after.prompt, after.answered, after.problem) }
    }
    const stored = await readRun(project.id, def.stage)
    const saved = await finishStage(project, def, after, args.workspaceId, args.client, stored?.updatedAt ?? null, args.userId)
    return { ok: true, stage: def.stage, stageSaved: true, ...saved }
  }
  throw new ByoBlueprintError("busy", "This stage's answers were changed by another submit at the same time. Call next_blueprint_step and continue from there.")
}

/** Every prompt this stage is waiting on right now (parallel calls wait on several). */
async function waitingKeys(project: StageProject, def: StageDef, answers: Record<string, string>): Promise<string[]> {
  const ctx = await loadBlueprintContext(project.id)
  const run = await runScript(answers, () => def.draft(ctx))
  return run.pending.map((p) => p.key)
}

/**
 * Saves a stage whose every call has an answer: claims the run row (so two
 * submits cannot both save it), charges the fee for the answers used, saves,
 * and refunds the fee and puts the answers back if the save fails.
 */
async function finishStage(
  project: StageProject,
  def: StageDef,
  done: Extract<Replay, { kind: "done" }>,
  workspaceId: string,
  client: string | null,
  claimUpdatedAt: Date | null,
  userId?: string,
): Promise<{ charged: number; balance: number; saved: Record<string, unknown>; progress: BlueprintProgress }> {
  const answers = Object.fromEntries(done.used.map((k) => [k, done.answers[k] ?? ""]))
  if (claimUpdatedAt) {
    const claimed = await db.byoBlueprintRun.deleteMany({ where: { projectId: project.id, stage: def.stage, updatedAt: claimUpdatedAt } })
    if (claimed.count !== 1) throw new ByoBlueprintError("busy", "This stage is being saved by another submit. Call blueprint_progress in a moment.")
  }

  const owner = userId ?? (await db.workspace.findUnique({ where: { id: workspaceId }, select: { ownerId: true } }))?.ownerId ?? undefined
  const steps = Math.max(done.used.length, 1)
  const fee = byoStepFee()
  const putBack = async () => {
    await db.byoBlueprintRun.upsert({
      where: { projectId_stage: { projectId: project.id, stage: def.stage } },
      create: { projectId: project.id, stage: def.stage, answers: answers as Prisma.InputJsonValue, client },
      update: { answers: answers as Prisma.InputJsonValue },
    }).catch((err) => console.error(`[byo-blueprint] could not restore answers for ${project.id}/${def.stage}:`, (err as Error)?.message))
  }

  // 1. The fee — refused up front when the balance cannot cover every answer.
  let charged = 0
  let balance = 0
  try {
    const { credits } = await getBalance(workspaceId)
    if (credits < fee * steps) {
      throw new CreditError("insufficient_credits", `Saving the ${def.label.toLowerCase()} costs ${fee * steps} credits (${steps} answer${steps === 1 ? "" : "s"} × ${fee}); the balance is ${credits}.`)
    }
    for (let i = 0; i < steps; i++) {
      const r = await charge({
        workspaceId,
        userId: owner,
        projectId: project.id,
        action: BYO_STEP_ACTION,
        note: `Project ${project.id} · ${def.label} · answer ${i + 1}/${steps} · own AI${client ? ` (${client})` : ""}`,
      })
      charged += r.cost
      balance = r.balanceAfter
    }
  } catch (e) {
    if (charged > 0) await refundFee(workspaceId, owner, project.id, def, charged)
    await putBack()
    if (e instanceof CreditError) throw new ByoBlueprintError("credits", e.message)
    throw e
  }

  // 2. The save — the same rows our own run writes.
  let saved: Record<string, unknown>
  try {
    saved = await def.save(project, done.ctx, done.draft as never, owner ?? "")
    await db.buildEvent.create({
      data: {
        projectId: project.id,
        type: "byo_stage_saved",
        status: "success",
        meta: { stage: def.stage, answers: steps, charged, client },
      },
    }).catch(() => {})
  } catch (e) {
    await refundFee(workspaceId, owner, project.id, def, charged)
    await putBack()
    throw e
  }

  return { charged, balance, saved, progress: await getBlueprintProgress(project.id, workspaceId) }
}

async function refundFee(workspaceId: string, userId: string | undefined, projectId: string, def: StageDef, amount: number) {
  if (amount <= 0) return
  await refund({
    workspaceId,
    userId,
    projectId,
    amount,
    reason: `refund:${BYO_STEP_ACTION}:failed`,
    note: `Project ${projectId} · ${def.label} — save failed, refunded ${amount}`,
  }).catch((err) => console.error(`[byo-blueprint] refund failed for ${projectId}/${def.stage}:`, (err as Error)?.message))
}
