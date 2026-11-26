// ────────────────────────────────────────────────────────────────────────────
// What Nova is allowed to edit, declared once.
//
// The five hand-written write tools (idea, definition, feature, phase, founder
// notes) are ~129 lines each and cover five of the roughly twenty things a
// founder can see in a project. Writing the other fifteen the same way is two
// thousand lines of near-identical code, and every new surface would need
// another one — which is exactly why decisions, initiatives, bugs, checklists
// and release plans had no Nova tools at all.
//
// So the *shape* of an editable thing is declared here instead, and one
// generic tool set reads this registry. Adding a surface to Nova becomes a
// dozen lines in this file rather than a new tool.
//
// Three rules hold the safety line, and none of them are negotiable per-entity:
//
//   1. `table` must be a StageableTable. That union, plus the router in
//      pending-changes/apply.ts, is the allowlist — an entity cannot name a
//      table the apply path does not already know how to write.
//   2. `scope` must prove the row belongs to the caller's project. It returns
//      a Prisma `where`, and every read and write goes through it, so a
//      guessed id from another workspace finds nothing.
//   3. `fields` is the complete set of editable columns. Anything not named
//      here cannot be written, whatever the model asks for — ids, foreign
//      keys, timestamps and ownership columns are simply absent.
//
// Nothing here writes. Everything produced by these definitions is staged as a
// NovaPendingChange for the founder to review, exactly like the hand-written
// tools.
// ────────────────────────────────────────────────────────────────────────────

import { z } from "zod"
import { db } from "@/lib/db"
import type { StageableTable } from "@/lib/nova/pending-changes/types"

/** A Prisma `where` that is true only for rows inside this project. */
export type ScopeWhere = Record<string, unknown>

export interface EditableEntity {
  /** What Nova calls it. Stable — it appears in tool arguments. */
  key: string
  /** How a person says it, for messages and the pending-changes list. */
  label: string
  /** Plural, for list output. */
  labelPlural: string
  /** Must exist in StageableTable and in apply.ts's router. */
  table: StageableTable
  /** Prisma delegate name on `db`. */
  model: keyof typeof db
  /** Where the founder sees these, so Nova can point at the right screen. */
  surface: string
  /** One line telling the model when this entity is the right one. */
  description: string
  /** Proves ownership. `id` omitted when listing a whole project. */
  scope: (projectId: string, id?: string) => ScopeWhere
  /** The only writable columns. */
  fields: Record<string, z.ZodTypeAny>
  /** Columns to show when listing, beyond id. */
  listFields: string[]
  /** Builds the one-line summary shown in a list. */
  summarise: (row: Record<string, any>) => string
  /** Default ordering for list output. */
  orderBy?: Record<string, "asc" | "desc">
}

// ── Field vocabularies shared across entities ───────────────────────────────
const title = z.string().min(1).max(200)
const longText = z.string().max(4000)
const shortText = z.string().max(1000)
const order = z.number().int().min(0).max(10_000)
const jsonList = z.unknown()

/** Status and priority columns are plain strings in the schema, written by
 *  several generators over time. A hard enum here would reject values the app
 *  itself already stores, so the accepted values are guidance for the model
 *  rather than a constraint that can fail a legitimate edit. */
const choice = (...values: string[]) =>
  z.string().min(1).max(40).describe(`usually one of: ${values.join(", ")}`)

/** Direct-ownership scope: the row carries projectId itself. */
const byProject = (projectId: string, id?: string): ScopeWhere =>
  id ? { id, projectId } : { projectId }

export const EDITABLE_ENTITIES: EditableEntity[] = [
  {
    key: "decision",
    label: "Architecture decision",
    labelPlural: "Architecture decisions",
    table: "ArchitectureDecision",
    model: "architectureDecision",
    surface: "Decisions",
    description:
      "A recorded architectural decision (ADR): what was decided, why, what it costs, what was rejected.",
    scope: byProject,
    fields: {
      title,
      status: choice("proposed", "accepted", "superseded", "rejected"),
      context: longText,
      decision: longText,
      rationale: longText,
      consequences: longText,
      alternatives: longText,
      tags: jsonList,
      order,
    },
    listFields: ["title", "status", "order"],
    summarise: r => `${r.title} — ${r.status}`,
    orderBy: { order: "asc" },
  },
  {
    key: "initiative",
    label: "Initiative",
    labelPlural: "Initiatives",
    table: "Initiative",
    model: "initiative",
    surface: "Initiatives",
    description: "A body of work above individual features — a goal with epics under it.",
    scope: byProject,
    fields: {
      title,
      description: longText,
      goal: shortText,
      epics: jsonList,
      status: choice("planned", "in-progress", "done", "parked"),
      priority: choice("low", "medium", "high", "critical"),
      order,
    },
    listFields: ["title", "status", "priority", "order"],
    summarise: r => `${r.title} — ${r.status}, ${r.priority} priority`,
    orderBy: { order: "asc" },
  },
  {
    key: "event_flow",
    label: "Event flow",
    labelPlural: "Event flows",
    table: "EventFlowDefinition",
    model: "eventFlowDefinition",
    surface: "Event Flows",
    description: "A named flow through the system — what triggers it, the actions it runs, the states it moves through, and what is automated.",
    scope: byProject,
    fields: {
      name: title,
      domain: shortText,
      trigger: shortText,
      actions: jsonList,
      states: jsonList,
      automations: jsonList,
      notes: longText,
      order,
    },
    listFields: ["name", "domain", "order"],
    summarise: r => (r.domain ? `${r.name} (${r.domain})` : String(r.name)),
    orderBy: { order: "asc" },
  },
  {
    key: "change_request",
    label: "Change request",
    labelPlural: "Change requests",
    table: "ChangeRequest",
    model: "changeRequest",
    surface: "Change Requests",
    description: "A proposed change to scope after planning — what changes and why.",
    scope: byProject,
    fields: {
      title,
      type: shortText,
      description: longText,
      rationale: longText,
      status: choice("proposed", "approved", "rejected", "applied"),
      priority: choice("low", "medium", "high", "critical"),
      estimatedEffort: shortText,
      affectedModules: jsonList,
    },
    listFields: ["title", "status", "priority"],
    summarise: r => `${r.title} — ${r.status}`,
  },
  {
    key: "bug",
    label: "Bug report",
    labelPlural: "Bug reports",
    table: "BugReport",
    model: "bugReport",
    surface: "Bugs",
    description: "A defect recorded against the project.",
    scope: byProject,
    fields: {
      title,
      description: longText,
      severity: choice("low", "medium", "high", "critical"),
      priority: choice("low", "medium", "high", "critical"),
      module: shortText,
      reproductionNotes: longText,
      workaroundNotes: longText,
      discoveredVersion: shortText,
      targetFixVersion: shortText,
      status: choice("open", "in-progress", "resolved", "wont-fix"),
    },
    listFields: ["title", "status", "severity"],
    summarise: r => `${r.title} — ${r.status}`,
  },
  {
    key: "improvement",
    label: "Improvement",
    labelPlural: "Improvements",
    table: "SuggestedImprovement",
    model: "suggestedImprovement",
    surface: "Improvements",
    description: "A suggested improvement that is not a defect and not yet a feature.",
    scope: byProject,
    fields: {
      title,
      category: shortText,
      description: longText,
      rationale: longText,
      source: shortText,
      priority: choice("low", "medium", "high", "critical"),
      status: choice("open", "accepted", "declined", "done"),
    },
    listFields: ["title", "status", "priority"],
    summarise: r => `${r.title} — ${r.status}`,
  },
  {
    key: "feedback",
    label: "Feedback item",
    labelPlural: "Feedback",
    table: "FeedbackItem",
    model: "feedbackItem",
    surface: "Backlog → Feedback",
    description: "Something a user or customer said about the product, kept as raw input before it becomes anything.",
    scope: byProject,
    fields: {
      title,
      description: longText,
      source: shortText,
      category: shortText,
      sentiment: choice("positive", "neutral", "negative"),
      priority: choice("low", "medium", "high", "critical"),
      authorName: shortText,
      status: choice("new", "triaged", "actioned", "closed"),
    },
    listFields: ["title", "status", "sentiment"],
    summarise: r => `${r.title} — ${r.status}`,
  },
  {
    key: "checklist_item",
    label: "Checklist item",
    labelPlural: "Checklist items",
    table: "ChecklistItem",
    model: "checklistItem",
    surface: "Checklist",
    description: "One launch-checklist line and whether it is ticked.",
    scope: byProject,
    fields: {
      label: title,
      category: shortText,
      checked: z.boolean(),
      sortOrder: order,
    },
    listFields: ["label", "category", "checked", "sortOrder"],
    summarise: r => `${r.checked ? "done" : "open"} — ${r.label}`,
    orderBy: { sortOrder: "asc" },
  },
  {
    key: "feature",
    label: "Feature",
    labelPlural: "Features",
    table: "FeatureSpec",
    model: "featureSpec",
    surface: "Features",
    description: "One feature specification — who it is for, what it does, how it behaves.",
    // Nested: ownership runs through the version that holds the spec.
    scope: (projectId, id) =>
      id
        ? { id, featureSpecVersion: { projectId } }
        : { featureSpecVersion: { projectId } },
    fields: {
      title,
      purpose: longText,
      actor: shortText,
      workflow: longText,
      module: shortText,
      inputs: jsonList,
      outputs: jsonList,
      validations: jsonList,
      rules: jsonList,
      states: jsonList,
      edgeCases: jsonList,
      order,
    },
    listFields: ["title", "module", "order"],
    summarise: r => (r.module ? `${r.title} [${r.module}]` : String(r.title)),
    orderBy: { order: "asc" },
  },
  {
    key: "architecture_node",
    label: "Architecture node",
    labelPlural: "Architecture nodes",
    table: "ArchitectureNode",
    model: "architectureNode",
    surface: "Architecture",
    description: "One box in the architecture diagram — a module, service or store.",
    // Nested: ownership runs through the version that holds the node.
    scope: (projectId, id) =>
      id
        ? { id, architectureVersion: { projectId } }
        : { architectureVersion: { projectId } },
    fields: {
      label: title,
      type: shortText,
      description: longText,
      order,
    },
    listFields: ["label", "type", "order"],
    summarise: r => `${r.label} (${r.type})`,
    orderBy: { order: "asc" },
  },
]

export function findEntity(key: string): EditableEntity | undefined {
  return EDITABLE_ENTITIES.find(e => e.key === key)
}

export function entityKeys(): string[] {
  return EDITABLE_ENTITIES.map(e => e.key)
}

/** The Zod object for one entity's editable fields, every field optional. */
export function patchSchema(entity: EditableEntity): z.ZodObject<z.ZodRawShape> {
  const shape = Object.fromEntries(
    Object.entries(entity.fields).map(([name, schema]) => [name, schema.optional()]),
  ) as z.ZodRawShape
  return z.object(shape).strict()
}

/** The Prisma delegate for an entity, typed loosely on purpose — the registry
 *  is the allowlist, so the delegate name is already known-good. */
export function delegateFor(entity: EditableEntity): any {
  return (db as any)[entity.model]
}
