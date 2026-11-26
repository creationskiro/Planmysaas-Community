// ────────────────────────────────────────────────────────────────────────────
// Writing the plan.
//
// This is the half of the work that used to be invisible. The existing
// "Apply to project" path asks the model for edits and stages them in the same
// motion — the founder never sees the reasoning, only the result. Here the
// model is asked for something different: a plan a person can disagree with.
//
// So the output is deliberately not edits. It names the records it intends to
// touch and says in words what would change and why, plus the two things that
// make a plan honest rather than confident — what it will NOT do, and what it
// is unsure about. Field values come later, at staging time, once the founder
// has agreed to the shape.
//
// Revisions run through the same function. The difference is the conversation
// so far, which is handed back in full: a plan that has already been told
// "no, not the billing page" should not propose the billing page again.
// ────────────────────────────────────────────────────────────────────────────

import { db } from "@/lib/db"
import { generate, safeParseJSON } from "@/lib/ai/router"
import { MODELS } from "@/lib/ai/models"
import { findEntity } from "@/lib/nova/entities/registry"
import type { ProposalPlan, PlannedEdit, ProposalSource } from "./proposal"

/** Record types a proposal may plan against, and how each is summarised. */
const PLANNABLE = ["feature", "architecture_node", "decision", "initiative"] as const

async function loadProjectRecords(projectId: string) {
  const [features, nodes, decisions, initiatives] = await Promise.all([
    db.featureSpec.findMany({
      where: { featureSpecVersion: { projectId } },
      select: { id: true, title: true, module: true, purpose: true },
      orderBy: { order: "asc" }, take: 60,
    }),
    db.architectureNode.findMany({
      where: { architectureVersion: { projectId } },
      select: { id: true, label: true, type: true },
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

  const lines: string[] = []
  const push = (heading: string, entity: string, rows: any[], describe: (r: any) => string) => {
    if (!rows.length) return
    lines.push(`## ${heading} — entity "${entity}"`)
    for (const r of rows) lines.push(`- ${r.id} · ${describe(r)}`)
    lines.push("")
  }
  push("Features", "feature", features, r =>
    `${r.title}${r.module ? ` [${r.module}]` : ""}${r.purpose ? ` — ${String(r.purpose).slice(0, 100)}` : ""}`)
  push("Architecture nodes", "architecture_node", nodes, r => `${r.label} (${r.type})`)
  push("Decisions", "decision", decisions, r => `${r.title} [${r.status}]`)
  push("Initiatives", "initiative", initiatives, r => `${r.title} [${r.status}]`)

  return { text: lines.join("\n"), empty: lines.length === 0 }
}

/** Drops anything the model invented: unknown entity types, and ids that are
 *  not in this project. A plan that names a record the founder cannot find is
 *  worse than a shorter plan. */
async function verifyEdits(projectId: string, raw: unknown): Promise<PlannedEdit[]> {
  if (!Array.isArray(raw)) return []
  const out: PlannedEdit[] = []

  for (const e of raw.slice(0, 20)) {
    const entityKey = String((e as any)?.entity ?? "")
    if (!PLANNABLE.includes(entityKey as typeof PLANNABLE[number])) continue
    const entity = findEntity(entityKey)
    if (!entity) continue

    const id = String((e as any)?.id ?? "")
    if (!id) continue

    const row = await (db as any)[entity.model].findFirst({ where: entity.scope(projectId, id) })
    if (!row) continue

    out.push({
      entity: entityKey,
      id,
      target: entity.summarise(row),
      change: String((e as any)?.change ?? "").slice(0, 400),
      why: String((e as any)?.why ?? "").slice(0, 300),
    })
  }
  return out
}

function strings(raw: unknown, max: number, cap: number): string[] {
  if (!Array.isArray(raw)) return []
  return raw
    .filter((s): s is string => typeof s === "string" && s.trim().length > 0)
    .map(s => s.trim().slice(0, cap))
    .slice(0, max)
}

export async function planChange(args: {
  projectId: string
  source: ProposalSource
  /** The conversation so far, when this is a revision. */
  history?: string
  /** What the founder said this round, when this is a revision. */
  reply?: string
}): Promise<ProposalPlan> {
  const records = await loadProjectRecords(args.projectId)
  if (records.empty) {
    return {
      summary: "This project has no features, architecture or decisions yet, so there is nothing to change.",
      intent: args.source.request,
      plannedEdits: [],
      willNotDo: ["Generate the blueprint first — a change needs something to change."],
      openQuestions: [],
      effort: "small",
    }
  }

  const isRevision = Boolean(args.reply)

  const res = await generate({
    provider: "openai",
    model: MODELS.openai.chat,
    systemPrompt:
      "You are a product engineer planning a change to an existing product plan. " +
      "You write the plan BEFORE touching anything, for a founder who will read it and push back. " +
      "Be specific and be willing to say a request cannot or should not be done. Return valid JSON only.",
    maxTokens: 6_000,
    temperature: 0.25,
    jsonMode: true,
    reasoningEffort: "medium",
    userPrompt: [
      `# What the founder asked for`,
      args.source.request,
      ``,
      ...(isRevision
        ? [
          `# The conversation so far`,
          args.history ?? "",
          ``,
          `# What the founder just said`,
          args.reply ?? "",
          ``,
          `Rewrite the plan around this. Do not re-propose anything they have already rejected.`,
          ``,
        ]
        : []),
      `# Records in this project`,
      records.text,
      ``,
      `Return JSON:`,
      `{"summary":"one sentence on what this does to the product",`,
      ` "intent":"how you understood the request, in your own words",`,
      ` "plannedEdits":[{"entity":"feature","id":"<id from the list>","change":"what changes about this record","why":"why this record"}],`,
      ` "willNotDo":["something a reasonable person might expect this to cover, and why it does not"],`,
      ` "openQuestions":["something you genuinely cannot decide without the founder"],`,
      ` "effort":"small|medium|large"}`,
      ``,
      `RULES`,
      `- "intent" is where a misreading gets caught. Say what you think they want, not what they wrote.`,
      `- Only plan edits to records the change genuinely affects. Two precise edits beat ten speculative ones, and an empty plannedEdits array is a valid, useful answer.`,
      `- Use ids exactly as listed. Never invent one.`,
      `- "change" is words, not field values. You are describing the change, not making it.`,
      `- "willNotDo" is not filler. Name the thing they might assume is included and is not.`,
      `- "openQuestions" must be answerable by the founder. Leave it empty rather than asking something you could work out yourself.`,
      `- If the request is unclear or would harm the product, say so in "summary" and leave plannedEdits empty.`,
    ].filter(Boolean).join("\n"),
  })

  const parsed = await safeParseJSON<any>(res.content, "openai")

  return {
    summary: String(parsed?.summary ?? "").slice(0, 400) || "No plan could be formed from this request.",
    intent: String(parsed?.intent ?? "").slice(0, 600),
    plannedEdits: await verifyEdits(args.projectId, parsed?.plannedEdits),
    willNotDo: strings(parsed?.willNotDo, 6, 240),
    openQuestions: strings(parsed?.openQuestions, 5, 240),
    effort: parsed?.effort === "small" || parsed?.effort === "large" ? parsed.effort : "medium",
  }
}
