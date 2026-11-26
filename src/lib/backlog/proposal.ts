// ────────────────────────────────────────────────────────────────────────────
// A proposal: what the system intends to change, before it changes anything.
//
// The backlog could record a request and, at best, act on it in one silent
// motion — the model decided and staged edits in the same breath, with nothing
// in between for the founder to read or argue with. A proposal is that missing
// middle. It is written first, discussed, and only staged once the founder
// agrees.
//
// It is stored on NovaTask rather than a table of its own, and that is not a
// shortcut. NovaTask already carries a status, a JSON input and output, a cost,
// and — the part that matters — `refineCount` with `refineHistory`, which exist
// precisely for a revise-with-the-user loop. NovaPendingChange already has a
// `taskId`, which groups a proposal's staged edits to it. Nothing here needs a
// migration, which is what lets it ship from a machine that can only read the
// production database.
//
// The states, and what each one means to the founder:
//
//   proposed   a plan exists and is waiting to be read
//   revising   they replied; the plan is being rewritten around what they said
//   staged     they agreed; the edits exist as pending changes they can accept
//   applied    at least one edit was accepted into the project
//   dismissed  they said no; kept, so the next proposal knows it was rejected
// ────────────────────────────────────────────────────────────────────────────

import { db } from "@/lib/db"

export const PROPOSAL_KIND = "backlog.proposal"

export type ProposalStatus = "proposed" | "revising" | "staged" | "applied" | "dismissed"

/** One record the proposal intends to change. Deliberately not an edit: it
 *  names the target and describes the change in words, so a founder can judge
 *  it before any field is written. */
export interface PlannedEdit {
  /** Entity key from the Nova entity registry — "feature", "decision", … */
  entity: string
  /** Row id, verified against the project before anything is staged. */
  id: string
  /** What that record is today, so the plan is readable without lookups. */
  target: string
  /** What changes, in plain words. */
  change: string
  /** Why this record and not another. */
  why: string
  /** The concrete field values, filled in at staging time. */
  fields?: Record<string, unknown>
}

export interface ProposalPlan {
  /** One sentence: what this does to the product. */
  summary: string
  /** How the request was understood — the place misreadings surface. */
  intent: string
  plannedEdits: PlannedEdit[]
  /** Scope boundaries, stated so they are a decision and not a surprise. */
  willNotDo: string[]
  /** What the plan is unsure about. Empty is a valid answer. */
  openQuestions: string[]
  effort: "small" | "medium" | "large"
}

export interface ProposalSource {
  /** Which backlog surface this came from. */
  type: "feedback" | "bug" | "improvement" | "change_request" | "chat"
  /** Row id on that surface, when it came from one. */
  id?: string
  /** What the founder actually asked for, in their words. */
  request: string
}

export interface ProposalInput {
  source: ProposalSource
  createdBy: string
}

/** One round of the conversation that shaped the plan. */
export interface RefineEntry {
  at: string
  from: "user" | "nova"
  text: string
}

export interface Proposal {
  id: string
  projectId: string
  status: ProposalStatus
  source: ProposalSource
  plan: ProposalPlan | null
  history: RefineEntry[]
  rounds: number
  createdAt: Date
  /** Pending changes staged from this proposal, once it reaches "staged". */
  stagedCount?: number
}

function readPlan(output: unknown): ProposalPlan | null {
  if (!output || typeof output !== "object") return null
  const o = output as Record<string, unknown>
  if (typeof o.summary !== "string") return null
  return {
    summary: o.summary,
    intent: typeof o.intent === "string" ? o.intent : "",
    plannedEdits: Array.isArray(o.plannedEdits) ? (o.plannedEdits as PlannedEdit[]) : [],
    willNotDo: Array.isArray(o.willNotDo) ? (o.willNotDo as string[]) : [],
    openQuestions: Array.isArray(o.openQuestions) ? (o.openQuestions as string[]) : [],
    effort: o.effort === "small" || o.effort === "large" ? o.effort : "medium",
  }
}

function readSource(input: unknown): ProposalSource {
  const i = (input ?? {}) as Record<string, any>
  const s = (i.source ?? {}) as Record<string, any>
  return {
    type: s.type ?? "chat",
    id: typeof s.id === "string" ? s.id : undefined,
    request: typeof s.request === "string" ? s.request : "",
  }
}

function readHistory(raw: unknown): RefineEntry[] {
  if (!Array.isArray(raw)) return []
  return raw.filter(
    (e): e is RefineEntry =>
      Boolean(e) && typeof e === "object" &&
      typeof (e as any).text === "string" && typeof (e as any).from === "string",
  )
}

function toProposal(row: {
  id: string; projectId: string; status: string; input: unknown; output: unknown
  refineCount: number; refineHistory: unknown; createdAt: Date
}): Proposal {
  return {
    id: row.id,
    projectId: row.projectId,
    status: (row.status as ProposalStatus) ?? "proposed",
    source: readSource(row.input),
    plan: readPlan(row.output),
    history: readHistory(row.refineHistory),
    rounds: row.refineCount ?? 0,
    createdAt: row.createdAt,
  }
}

const SELECT = {
  id: true, projectId: true, status: true, input: true, output: true,
  refineCount: true, refineHistory: true, createdAt: true,
} as const

export async function createProposal(args: {
  projectId: string
  workspaceId: string
  userId: string
  sessionId?: string
  source: ProposalSource
  plan: ProposalPlan
}): Promise<Proposal> {
  const row = await db.novaTask.create({
    data: {
      projectId:   args.projectId,
      workspaceId: args.workspaceId,
      userId:      args.userId,
      sessionId:   args.sessionId ?? null,
      kind:        PROPOSAL_KIND,
      status:      "proposed",
      input:       { source: args.source, createdBy: args.userId } as never,
      output:      args.plan as never,
      refineHistory: [
        { at: new Date().toISOString(), from: "nova", text: args.plan.summary },
      ] as never,
    },
    select: SELECT,
  })
  return toProposal(row)
}

export async function getProposal(projectId: string, id: string): Promise<Proposal | null> {
  const row = await db.novaTask.findFirst({
    where: { id, projectId, kind: PROPOSAL_KIND },
    select: SELECT,
  })
  if (!row) return null
  const proposal = toProposal(row)
  proposal.stagedCount = await db.novaPendingChange.count({ where: { taskId: id } })
  return proposal
}

export async function listProposals(projectId: string, limit = 50): Promise<Proposal[]> {
  const rows = await db.novaTask.findMany({
    where: { projectId, kind: PROPOSAL_KIND },
    select: SELECT,
    orderBy: { createdAt: "desc" },
    take: limit,
  })
  return rows.map(toProposal)
}

/**
 * Record a round of discussion and the plan it produced.
 *
 * Both halves are appended — what the founder said and what came back — so the
 * proposal reads as the conversation that shaped it rather than only its latest
 * state. That history is also what stops the next revision from re-proposing
 * something already rejected.
 */
export async function reviseProposal(args: {
  projectId: string
  id: string
  userMessage: string
  plan: ProposalPlan
}): Promise<Proposal> {
  const current = await getProposal(args.projectId, args.id)
  if (!current) throw new Error("Proposal not found")

  const now = new Date().toISOString()
  const history: RefineEntry[] = [
    ...current.history,
    { at: now, from: "user", text: args.userMessage },
    { at: now, from: "nova", text: args.plan.summary },
  ]

  const row = await db.novaTask.update({
    where: { id: args.id },
    data: {
      status: "proposed",
      output: args.plan as never,
      refineCount: { increment: 1 },
      refineHistory: history as never,
    },
    select: SELECT,
  })
  return toProposal(row)
}

export async function setProposalStatus(
  projectId: string,
  id: string,
  status: ProposalStatus,
): Promise<void> {
  await db.novaTask.updateMany({
    where: { id, projectId, kind: PROPOSAL_KIND },
    data: { status },
  })
}

/** The plan's conversation, formatted for the next planning pass. */
export function historyForPrompt(proposal: Proposal): string {
  if (proposal.history.length === 0) return ""
  return proposal.history
    .map(e => `${e.from === "user" ? "Founder" : "Plan"}: ${e.text}`)
    .join("\n")
}
