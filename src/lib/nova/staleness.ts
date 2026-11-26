/**
 * Staleness — when a finished stage no longer describes the current plan.
 *
 * Pure (no database) so it can be tested directly; dependencies.ts attaches
 * it to the stage snapshot and re-exports it.
 */

import type { GenerationStage, StageStatus } from "./dependencies"

/**
 * What each stage READS — a superset of STAGE_DEPS (the hard gate). A stage is
 * STALE when anything it reads is newer than it: the founder regenerated the
 * architecture, so the feature specs written against the old one no longer
 * describe the plan. Nothing used to notice. Generate All skipped every
 * existing stage, so one regenerated stage left the rest of the blueprint
 * describing a different product — and the export stitched them together.
 *
 * Architecture's hard gate is only `idea` (it synthesises a product
 * definition when missing), but it is built FROM the product definition, so
 * a newer product definition makes it stale.
 *
 * `idea` (ProjectIdea, incl. the project brief) is read by every stage that
 * carries the spine — platforms, features, market, team, sign-in, brand —
 * so changing the brief makes each of them out of date (2026-10-03).
 */
export const STALE_DEPS: Record<GenerationStage, GenerationStage[]> = {
  idea:               [],
  research:           [],
  analysis:           ["research"],
  product_definition: ["research", "idea"],
  architecture:       ["product_definition", "idea"],
  features:           ["product_definition", "architecture", "idea"],
  tech_design:        ["product_definition", "architecture", "features", "idea"],
  phases:             ["product_definition", "architecture", "features", "idea"],
  event_flows:        ["architecture", "features"],
  decisions:          ["architecture", "tech_design"],
  initiatives:        ["features", "phases"],
  release_planning:   ["features", "phases", "tech_design"],
  frontend_blueprint: ["product_definition", "features", "tech_design", "idea"],
  prompts:            ["architecture", "features", "tech_design", "phases", "idea"],
  documentation:      ["architecture", "features", "tech_design", "phases", "idea"],
  bcs:                [],
}

/** Flag every complete stage whose inputs (STALE_DEPS) are newer than it. */
export function markStale(snapshot: StageStatus[]): StageStatus[] {
  const byStage = new Map(snapshot.map(s => [s.stage, s]))
  return snapshot.map(s => {
    if (!s.isComplete || !s.lastUpdatedAt) return { ...s, stale: false }
    const own = s.lastUpdatedAt.getTime()
    const newer = (STALE_DEPS[s.stage] ?? []).filter(d => {
      const up = byStage.get(d)
      return !!up?.isComplete && !!up.lastUpdatedAt && up.lastUpdatedAt.getTime() > own
    })
    return { ...s, stale: newer.length > 0, ...(newer.length ? { staleBecause: newer } : {}) }
  })
}

/**
 * Which stages a run will execute, in order. With skipExisting, a stage is
 * skipped only when it is complete, not stale, AND nothing it reads is going
 * to be regenerated earlier in the same run — otherwise regenerating the
 * product definition would leave every stage after it describing the old one.
 */
export function planAutopilotRun(
  snapshot:     StageStatus[],
  order:        GenerationStage[],
  skipExisting: boolean,
): { run: GenerationStage[]; skip: GenerationStage[] } {
  if (!skipExisting) return { run: order.slice(), skip: [] }
  const byStage = new Map(snapshot.map(s => [s.stage, s]))
  const run: GenerationStage[] = []
  const skip: GenerationStage[] = []
  const willRun = new Set<GenerationStage>()
  for (const stage of order) {
    const st = byStage.get(stage)
    const upstreamRerun = (STALE_DEPS[stage] ?? []).some(d => willRun.has(d))
    if (st?.isComplete && !st.stale && !upstreamRerun) { skip.push(stage); continue }
    willRun.add(stage)
    run.push(stage)
  }
  return { run, skip }
}
