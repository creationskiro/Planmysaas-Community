/**
 * In-idea report versioning — project-style per-section version history.
 * ───────────────────────────────────────────────────────────────────────────
 * Replaces the old "clone the whole Idea into a new row on re-validate"
 * model (supersededByIdeaId chain), which produced two indistinguishable
 * Idea entries and no way to merge. Now a single Idea carries:
 *
 *   • IdeaSectionVersion — an immutable snapshot written on EVERY run of a
 *     section (first validation, targeted re-run, or full re-validate).
 *     IdeaSection.content stays as a denormalized mirror of the CURRENT
 *     snapshot (IdeaSection.currentVersionId) so every existing reader keeps
 *     working with zero changes.
 *
 *   • IdeaReportVersion — the report-level "version" the founder switches
 *     between. Its `manifest` maps sectionKey → IdeaSectionVersion.id, so a
 *     past version renders the exact section snapshots that made it up. A
 *     targeted re-run's manifest mixes new snapshots (for the sections that
 *     changed) with existing ones (for the sections that didn't) — no
 *     duplication, nothing lost.
 *
 * Everything here is best-effort: a versioning failure must NEVER fail the
 * underlying validation run. Callers wrap nothing extra — we swallow + log.
 */

import { db } from "@/lib/db"

export type RunReason = "initial" | "rerun" | "revalidate"

/** Map a pass-level reason to the per-section IdeaSectionVersion.reason. */
function sectionReason(runReason: RunReason): string {
  return runReason === "initial" ? "run" : runReason // "rerun" | "revalidate"
}

/** Short human date like "1 Sep" for auto version labels. */
function shortDate(d = new Date()): string {
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short" })
}

/** Human label for a report version, shown in the switcher. */
function reportLabel(reason: RunReason, priorCount: number): string {
  if (reason === "initial" || priorCount === 0) return "Original"
  if (reason === "rerun") return `Targeted re-run · ${shortDate()}`
  return `Re-validated · ${shortDate()}`
}

/**
 * Record an immutable snapshot of a just-completed section and point the
 * section's denormalized `content` at it. Called from the persist step of
 * the per-section runner, AFTER IdeaSection.content has been written.
 */
export async function recordSectionVersion(args: {
  ideaSectionId: string
  ideaId: string
  sectionKey: string
  content: unknown
  rawText: string | null
  qualityScore: number | null
  criticNotes: string | null
  inputTokens: number | null
  outputTokens: number | null
  modelUsed: string | null
  runReason: RunReason
}): Promise<void> {
  try {
    const count = await db.ideaSectionVersion.count({
      where: { ideaSectionId: args.ideaSectionId },
    })
    const versionTag = `v${count + 1}`
    const row = await db.ideaSectionVersion.create({
      data: {
        ideaSectionId: args.ideaSectionId,
        ideaId: args.ideaId,
        sectionKey: args.sectionKey,
        versionTag,
        content: (args.content ?? null) as never,
        rawText: args.rawText,
        qualityScore: args.qualityScore,
        criticNotes: args.criticNotes,
        inputTokens: args.inputTokens,
        outputTokens: args.outputTokens,
        modelUsed: args.modelUsed,
        reason: sectionReason(args.runReason),
      },
      select: { id: true },
    })
    await db.ideaSection.update({
      where: { id: args.ideaSectionId },
      data: { currentVersionId: row.id },
    })
  } catch (e) {
    console.warn(
      `[versioning] recordSectionVersion failed for ${args.sectionKey}:`,
      (e as Error)?.message,
    )
  }
}

/**
 * Determine the reason for the pass about to run. Called at the top of the
 * orchestrator so every section snapshot in this pass is tagged consistently
 * and the closing report snapshot matches.
 */
export async function resolveRunReason(args: {
  ideaId: string
  isTargetedReRun: boolean
}): Promise<RunReason> {
  if (args.isTargetedReRun) return "rerun"
  const prior = await db.ideaReportVersion
    .count({ where: { ideaId: args.ideaId } })
    .catch(() => 0)
  return prior === 0 ? "initial" : "revalidate"
}

/**
 * Record a founder edit ("Fix with AI" accepted) as a new section version and
 * keep the current report version's manifest pointing at it, so the switcher's
 * current view reflects the edit without spawning a whole new report version.
 * Best-effort — never fails the edit itself. Returns the new version id.
 */
export async function recordSectionEdit(args: {
  ideaSectionId: string
  ideaId: string
  sectionKey: string
  content: unknown
  rawText: string | null
  qualityScore: number | null
  criticNotes: string | null
  modelUsed: string | null
}): Promise<void> {
  try {
    const count = await db.ideaSectionVersion.count({ where: { ideaSectionId: args.ideaSectionId } })
    const versionTag = `v${count + 1}`
    const row = await db.ideaSectionVersion.create({
      data: {
        ideaSectionId: args.ideaSectionId,
        ideaId: args.ideaId,
        sectionKey: args.sectionKey,
        versionTag,
        content: (args.content ?? null) as never,
        rawText: args.rawText,
        qualityScore: args.qualityScore,
        criticNotes: args.criticNotes,
        modelUsed: args.modelUsed,
        reason: "edit",
      },
      select: { id: true },
    })
    await db.ideaSection.update({
      where: { id: args.ideaSectionId },
      data: { currentVersionId: row.id },
    })

    // Keep the idea's CURRENT report version manifest accurate for this
    // section, so switching to "current" shows the edit. Past versions keep
    // their own snapshots untouched.
    const idea = await db.idea.findUnique({
      where: { id: args.ideaId },
      select: { currentReportVersionId: true },
    })
    if (idea?.currentReportVersionId) {
      const rv = await db.ideaReportVersion.findUnique({
        where: { id: idea.currentReportVersionId },
        select: { manifest: true },
      })
      const manifest = { ...((rv?.manifest ?? {}) as Record<string, string>) }
      manifest[args.sectionKey] = row.id
      await db.ideaReportVersion.update({
        where: { id: idea.currentReportVersionId },
        data: { manifest: manifest as never },
      })
    }
  } catch (e) {
    console.warn(`[versioning] recordSectionEdit failed for ${args.sectionKey}:`, (e as Error)?.message)
  }
}

/**
 * Snapshot the current state of all complete sections into a new
 * IdeaReportVersion and make it the idea's current version. Called once at
 * the end of a pipeline pass. The manifest captures each section's current
 * snapshot id, so switching to this version later renders exactly this state.
 */
export async function snapshotReportVersion(args: {
  ideaId: string
  runReason: RunReason
}): Promise<{ id: string; versionTag: string } | null> {
  try {
    const sections = await db.ideaSection.findMany({
      where: {
        ideaId: args.ideaId,
        status: "complete",
        currentVersionId: { not: null },
      },
      select: { sectionKey: true, currentVersionId: true },
    })
    if (sections.length === 0) return null

    const manifest: Record<string, string> = {}
    for (const s of sections) {
      if (s.currentVersionId) manifest[s.sectionKey] = s.currentVersionId
    }

    const prior = await db.ideaReportVersion.count({ where: { ideaId: args.ideaId } })
    const versionTag = `v${prior + 1}`
    const label = reportLabel(args.runReason, prior)

    const row = await db.ideaReportVersion.create({
      data: {
        ideaId: args.ideaId,
        versionTag,
        label,
        reason: args.runReason,
        manifest: manifest as never,
      },
      select: { id: true, versionTag: true },
    })
    await db.idea
      .update({
        where: { id: args.ideaId },
        data: { currentReportVersionId: row.id },
      })
      .catch(() => null)
    return row
  } catch (e) {
    console.warn(
      `[versioning] snapshotReportVersion failed for idea ${args.ideaId}:`,
      (e as Error)?.message,
    )
    return null
  }
}
