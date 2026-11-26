/**
 * Centralized stage dependency map for the entire Nova generation pipeline.
 *
 * Every stage knows what it requires upstream. The checker returns a
 * structured "missing list" so:
 *   - Per-page generate endpoints can return 422 with actionable error
 *   - Autopilot can run stages in the correct order
 *   - UI can dim/disable buttons until prereqs are met
 *
 * Dependency graph (proper sequential order for first-version SaaS plan):
 *
 *   1. idea (manual — project creation)
 *           │
 *           ▼
 *   2. research            (market intel — needed for everything downstream)
 *           │
 *           ▼
 *   3. analysis            (PMF + market scoring on top of research)
 *           │
 *           ▼
 *   4. product_definition  (vision, modules, roles — informed by research)
 *           │
 *           ▼
 *   5. architecture        (tech stack + components — informed by product def)
 *           │
 *           ▼
 *   6. features            (specs per module — informed by arch)
 *           │
 *  ┌────────┼────────┬────────┬────────┐
 *  ▼        ▼        ▼        ▼        ▼
 *   7. tech_design  8. phases  9. event_flows
 *   │        │        │
 *   ▼        ▼        ▼
 *  10. decisions   11. initiatives  12. release_planning
 *   │
 *   ▼
 *  13. frontend_blueprint   (UI — needs tech design + features)
 *           │
 *           ▼
 *  14. prompts              (final coding pack — needs everything)
 *           │
 *           ▼
 *  15. documentation        (PRD — needs everything)
 *
 *  bcs is recomputed after every meaningful change (no upstream gate).
 */

import { db } from "@/lib/db"
import { CURRENT } from "@/lib/blueprint/current"
import { markStale } from "./staleness"
export { STALE_DEPS, markStale, planAutopilotRun } from "./staleness"

export type GenerationStage =
  | "idea"
  | "research"
  | "analysis"
  | "product_definition"
  | "architecture"
  | "features"
  | "tech_design"
  | "phases"
  | "event_flows"
  | "decisions"
  | "initiatives"
  | "release_planning"
  | "frontend_blueprint"
  | "prompts"
  | "documentation"
  | "bcs"

/** Static dependency rules — first-version SaaS plan. */
export const STAGE_DEPS: Record<GenerationStage, GenerationStage[]> = {
  idea:               [],
  research:           ["idea"],
  analysis:           ["research"],
  product_definition: ["idea", "research"],
  // Architecture auto-synthesizes product_definition inline if missing (lines 152-170 of architecture/route.ts),
  // so its true gate is `idea`. Requiring product_definition caused an inescapable loop because product_definition
  // has no standalone UI page.
  architecture:       ["idea"],
  features:           ["architecture"],
  tech_design:        ["features", "architecture"],
  phases:             ["features"],
  event_flows:        ["features", "architecture"],
  decisions:          ["architecture", "tech_design"],
  initiatives:        ["features", "phases"],
  release_planning:   ["phases", "features"],
  frontend_blueprint: ["tech_design", "features"],
  prompts:            ["architecture", "features", "tech_design", "phases"],
  documentation:      ["architecture", "features", "tech_design", "phases"],
  bcs:                [], // recompute-only; no hard gate
}

/** Approximate credit cost per stage (mirrors `src/lib/credits/plans.ts`). */
export const STAGE_COST_CREDITS: Record<GenerationStage, number> = {
  idea:               0,
  // 2026-04-25 premium upgrade — recursive expansion + scoring tripled
  // the work, so research now costs 60 credits (was 50 in this map, 25
  // in plans.ts). Both files now agree at 60.
  research:           60,
  analysis:           30,
  product_definition: 12,
  architecture:       25,
  features:           30,
  tech_design:        25,
  phases:             20,
  event_flows:        15,
  decisions:          15,
  initiatives:        15,
  release_planning:   20,
  frontend_blueprint: 30,
  prompts:            30,
  documentation:      40,
  bcs:                0,
}

export interface StageStatus {
  stage:          GenerationStage
  /** True if the project has any version / row for this stage. */
  exists:         boolean
  /** True if there's an "active"/"complete" version (not just a draft). */
  isComplete:     boolean
  /** Most recent version's createdAt, if any. */
  lastUpdatedAt?: Date
  /** True when something this stage reads (STALE_DEPS) is newer than it. */
  stale?:         boolean
  /** The upstream stages that are newer. */
  staleBecause?:  GenerationStage[]
}

export interface DependencyCheckResult {
  ok:        boolean
  /** Stages this stage requires that are NOT yet complete. */
  missing:   GenerationStage[]
  /** Human-friendly message for the API error / UI tooltip. */
  message?:  string
}

/**
 * Snapshot every stage's existence + completion state for a project.
 * Single batched query — cheap to call from preflight or the UI.
 */
export async function snapshotProjectStages(projectId: string): Promise<StageStatus[]> {
  const [
    project, research, analysis, productDef, arch, features, td, phases,
    flows, decisions, initiatives, releasePlans, frontend, prompts, docs,
  ] = await Promise.all([
    db.project.findUnique({ where: { id: projectId }, select: { id: true, idea: { select: { id: true, updatedAt: true } } } }),
    db.researchRun.findFirst({ where: { projectId, status: { in: ["complete", "completed"] } }, orderBy: { createdAt: "desc" } }),
    db.analysisRun.findFirst({ where: { projectId, status: "complete" }, orderBy: { createdAt: "desc" } }),
    db.productDefinition.findUnique({ where: { projectId } }),
    // The same "current version" rule every reader uses (lib/blueprint/current.ts),
    // so "complete" here and "what the next stage reads" are the same version.
    db.architectureVersion.findFirst({ where: { projectId, ...CURRENT.architecture.where }, orderBy: CURRENT.architecture.orderBy }),
    db.featureSpecVersion.findFirst({ where: { projectId, ...CURRENT.features.where }, orderBy: CURRENT.features.orderBy }),
    db.technicalDesignVersion.findFirst({ where: { projectId, ...CURRENT.techDesign.where }, orderBy: CURRENT.techDesign.orderBy }),
    db.phasePlanVersion.findFirst({ where: { projectId, ...CURRENT.phases.where }, orderBy: CURRENT.phases.orderBy }),
    db.eventFlowDefinition.findFirst({ where: { projectId }, orderBy: { createdAt: "desc" } }),
    db.architectureDecision.findFirst({ where: { projectId }, orderBy: { createdAt: "desc" } }),
    db.initiative.findFirst({ where: { projectId }, orderBy: { createdAt: "desc" } }),
    db.releasePlan.findFirst({ where: { projectId, status: "complete" }, orderBy: { createdAt: "desc" } }),
    db.frontendBlueprintVersion.findFirst({ where: { projectId, ...CURRENT.frontend.where }, orderBy: CURRENT.frontend.orderBy }),
    db.promptPack.findFirst({ where: { projectId, status: { in: ["active", "complete", "draft"] }, items: { some: {} } }, orderBy: { createdAt: "desc" } }),
    db.document.findFirst({ where: { projectId, status: "complete", sections: { some: {} } }, orderBy: { createdAt: "desc" } }),
  ])

  return markStale([
    // The idea's last real edit — the idea route skips no-op saves, so this
    // moves only when the founder changed something the plan reads.
    { stage: "idea",               exists: !!project?.idea,  isComplete: !!project?.idea,  lastUpdatedAt: project?.idea?.updatedAt },
    { stage: "research",           exists: !!research,       isComplete: !!research,       lastUpdatedAt: research?.createdAt },
    { stage: "analysis",           exists: !!analysis,       isComplete: !!analysis,       lastUpdatedAt: analysis?.createdAt },
    { stage: "product_definition", exists: !!productDef,     isComplete: !!productDef,     lastUpdatedAt: productDef?.updatedAt },
    { stage: "architecture",       exists: !!arch,           isComplete: !!arch,           lastUpdatedAt: arch?.createdAt },
    { stage: "features",           exists: !!features,       isComplete: !!features,       lastUpdatedAt: features?.createdAt },
    { stage: "tech_design",        exists: !!td,             isComplete: !!td,             lastUpdatedAt: td?.createdAt },
    { stage: "phases",             exists: !!phases,         isComplete: !!phases,         lastUpdatedAt: phases?.createdAt },
    { stage: "event_flows",        exists: !!flows,          isComplete: !!flows,          lastUpdatedAt: flows?.createdAt },
    { stage: "decisions",          exists: !!decisions,      isComplete: !!decisions,      lastUpdatedAt: decisions?.createdAt },
    { stage: "initiatives",        exists: !!initiatives,    isComplete: !!initiatives,    lastUpdatedAt: initiatives?.createdAt },
    { stage: "release_planning",   exists: !!releasePlans,   isComplete: !!releasePlans,   lastUpdatedAt: releasePlans?.createdAt },
    { stage: "frontend_blueprint", exists: !!frontend,       isComplete: !!frontend,       lastUpdatedAt: frontend?.createdAt },
    { stage: "prompts",            exists: !!prompts,        isComplete: !!prompts,        lastUpdatedAt: prompts?.createdAt },
    { stage: "documentation",      exists: !!docs,           isComplete: !!docs,           lastUpdatedAt: docs?.createdAt },
    { stage: "bcs",                exists: false,            isComplete: false,            lastUpdatedAt: undefined },
  ])
}

/**
 * Verify a stage's upstream deps are all complete. Returns ok:false +
 * the list of missing prerequisites the user must run first.
 */
export async function checkStageDependencies(
  projectId: string,
  stage:     GenerationStage,
): Promise<DependencyCheckResult> {
  const required = STAGE_DEPS[stage] ?? []
  if (required.length === 0) return { ok: true, missing: [] }

  const snapshot = await snapshotProjectStages(projectId)
  const byStage  = new Map(snapshot.map(s => [s.stage, s]))
  const missing  = required.filter(r => !byStage.get(r)?.isComplete)

  if (missing.length === 0) return { ok: true, missing: [] }
  const labels = missing.map(prettyLabel).join(", ")
  return {
    ok:      false,
    missing,
    message: `Generate ${labels} first — ${stage.replace(/_/g, " ")} needs ${missing.length === 1 ? "it" : "them"} as upstream context.`,
  }
}

// ─── Autopilot order — every stage, dependency-respecting ─────────────

/**
 * Topologically-sorted list of stages Autopilot should run for a full
 * first-version SaaS plan. Each stage's upstream deps appear earlier
 * in the array. Skip-if-exists logic lives in the orchestrator, not
 * here — this is just the ORDER.
 */
export const AUTOPILOT_FULL_ORDER: GenerationStage[] = [
  "research",            // 1. market intel — feeds everything
  "analysis",            // 2. PMF scoring on top of research
  "product_definition",  // 3. vision + modules
  "architecture",        // 4. system design
  "features",            // 5. dev-ready specs
  "tech_design",         // 6. data models + APIs
  "phases",              // 7. roadmap
  "event_flows",         // 8. workflow maps
  "decisions",           // 9. ADRs
  "initiatives",         // 10. agile groupings
  "release_planning",    // 11. release schedule
  "frontend_blueprint",  // 12. UI plan — needs tech design
  "prompts",             // 13. coding prompts — needs everything
  "documentation",       // 14. PRD — needs everything
]

// ─── Helpers ──────────────────────────────────────────────────────────

export function prettyLabel(stage: GenerationStage): string {
  const map: Record<GenerationStage, string> = {
    idea:               "Idea",
    research:           "Research",
    analysis:           "Analysis",
    product_definition: "Product Definition",
    architecture:       "Architecture",
    features:           "Feature Specs",
    tech_design:        "Technical Design",
    phases:             "Phase Plan",
    event_flows:        "Event Flows",
    decisions:          "Decisions",
    initiatives:        "Initiatives",
    release_planning:   "Release Planning",
    frontend_blueprint: "Frontend Blueprint",
    prompts:            "Prompts",
    documentation:      "Documentation",
    bcs:                "BCS",
  }
  return map[stage] ?? stage
}

/**
 * Sum credit cost across a list of stages — used by the preflight to
 * estimate "this re-run will cost ~N credits."
 */
export function estimateCost(stages: GenerationStage[]): number {
  return stages.reduce((sum, s) => sum + (STAGE_COST_CREDITS[s] ?? 0), 0)
}
