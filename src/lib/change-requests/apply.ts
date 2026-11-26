// ────────────────────────────────────────────────────────────────────────────
// Making a change request change something.
//
// The chain used to end in a document. A founder logged a bug or an
// improvement in the backlog, converted it to a change request, marked it
// accepted — and nothing in the project moved. No generator reads
// ChangeRequest; its only consumer is the release-planning prompt, which folds
// the title into one line of context. Production carries exactly one real
// change request, "update homepage", status accepted, affectedModules empty,
// and the project it belongs to is unchanged.
//
// This closes the loop. Applying a change request works out which records it
// touches and proposes a specific edit to each one.
//
// Two decisions worth stating, because the obvious alternatives are worse:
//
//   It proposes edits; it does not regenerate stages. Regenerating features or
//   architecture costs 30-60 credits and discards every manual correction the
//   founder made since. A change request that says "rename the export button"
//   should not cost a fresh architecture.
//
//   It writes nothing directly. Every edit is staged as a NovaPendingChange —
//   the same review queue, with the same before/after snapshot and the same
//   rollback, that Nova's own tools use. The founder accepts or rejects each
//   one at /pending.
// ────────────────────────────────────────────────────────────────────────────

import { db } from "@/lib/db"
import { generate, safeParseJSON } from "@/lib/ai/router"
import { MODELS } from "@/lib/ai/models"
import { stagePendingChange } from "@/lib/nova/pending-changes"
import { findEntity, patchSchema, delegateFor } from "@/lib/nova/entities/registry"

/** Which record types a change request is allowed to touch, and how each is
 *  summarised for the model. Keys match the entity registry, so validation and
 *  staging are the registry's job rather than this file's. */
const TARGETS = [
  { entity: "feature", model: "featureSpec" as const, label: "Feature" },
  { entity: "architecture_node", model: "architectureNode" as const, label: "Architecture node" },
  { entity: "decision", model: "architectureDecision" as const, label: "Decision" },
  { entity: "initiative", model: "initiative" as const, label: "Initiative" },
]

export interface ApplyResult {
  staged: number
  skipped: { target: string; reason: string }[]
  summary: string
  pendingChangeIds: string[]
}

/** Records the model may edit, kept small — titles and ids, not full content.
 *  A change request is decided from what a thing IS, not its every field. */
async function loadCandidates(projectId: string) {
  const [features, nodes, decisions, initiatives] = await Promise.all([
    db.featureSpec.findMany({
      where: { featureSpecVersion: { projectId } },
      select: { id: true, title: true, purpose: true, module: true },
      orderBy: { order: "asc" }, take: 60,
    }),
    db.architectureNode.findMany({
      where: { architectureVersion: { projectId } },
      select: { id: true, label: true, type: true, description: true },
      orderBy: { order: "asc" }, take: 60,
    }),
    db.architectureDecision.findMany({
      where: { projectId },
      select: { id: true, title: true, status: true },
      orderBy: { order: "asc" }, take: 40,
    }),
    db.initiative.findMany({
      where: { projectId },
      select: { id: true, title: true, status: true },
      orderBy: { order: "asc" }, take: 40,
    }),
  ])
  return { features, nodes, decisions, initiatives }
}

function catalogue(c: Awaited<ReturnType<typeof loadCandidates>>): string {
  const lines: string[] = []
  const add = (heading: string, entity: string, rows: { id: string; [k: string]: unknown }[], describe: (r: any) => string) => {
    if (rows.length === 0) return
    lines.push(`## ${heading} (entity: "${entity}")`)
    for (const r of rows) lines.push(`- ${r.id} — ${describe(r)}`)
    lines.push("")
  }
  add("Features", "feature", c.features, r => `${r.title}${r.module ? ` [${r.module}]` : ""}${r.purpose ? ` — ${String(r.purpose).slice(0, 110)}` : ""}`)
  add("Architecture nodes", "architecture_node", c.nodes, r => `${r.label} (${r.type})${r.description ? ` — ${String(r.description).slice(0, 90)}` : ""}`)
  add("Decisions", "decision", c.decisions, r => `${r.title} [${r.status}]`)
  add("Initiatives", "initiative", c.initiatives, r => `${r.title} [${r.status}]`)
  return lines.join("\n")
}

export async function applyChangeRequest(args: {
  projectId: string
  changeRequestId: string
  sessionId: string
}): Promise<ApplyResult> {
  const cr = await db.changeRequest.findFirst({
    where: { id: args.changeRequestId, projectId: args.projectId },
  })
  if (!cr) throw new Error("Change request not found in this project")

  const candidates = await loadCandidates(args.projectId)
  const list = catalogue(candidates)
  if (!list.trim()) {
    return { staged: 0, skipped: [], pendingChangeIds: [], summary: "This project has no features, architecture or decisions to change yet." }
  }

  const res = await generate({
    provider: "openai",
    model: MODELS.openai.chat,
    systemPrompt:
      "You are a product engineer applying an approved change to an existing product plan. " +
      "You edit only the records that genuinely need to change. Return valid JSON only.",
    maxTokens: 8_000,
    temperature: 0.2,
    jsonMode: true,
    reasoningEffort: "medium",
    userPrompt: [
      `# The approved change`,
      `Title: ${cr.title}`,
      cr.type ? `Type: ${cr.type}` : "",
      cr.priority ? `Priority: ${cr.priority}` : "",
      cr.description ? `Description: ${cr.description}` : "",
      cr.rationale ? `Why: ${cr.rationale}` : "",
      ``,
      `# Records in this project you may edit`,
      list,
      ``,
      `Return JSON: {"edits":[{"entity":"feature","id":"<id from the list>","changes":{"title":"...","purpose":"..."},"why":"one line"}],"note":"one sentence on what you changed overall, or why nothing needed changing"}`,
      ``,
      `RULES`,
      `- Only edit records the change actually affects. Two precise edits beat ten speculative ones. An empty edits array is a valid answer.`,
      `- Use ids exactly as listed. Never invent an id.`,
      `- "changes" carries only the fields you are changing, with their complete new value — not a diff, not a description of the change.`,
      `- Editable fields — feature: title, purpose, actor, workflow, module. architecture_node: label, type, description. decision: title, status, context, decision, rationale, consequences. initiative: title, description, goal, status, priority.`,
      `- Keep the product's existing voice and level of detail. You are amending a plan, not rewriting it.`,
    ].filter(Boolean).join("\n"),
  })

  const parsed = await safeParseJSON<any>(res.content, "openai")
  const edits: any[] = Array.isArray(parsed?.edits) ? parsed.edits : []

  const skipped: { target: string; reason: string }[] = []
  const pendingChangeIds: string[] = []

  for (const edit of edits) {
    const target = TARGETS.find(t => t.entity === edit?.entity)
    const entity = target ? findEntity(target.entity) : undefined
    if (!entity) { skipped.push({ target: String(edit?.entity ?? "?"), reason: "unknown record type" }); continue }

    const id = String(edit?.id ?? "")
    if (!id) { skipped.push({ target: entity.label, reason: "no id" }); continue }

    // The registry decides what may be written — the model's field names are
    // checked against it, not trusted.
    const patch = patchSchema(entity).safeParse(edit?.changes ?? {})
    if (!patch.success) {
      skipped.push({ target: `${entity.label} ${id}`, reason: "proposed a field that cannot be edited" })
      continue
    }
    const changes = patch.data as Record<string, unknown>
    if (Object.keys(changes).length === 0) { skipped.push({ target: `${entity.label} ${id}`, reason: "no fields" }); continue }

    const current = await delegateFor(entity).findFirst({ where: entity.scope(args.projectId, id) })
    if (!current) { skipped.push({ target: `${entity.label} ${id}`, reason: "not in this project" }); continue }

    const changed = Object.keys(changes).filter(
      k => JSON.stringify(current[k]) !== JSON.stringify(changes[k]),
    )
    if (changed.length === 0) { skipped.push({ target: entity.summarise(current), reason: "already matches" }); continue }

    const oldValue: Record<string, unknown> = {}
    for (const k of changed) oldValue[k] = current[k] ?? null
    const newValue: Record<string, unknown> = {}
    for (const k of changed) newValue[k] = changes[k]

    const staged = await stagePendingChange({
      sessionId:   args.sessionId,
      projectId:   args.projectId,
      targetTable: entity.table,
      targetId:    id,
      op:          "update",
      oldValue,
      newValue,
    })
    pendingChangeIds.push(staged.id)
  }

  // Record what the change touched, so the next person to open it can see
  // which parts of the product it reached. This column has existed since the
  // model was written and nothing has ever filled it in.
  const touched = Array.from(new Set(
    edits.map(e => TARGETS.find(t => t.entity === e?.entity)?.label).filter(Boolean),
  )) as string[]
  if (touched.length > 0) {
    await db.changeRequest.update({
      where: { id: cr.id },
      data: { affectedModules: touched },
    }).catch(() => null)
  }

  const note = typeof parsed?.note === "string" ? parsed.note : ""
  return {
    staged: pendingChangeIds.length,
    skipped,
    pendingChangeIds,
    summary: pendingChangeIds.length > 0
      ? `${pendingChangeIds.length} proposed edit${pendingChangeIds.length === 1 ? "" : "s"} ready for review. ${note}`.trim()
      : note || "Nothing in the current plan needed changing for this request.",
  }
}
