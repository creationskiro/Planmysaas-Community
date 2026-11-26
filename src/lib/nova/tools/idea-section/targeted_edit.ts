/**
 * Tool: `idea_section.targeted_edit`
 *
 * Apply 1+ surgical JSON-Pointer patches to an IdeaSection's `content` blob.
 * Spec: docs/idea-validation/12-NOVA-INTELLIGENT-EDITS.md §2.2.
 *
 * Operations supported (RFC-6901 JSON-Pointer paths, RFC-6902-style ops
 * minus `move`/`copy`/`test` — those add no value here and broaden the
 * surface area):
 *   - `replace`  — overwrite the value at an existing path
 *   - `set`      — same as replace but tolerant: creates the key if missing
 *                  on an existing parent object (not on arrays — array
 *                  growth uses `append`)
 *   - `remove`   — delete the key/index at path
 *   - `append`   — push to an array at path
 *
 * Approval semantics:
 *   - `intent: "write"` + `requireApproval: true` — Nova loop pauses for
 *     HITL confirmation. The user sees (sectionKey, patches, oldValue→newValue
 *     diff, reason) before approving.
 *
 * Future migration (when NovaPendingChange schema gains `ideaId`):
 *   Spec §2.2 wants this tool to stage a NovaPendingChange row and let the
 *   user accept/reject from /pending. The model currently writes directly
 *   on approval — gated by `requireApproval`. Moving to pending-change
 *   requires a Prisma migration (add ideaId + relax projectId NOT NULL on
 *   NovaPendingChange), which is a catastrophic-action gate per CLAUDE.md.
 *   See TODO at the bottom of this file.
 */

import { z } from "zod"
import { db } from "@/lib/db"
import { registerTool } from "../registry"
import { ok, err, ERR } from "../envelope"
import type { NovaTool } from "../types"

// ── Input / output schemas ──────────────────────────────────────────────

const PatchSchema = z.discriminatedUnion("op", [
  z.object({
    op:    z.literal("replace"),
    path:  z.string().min(1).max(300),
    value: z.unknown(),
  }),
  z.object({
    op:    z.literal("set"),
    path:  z.string().min(1).max(300),
    value: z.unknown(),
  }),
  z.object({
    op:    z.literal("remove"),
    path:  z.string().min(1).max(300),
  }),
  z.object({
    op:    z.literal("append"),
    path:  z.string().min(1).max(300),
    value: z.unknown(),
  }),
])

const InputSchema = z.object({
  ideaId:     z.string().min(5).max(64),
  sectionKey: z.string().min(2).max(80),
  patches:    z.array(PatchSchema).min(1).max(30).describe(
    "Up to 30 JSON-Pointer patches against the section's `content` blob. " +
    "Path uses RFC-6901 form (e.g. '/topThreeStrengths/0', " +
    "'/evidenceTrail/2/summary'). Read the section first via " +
    "idea_section.read so paths reference real keys. The whole patch set " +
    "is rejected atomically if any patch fails — no partial writes.",
  ),
  reason:     z.string().min(8).max(500),
}).strict()

const OutputSchema = z.object({
  ideaSectionId:  z.string(),
  sectionKey:     z.string(),
  patchesApplied: z.number(),
  changedPaths:   z.array(z.string()),
  diff: z.array(z.object({
    path:     z.string(),
    op:       z.enum(["replace", "set", "remove", "append"]),
    oldValue: z.unknown(),
    newValue: z.unknown(),
  })),
  message:        z.string(),
})

type Input  = z.infer<typeof InputSchema>
type Output = z.infer<typeof OutputSchema>
type Patch  = z.infer<typeof PatchSchema>

// ── JSON-Pointer helpers (RFC-6901) ──────────────────────────────────────
//
// JSON-Pointer differs from dotted paths in two important ways:
//   - Always starts with "/" (the root "" empty pointer is not allowed
//     here — patching the entire blob isn't a use case we support).
//   - "/" inside a key is encoded as "~1"; "~" is encoded as "~0".
//
// We implement the minimum needed for the four ops above. Anything more
// exotic (whole-document replace, JSON Patch test-ops) is intentionally
// out of scope.

function unescapeSegment(seg: string): string {
  // Order matters per RFC-6901: ~1 → "/" first, then ~0 → "~".
  return seg.replace(/~1/g, "/").replace(/~0/g, "~")
}

function splitPointer(pointer: string): string[] {
  if (!pointer.startsWith("/")) {
    throw new Error(`Invalid JSON-Pointer "${pointer}" — must start with "/".`)
  }
  return pointer.slice(1).split("/").map(unescapeSegment)
}

interface NavStep {
  parent: Record<string, unknown> | unknown[]
  key:    string | number
  value:  unknown
}

/**
 * Navigate to the slot referenced by a JSON-Pointer.
 *  - When `createMissing` is true, a missing final key on an OBJECT parent
 *    is allowed (returns `{ value: undefined }`). Used by `set`.
 *  - Otherwise the path must point to an existing slot.
 *
 * Throws on:
 *   - intermediate node missing / wrong type
 *   - array index out of range
 *   - asking for a non-numeric segment on an array
 *   - createMissing requested on an array (use `append` for array growth)
 */
function navigate(
  root: unknown,
  pointer: string,
  createMissing: boolean,
): NavStep {
  const segments = splitPointer(pointer)
  if (segments.length === 0) {
    throw new Error("Empty JSON-Pointer — root replacement not supported.")
  }
  let node: unknown = root
  for (let i = 0; i < segments.length - 1; i++) {
    const seg = segments[i]
    if (node === null || typeof node !== "object") {
      throw new Error(`Path "${pointer}" expects object/array at depth ${i} but found ${typeof node}.`)
    }
    if (Array.isArray(node)) {
      const idx = Number(seg)
      if (!Number.isInteger(idx) || idx < 0 || idx >= node.length) {
        throw new Error(`Segment "${seg}" at depth ${i} is not a valid index into array of length ${node.length}.`)
      }
      node = node[idx]
    } else {
      const obj = node as Record<string, unknown>
      if (!(seg in obj)) {
        throw new Error(`Segment "${seg}" not found on object at depth ${i}.`)
      }
      node = obj[seg]
    }
  }
  const last = segments[segments.length - 1]
  if (node === null || typeof node !== "object") {
    throw new Error(`Cannot patch primitive at "${pointer}" — parent is not an object/array.`)
  }
  if (Array.isArray(node)) {
    const idx = Number(last)
    if (!Number.isInteger(idx) || idx < 0 || idx >= node.length) {
      throw new Error(`Final segment "${last}" is not a valid index into array of length ${node.length}.`)
    }
    return { parent: node, key: idx, value: node[idx] }
  }
  const obj = node as Record<string, unknown>
  if (!(last in obj)) {
    if (!createMissing) {
      throw new Error(`Key "${last}" not found on object. Use op="set" if you intend to create it.`)
    }
    return { parent: obj, key: last, value: undefined }
  }
  return { parent: obj, key: last, value: obj[last] }
}

/**
 * Navigate to the ARRAY referenced by a JSON-Pointer (for `append`).
 * Throws if the target isn't an array.
 */
function navigateArray(root: unknown, pointer: string): unknown[] {
  const segments = splitPointer(pointer)
  let node: unknown = root
  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i]
    if (node === null || typeof node !== "object") {
      throw new Error(`Path "${pointer}" expects object/array at depth ${i} but found ${typeof node}.`)
    }
    if (Array.isArray(node)) {
      const idx = Number(seg)
      if (!Number.isInteger(idx) || idx < 0 || idx >= node.length) {
        throw new Error(`Segment "${seg}" at depth ${i} is not a valid index into array of length ${node.length}.`)
      }
      node = node[idx]
    } else {
      const obj = node as Record<string, unknown>
      if (!(seg in obj)) {
        throw new Error(`Segment "${seg}" not found on object at depth ${i}.`)
      }
      node = obj[seg]
    }
  }
  if (!Array.isArray(node)) {
    throw new Error(`Path "${pointer}" must point to an array for op="append" but found ${typeof node}.`)
  }
  return node
}

interface DiffEntry {
  path:     string
  op:       Patch["op"]
  oldValue: unknown
  newValue: unknown
}

/**
 * Apply a single patch to the (already cloned) content blob in place.
 * Returns a diff entry for the response. Throws on any error so the caller
 * can roll back the entire patch set (atomic-or-nothing semantics).
 */
function applyPatch(content: Record<string, unknown>, patch: Patch): DiffEntry {
  switch (patch.op) {
    case "replace": {
      const step = navigate(content, patch.path, false)
      const oldValue = step.value
      if (Array.isArray(step.parent)) {
        ;(step.parent as unknown[])[step.key as number] = patch.value
      } else {
        ;(step.parent as Record<string, unknown>)[step.key as string] = patch.value
      }
      return { path: patch.path, op: "replace", oldValue, newValue: patch.value }
    }
    case "set": {
      const step = navigate(content, patch.path, true)
      const oldValue = step.value
      if (Array.isArray(step.parent)) {
        ;(step.parent as unknown[])[step.key as number] = patch.value
      } else {
        ;(step.parent as Record<string, unknown>)[step.key as string] = patch.value
      }
      return { path: patch.path, op: "set", oldValue, newValue: patch.value }
    }
    case "remove": {
      const step = navigate(content, patch.path, false)
      const oldValue = step.value
      if (Array.isArray(step.parent)) {
        ;(step.parent as unknown[]).splice(step.key as number, 1)
      } else {
        delete (step.parent as Record<string, unknown>)[step.key as string]
      }
      return { path: patch.path, op: "remove", oldValue, newValue: undefined }
    }
    case "append": {
      const arr = navigateArray(content, patch.path)
      const oldLen = arr.length
      arr.push(patch.value)
      return {
        path:     `${patch.path}/${oldLen}`,
        op:       "append",
        oldValue: undefined,
        newValue: patch.value,
      }
    }
  }
}

// ── Tool definition ──────────────────────────────────────────────────────

export const ideaSectionTargetedEditTool: NovaTool<Input, Output> = {
  name: "idea_section.targeted_edit",
  description:
    "Apply 1-30 surgical patches to an IdeaSection's content blob. Pass " +
    "ideaId + sectionKey + a patches array. Each patch has " +
    "{op:'replace'|'set'|'remove'|'append', path:<RFC-6901 JSON-Pointer>, " +
    "value?:...}. Examples: " +
    "{op:'replace', path:'/topThreeStrengths/0', value:'New strength'}, " +
    "{op:'remove', path:'/evidenceTrail/3'}, " +
    "{op:'append', path:'/evidenceTrail', value:{type:'reddit',quote:'...'}}. " +
    "Read the section first via idea_section.read so paths reference real " +
    "keys. CANNOT edit quick-verdict / upgrade-verdict (use regenerate). " +
    "Atomic — all patches succeed or none apply. Always paused for " +
    "user approval — explain the proposed diff clearly first.",
  inputSchema:    InputSchema,
  outputSchema:   OutputSchema,
  capability:     "canWrite",
  intent:         "write",
  requiresProject: false,
  // Always pause for user approval — this overwrites AI-generated content
  // the founder paid for. Even in full-auto mode the user sees the diff.
  requireApproval: true,
  cost:           { creditsCharged: 0 },
  annotations:    { readOnlyHint: false, destructiveHint: true, cacheableHint: false },

  async execute(input, ctx) {
    if (!ctx.workspaceId) {
      return err(ERR.VALIDATION, "ToolContext.workspaceId is required")
    }

    // Verdict sections drive Idea.verdict / verdictScore / verdictBlurb on
    // the Idea row — a targeted patch here would desync those three fields.
    // Force the model to use regenerate, which handles the lift correctly.
    if (input.sectionKey === "quick-verdict" || input.sectionKey === "upgrade-verdict") {
      return err(
        ERR.VALIDATION,
        `Section "${input.sectionKey}" cannot be edited in place. ` +
        `It drives the Idea-row verdict fields. Use idea_section.regenerate instead.`,
      )
    }

    const section = await db.ideaSection.findFirst({
      where: {
        ideaId:     input.ideaId,
        sectionKey: input.sectionKey,
        idea: {
          deletedAt:   null,
          workspaceId: ctx.workspaceId,
          workspace:   { deletedAt: null },
        },
      },
      select: {
        id:          true,
        ideaId:      true,
        sectionKey:  true,
        status:      true,
        content:     true,
        criticNotes: true,
      },
    })
    if (!section) {
      return err(ERR.NOT_FOUND, `Section "${input.sectionKey}" not found for idea ${input.ideaId}.`)
    }
    if (section.status !== "complete") {
      return err(
        ERR.VALIDATION,
        `Section status is "${section.status}" — only "complete" sections can be edited. ` +
        `Wait for the run to finish, or regenerate if it failed.`,
      )
    }
    if (section.content === null) {
      return err(ERR.VALIDATION, "Section has no content yet.")
    }

    // Size guard — spec §2.2: 50KB total `after` size.
    // Deep-clone via structuredClone (sections are bounded JSON, safe).
    const next = structuredClone(section.content) as Record<string, unknown>

    const diff: DiffEntry[] = []
    try {
      for (const p of input.patches) {
        diff.push(applyPatch(next, p))
      }
    } catch (e) {
      // Atomic: if any patch fails, the whole set is rejected. `next` is
      // discarded; the DB row stays untouched.
      return err(
        ERR.VALIDATION,
        `Patch failed — no changes applied: ${(e as Error).message}`,
        { retryable: true },
      )
    }

    // Size cap on resulting blob.
    const serialized = JSON.stringify(next)
    if (serialized.length > 50_000) {
      return err(
        ERR.VALIDATION,
        `Patched content exceeds 50KB (size=${serialized.length}). ` +
        `Trim the patch set or use idea_section.regenerate for large rewrites.`,
      )
    }

    // No-op guard.
    if (serialized === JSON.stringify(section.content)) {
      return err(ERR.VALIDATION, "Patch set is a no-op — content unchanged.")
    }

    // Audit-trail append per spec §10. We prepend so the most recent edit
    // is at the top; entries are short (single-line) and capped at ~3KB.
    const auditLine = `[Nova edit ${new Date().toISOString().slice(0, 19)}Z] ${input.patches.length} patch(es): ${input.reason}`
    const prior = section.criticNotes ?? ""
    const nextCritic = prior
      ? `${auditLine}\n${prior}`.slice(0, 3_000)
      : auditLine

    await db.ideaSection.update({
      where: { id: section.id },
      data:  {
        content:     next as unknown as never,
        criticNotes: nextCritic,
        // The section's content just changed, so it "completed" now. This is
        // not bookkeeping: a promoted Project holds a frozen snapshot of the
        // idea's validation, and the "your validation changed since this
        // project was built" banner fires on the newest section completedAt
        // being later than the project's baseline. Without this, correcting a
        // section through Nova left that timestamp at its original run — the
        // banner never appeared, and the project silently kept generating
        // from the uncorrected baseline. Reported by a founder who fixed
        // Founder-Market-Fit in the idea and saw nothing change downstream.
        completedAt: new Date(),
      },
    })

    return ok({
      ideaSectionId:  section.id,
      sectionKey:     section.sectionKey,
      patchesApplied: input.patches.length,
      changedPaths:   diff.map((d) => d.path),
      diff,
      message:        `Applied ${input.patches.length} patch(es) to ${section.sectionKey}. Reason: ${input.reason}`,
    })
  },
}

registerTool(ideaSectionTargetedEditTool)

// ── TODO ─────────────────────────────────────────────────────────────────
//
// Spec §2.2 wants this tool to stage a NovaPendingChange row + commit on
// /pending acceptance, mirroring feature.update / phase.update etc. The
// current implementation does a direct DB write gated by
// `requireApproval: true` (the Nova loop pauses for HITL confirmation).
//
// To move to NovaPendingChange we need a Prisma migration:
//   - Add `ideaId String?` column with relation to Idea
//   - Relax `projectId String` to `String?` (NOT NULL → nullable)
//   - Add XOR check so each row pins to exactly one of (projectId, ideaId)
//   - Update apply.ts router to route by targetTable === "IdeaSection"
//
// Migration is a catastrophic-action gate per CLAUDE.md (touches a core
// Nova table). Awaiting explicit user approval before scheduling.
