/**
 * Tool: `idea_section.regenerate`
 *
 * Re-runs ONE section of a validation Idea report through the same generator
 * pipeline that produced it the first time. Use when the model needs to
 * apply structural changes (resize arrays, add new sub-objects, change
 * the verdict label) that `idea_section.targeted_edit` deliberately
 * refuses to do, or when the user says "redo this with X in mind".
 *
 * Charging:
 *   - Quick / Upgrade tier sections cost `section-rerun-quick` or
 *     `section-rerun-upgrade` (30 credits)
 *   - Full tier sections cost `section-rerun-full` (80 credits)
 *
 * The tool runs SYNCHRONOUSLY (awaits the section generation) so the model
 * gets a real result back instead of a "queued" token. For a 5-min Full
 * tier rerun this means a long-running tool call; the loop's per-tool
 * timeout is configured for this.
 */

import { z } from "zod"
import { db } from "@/lib/db"
import { registerTool } from "../registry"
import { ok, err, ERR } from "../envelope"
import type { NovaTool } from "../types"
import { runSection } from "@/lib/idea-validation/generator"
import { getSection } from "@/lib/idea-validation/sections/registry"
import { charge, refund, CreditError } from "@/lib/credits/ledger"
import { priceOf } from "@/lib/credits/metered"
import type {
  IntakeAnswers,
  ReportTier,
  UpgradeIntakeAnswers,
} from "@/lib/idea-validation/types"
import type { SectionGenerationContext } from "@/lib/idea-validation/sections/types"

const InputSchema = z.object({
  ideaId:     z.string().min(5).max(64),
  sectionKey: z.string().min(2).max(80),
  hint:       z.string().max(2000).optional().describe(
    "Optional steering note — appended to the section's user prompt so " +
    "the regen reflects what the user/model wants different this time. " +
    "Keep concise: 1-3 sentences.",
  ),
  reason:     z.string().min(8).max(500).describe(
    "Why this regen (shown to the user in the approval card + audit log).",
  ),
}).strict()

const OutputSchema = z.object({
  ideaSectionId:   z.string(),
  sectionKey:      z.string(),
  status:          z.enum(["complete", "failed"]),
  qualityScore:    z.number().nullable(),
  inputTokens:     z.number().nullable(),
  outputTokens:    z.number().nullable(),
  creditsCharged:  z.number(),
  creditsRefunded: z.number(),
  warnings:        z.array(z.string()),
  message:         z.string(),
})

type Input  = z.infer<typeof InputSchema>
type Output = z.infer<typeof OutputSchema>

function chargeActionForTier(tier: ReportTier) {
  if (tier === "full") return { action: "idea-validation.section-rerun-full" as const, amount: 80 }
  if (tier === "upgrade-quick") return { action: "idea-validation.section-rerun-upgrade" as const, amount: 30 }
  return { action: "idea-validation.section-rerun-quick" as const, amount: 30 }
}

export const ideaSectionRegenerateTool: NovaTool<Input, Output> = {
  name: "idea_section.regenerate",
  description:
    "Re-run ONE section of a validation Idea report through the AI " +
    "generator pipeline. Use for structural rewrites (resize arrays, " +
    "shift verdict, redo evidence-gathering) — for surgical single-field " +
    "edits use idea_section.targeted_edit instead. Pass ideaId, " +
    "sectionKey, optional `hint` (1-3 sentence steering note), and `reason`. " +
    "Synchronous — waits " +
    "for the regen to finish before returning.",
  inputSchema:    InputSchema,
  outputSchema:   OutputSchema,
  capability:     "canRunAI",
  intent:         "write",
  requiresProject: false,
  // Always pause for user approval — costs credits and overwrites content.
  requireApproval: true,
  cost:           { creditsCharged: priceOf("idea-validation.section-rerun-quick"), maxOutputTokens: 8_000 },
  annotations:    { readOnlyHint: false, destructiveHint: true, cacheableHint: false },

  async execute(input, ctx) {
    if (!ctx.workspaceId) return err(ERR.VALIDATION, "ToolContext.workspaceId is required")

    // ── 1. Fetch idea + verify workspace membership + grab intake blob ─
    const idea = await db.idea.findFirst({
      where: {
        id:          input.ideaId,
        deletedAt:   null,
        workspaceId: ctx.workspaceId,
        workspace:   { deletedAt: null },
      },
      select: {
        id:            true,
        kind:          true,
        rawInput:      true,
        intakeAnswers: true,
        status:        true,
      },
    })
    if (!idea) return err(ERR.NOT_FOUND, `Idea ${input.ideaId} not found in this workspace.`)

    // Don't regenerate during a full pipeline run — the orchestrator's
    // lock model assumes one writer per section. Caller should wait.
    if (idea.status === "quick_running" || idea.status === "full_running" || idea.status === "upgrade_running") {
      return err(
        ERR.CONFLICT,
        `Idea is currently in status "${idea.status}" — wait for the pipeline to finish before regenerating a section.`,
        { retryable: true },
      )
    }

    // ── 2. Load the section row + look up its SectionDef ───────────────
    const sectionRow = await db.ideaSection.findFirst({
      where: { ideaId: input.ideaId, sectionKey: input.sectionKey },
      select: { id: true, tier: true, status: true, content: true },
    })
    if (!sectionRow) {
      return err(ERR.NOT_FOUND, `Section "${input.sectionKey}" not found on idea ${input.ideaId}.`)
    }
    let def
    try {
      def = getSection(input.sectionKey)
    } catch {
      return err(ERR.VALIDATION, `Unknown section key "${input.sectionKey}" (not in the registry).`)
    }

    const tier = sectionRow.tier as ReportTier
    const { action: chargeAction, amount: chargeAmount } = chargeActionForTier(tier)

    // ── 3. Charge credits BEFORE running. If charge fails, return cleanly.
    let chargeResult: { cost: number; balanceAfter: number }
    try {
      chargeResult = await charge({
        workspaceId: ctx.workspaceId,
        action:      chargeAction,
        userId:      ctx.userId,
        note:        `Nova idea_section.regenerate ${input.ideaId}/${input.sectionKey}`,
      })
    } catch (e) {
      if (e instanceof CreditError) {
        return err(ERR.INSUFFICIENT_CREDITS, e.message, { details: { code: e.code } })
      }
      throw e
    }

    // ── 4. Build upstream snapshot from already-complete sibling sections.
    //      The regen has access to the same upstream context the original
    //      run would have had (best-effort — missing siblings ↦ skipped deps).
    const siblings = await db.ideaSection.findMany({
      where:  { ideaId: input.ideaId, status: "complete" },
      select: { sectionKey: true, content: true },
    })
    const upstream: Record<string, unknown> = {}
    for (const s of siblings) {
      if (s.sectionKey !== input.sectionKey && s.content !== null) {
        upstream[s.sectionKey] = s.content
      }
    }

    // ── 5. Build the SectionGenerationContext. For kind="upgrade" ideas
    //      we pass the upgrade intake into upgradeIntake; greenfield ideas
    //      keep IntakeAnswers in `intake`.
    const isUpgrade = idea.kind === "upgrade"
    const intakeBlob = (idea.intakeAnswers ?? {}) as Record<string, unknown>
    const baseCtx: SectionGenerationContext = {
      ideaId:        idea.id,
      rawInput:      buildRawInput(idea.rawInput, input.hint),
      intake:        isUpgrade ? {} as IntakeAnswers : (intakeBlob as IntakeAnswers),
      upgradeIntake: isUpgrade ? (intakeBlob as unknown as UpgradeIntakeAnswers) : undefined,
      upstream,
      // Filled by generator BEFORE buildPrompt if def.prefetch is defined.
      prefetched:    {},
      tier,
    }

    // ── 6. Run the section synchronously. runSection() already handles its
    //      own DB writes (status flips + token accounting + retry-counter).
    const result = await runSection(def, baseCtx)

    // ── 7. Refund on failure — partial-run charges feel scammy.
    let creditsRefunded = 0
    if (!result.ok) {
      await refund({
        workspaceId: ctx.workspaceId,
        amount:      chargeResult.cost,
        reason:      `nova.section-regen.${tier}-failure`,
        userId:      ctx.userId,
        note:        `Idea ${idea.id}: section regen ${input.sectionKey} failed — auto-refund.`,
      }).catch(() => null)
      creditsRefunded = chargeResult.cost
      return err(
        ERR.EXTERNAL_API,
        `Section regen failed: ${result.errorMsg ?? "unknown error"}. Credits refunded.`,
        { retryable: true, details: { refunded: creditsRefunded } },
      )
    }

    // ── 7b. Audit-trail note (spec §10) — prepend to criticNotes so the
    //        PDF export carries a record of what Nova regenerated and why.
    //        Best-effort: failures here are silent (don't fail the regen
    //        just because the audit append hiccuped).
    const auditLine = `[Nova regen ${new Date().toISOString().slice(0, 19)}Z] section regenerated. Reason: ${input.reason}${input.hint ? ` · hint: "${input.hint.trim()}"` : ""}`
    const updated = await db.ideaSection.findUnique({
      where:  { id: sectionRow.id },
      select: { criticNotes: true },
    }).catch(() => null)
    const prior   = updated?.criticNotes ?? ""
    const nextCritic = prior
      ? `${auditLine}\n${prior}`.slice(0, 3_000)
      : auditLine
    await db.ideaSection.update({
      where: { id: sectionRow.id },
      data:  { criticNotes: nextCritic },
    }).catch(() => null)

    return ok({
      ideaSectionId:  sectionRow.id,
      sectionKey:     input.sectionKey,
      status:         "complete",
      qualityScore:   result.critic?.qualityScore ?? null,
      inputTokens:    result.inputTokens ?? null,
      outputTokens:   result.outputTokens ?? null,
      creditsCharged: chargeResult.cost,
      creditsRefunded,
      warnings:       result.warnings ?? [],
      message:        `Regenerated ${input.sectionKey}. Reason: ${input.reason}`,
    })
  },
}

registerTool(ideaSectionRegenerateTool)

// ── Helpers ──────────────────────────────────────────────────────────────

/**
 * Inject the optional hint into the raw input so the section's prompt
 * picks it up without us having to fork every section's buildPrompt.
 * Tiny formatting marker keeps the boundary obvious in logs.
 */
function buildRawInput(rawInput: string, hint?: string): string {
  if (!hint || !hint.trim()) return rawInput
  return `${rawInput}\n\n[Nova regen hint — apply to this section only]: ${hint.trim()}`
}
