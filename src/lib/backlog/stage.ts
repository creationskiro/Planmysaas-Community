// ────────────────────────────────────────────────────────────────────────────
// Turning an agreed plan into edits the founder can accept.
//
// This runs only after they have read the plan and said go, which is the whole
// point of splitting the work: the first pass decides WHAT should change and is
// free to read and argue with, this one works out the actual field values and
// costs credits.
//
// Each edit is staged as a NovaPendingChange carrying the value it replaces,
// and every one is tagged with the proposal's id. That grouping is what makes
// "accept all" possible without giving up "accept this one, not that one" —
// both read the same rows.
// ────────────────────────────────────────────────────────────────────────────

import { db } from "@/lib/db"
import { generate, safeParseJSON } from "@/lib/ai/router"
import { MODELS } from "@/lib/ai/models"
import { stagePendingChange } from "@/lib/nova/pending-changes"
import { findEntity, patchSchema, delegateFor } from "@/lib/nova/entities/registry"
import type { Proposal } from "./proposal"

export interface StageResult {
  staged: number
  skipped: { target: string; reason: string }[]
  pendingChangeIds: string[]
}

export async function stageProposal(args: {
  proposal: Proposal
  sessionId: string
}): Promise<StageResult> {
  const { proposal } = args
  const plan = proposal.plan
  if (!plan || plan.plannedEdits.length === 0) {
    return { staged: 0, skipped: [], pendingChangeIds: [] }
  }

  // Load each target's current state so the model rewrites real content rather
  // than inventing a record from its title.
  const targets: { edit: typeof plan.plannedEdits[number]; entity: NonNullable<ReturnType<typeof findEntity>>; row: any }[] = []
  const skipped: { target: string; reason: string }[] = []

  for (const edit of plan.plannedEdits) {
    const entity = findEntity(edit.entity)
    if (!entity) { skipped.push({ target: edit.target, reason: "unknown record type" }); continue }
    const row = await delegateFor(entity).findFirst({ where: entity.scope(proposal.projectId, edit.id) })
    if (!row) { skipped.push({ target: edit.target, reason: "no longer in this project" }); continue }
    targets.push({ edit, entity, row })
  }
  if (targets.length === 0) return { staged: 0, skipped, pendingChangeIds: [] }

  const blocks = targets.map((t, i) => {
    const editable = Object.keys(t.entity.fields)
    const currentShown: Record<string, unknown> = {}
    for (const f of editable) if (t.row[f] !== undefined && t.row[f] !== null) currentShown[f] = t.row[f]
    return [
      `## Target ${i + 1} — entity "${t.edit.entity}", id ${t.edit.id}`,
      `Agreed change: ${t.edit.change}`,
      `Editable fields: ${editable.join(", ")}`,
      `Current values:`,
      JSON.stringify(currentShown, null, 2).slice(0, 2_500),
    ].join("\n")
  }).join("\n\n")

  const res = await generate({
    provider: "openai",
    model: MODELS.openai.chat,
    systemPrompt:
      "You are applying an approved change to specific records. The plan is settled — " +
      "your job is only to write the new field values. Return valid JSON only.",
    maxTokens: 8_000,
    temperature: 0.2,
    jsonMode: true,
    reasoningEffort: "medium",
    userPrompt: [
      `# The approved change`,
      plan.summary,
      plan.intent ? `\nUnderstood as: ${plan.intent}` : "",
      ``,
      `# Records to edit`,
      blocks,
      ``,
      `Return JSON: {"edits":[{"id":"<target id>","fields":{"title":"new value"}}]}`,
      ``,
      `RULES`,
      `- Write only the fields that actually change. Leave the rest out.`,
      `- Give the complete new value for each field, never a diff or a note about the change.`,
      `- Keep the product's existing voice, length and level of detail. You are amending, not rewriting.`,
      `- Use the exact ids given. A target you cannot sensibly change is left out of the array.`,
    ].filter(Boolean).join("\n"),
  })

  const parsed = await safeParseJSON<any>(res.content, "openai")
  const proposed: any[] = Array.isArray(parsed?.edits) ? parsed.edits : []
  const pendingChangeIds: string[] = []

  for (const t of targets) {
    const match = proposed.find(p => String(p?.id) === t.edit.id)
    if (!match) { skipped.push({ target: t.edit.target, reason: "no values produced" }); continue }

    // The registry decides what is writable — a field it does not name is
    // rejected with the real list rather than quietly dropped.
    const patch = patchSchema(t.entity).safeParse(match.fields ?? {})
    if (!patch.success) {
      skipped.push({ target: t.edit.target, reason: "proposed a field that cannot be edited" })
      continue
    }
    const fields = patch.data as Record<string, unknown>
    const changed = Object.keys(fields).filter(
      k => JSON.stringify(t.row[k]) !== JSON.stringify(fields[k]),
    )
    if (changed.length === 0) { skipped.push({ target: t.edit.target, reason: "already matches" }); continue }

    const oldValue: Record<string, unknown> = {}
    const newValue: Record<string, unknown> = {}
    for (const k of changed) { oldValue[k] = t.row[k] ?? null; newValue[k] = fields[k] }

    const staged = await stagePendingChange({
      sessionId:   args.sessionId,
      // The grouping key: every edit from this proposal carries its id, which
      // is what lets the review screen offer "accept all" and "accept this one"
      // over the same rows.
      taskId:      proposal.id,
      projectId:   proposal.projectId,
      targetTable: t.entity.table,
      targetId:    t.edit.id,
      op:          "update",
      oldValue,
      newValue,
    })
    pendingChangeIds.push(staged.id)
  }

  return { staged: pendingChangeIds.length, skipped, pendingChangeIds }
}
