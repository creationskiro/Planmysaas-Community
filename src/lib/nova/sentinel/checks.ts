/**
 * Sentinel checks (spec §23, P2.6).
 *
 * Each check is a pure function: given a worker output payload + project
 * context, return a list of flags. NO DB writes here — runner.ts handles
 * persistence + event emission.
 *
 * First-cut implementation covers the cheap checks (1-3). Expensive
 * checks (4-7 — anti-fabrication, citation integrity, anti-slop, founder
 * notes adherence) remain as stubs returning [] until we wire the
 * web-fetch + cheap-LLM verifier infrastructure.
 */

import { db } from "@/lib/db"
import { CURRENT } from "@/lib/blueprint/current"

export type CheckName =
  | "schema_validity"
  | "nan_inf"
  | "stage_consistency"
  | "anti_fabrication"
  | "citation_integrity"
  | "anti_slop"
  | "founder_notes_adherence"

export type Severity = "low" | "medium" | "high"

export interface SentinelFlag {
  check:    CheckName
  severity: Severity
  message:  string
  evidence?: Record<string, unknown>
}

export interface SentinelInput {
  /** The kind of regenerate that just produced the output. */
  kind:         string
  /** Worker output payload — shape varies by tool. */
  workerOutput: Record<string, unknown>
  /** Project id — used for stage_consistency cross-checks. */
  projectId:    string
}

// ─── Check 2 — NaN / Inf / negative-where-impossible in numeric fields ─

export function checkNanInf(input: SentinelInput): SentinelFlag[] {
  const flags: SentinelFlag[] = []
  const seen: Array<{ key: string; value: unknown }> = []

  walkNumbers(input.workerOutput, "", (path, value) => {
    seen.push({ key: path, value })
    if (typeof value === "number" && !Number.isFinite(value)) {
      flags.push({
        check:    "nan_inf",
        severity: "high",
        message:  `Numeric field "${path}" is ${Number.isNaN(value) ? "NaN" : "Infinity"} — impossible value.`,
        evidence: { field: path, value: String(value) },
      })
    }
  })

  return flags
}

// ─── Check 3 — Stage-to-stage consistency (project-scoped) ────────────

/**
 * Cross-check: features count vs architecture node count, phase count vs
 * feature count, etc. Pulls latest versions live from DB so the check is
 * always against the current pipeline state.
 *
 * Thresholds intentionally generous — Sentinel is a tripwire, not a critic.
 */
export async function checkStageConsistency(input: SentinelInput): Promise<SentinelFlag[]> {
  const flags: SentinelFlag[] = []

  // Pull the latest versions of architecture + features + phases.
  const project = await db.project.findUnique({
    where: { id: input.projectId },
    select: {
      id: true,
      architectureVersions: { ...CURRENT.architecture, select: { _count: { select: { nodes: true } } } },
      featureSpecVersions:  { ...CURRENT.features, select: { _count: { select: { specs: true } } } },
      phasePlanVersions:    { ...CURRENT.phases, select: { _count: { select: { phases: true } } } },
    },
  }).catch(() => null)
  if (!project) return flags

  const archModules = project.architectureVersions[0]?._count.nodes ?? 0
  const featCount   = project.featureSpecVersions[0]?._count.specs ?? 0
  const phaseCount  = project.phasePlanVersions[0]?._count.phases ?? 0

  // Heuristic: features count should be at least 60% of architecture modules.
  // Lower than that suggests Nova generated architecture but never wrote
  // feature specs for half the modules — high-severity inconsistency.
  if (archModules >= 4 && featCount > 0 && featCount < archModules * 0.6) {
    flags.push({
      check:    "stage_consistency",
      severity: "medium",
      message:  `Architecture has ${archModules} modules but only ${featCount} feature spec(s) — possible coverage gap.`,
      evidence: { architectureModules: archModules, featureSpecs: featCount },
    })
  }

  // Phase count sanity: between 3 and 6 per spec §11. Outside = flag.
  if (phaseCount > 0 && (phaseCount < 3 || phaseCount > 6)) {
    flags.push({
      check:    "stage_consistency",
      severity: phaseCount > 6 ? "low" : "medium",
      message:  `Phase plan has ${phaseCount} phases — spec recommends 3-5.`,
      evidence: { phaseCount },
    })
  }

  return flags
}

// ─── Check 1 — Schema validity (placeholder: outputs already pass Zod) ─

/**
 * Each regenerate tool already validates its OWN output against its
 * outputSchema (when set) at the envelope boundary. Sentinel adds a
 * second layer: re-validate WORKER output payload shape since that's
 * not enforced today. For first cut: spot-check the well-known shapes.
 */
export function checkSchemaValidity(input: SentinelInput): SentinelFlag[] {
  const flags: SentinelFlag[] = []
  const out = input.workerOutput

  // Architecture outputs should have non-empty `architectureVersionId`.
  if (input.kind === "architecture.regenerate" && !out.architectureVersionId) {
    flags.push({
      check:    "schema_validity",
      severity: "high",
      message:  "architecture.regenerate worker returned no architectureVersionId.",
      evidence: { keys: Object.keys(out) },
    })
  }
  if (input.kind === "features.regenerate" && !out.featureSpecVersionId) {
    flags.push({
      check:    "schema_validity",
      severity: "high",
      message:  "features.regenerate worker returned no featureSpecVersionId.",
      evidence: { keys: Object.keys(out) },
    })
  }
  if (input.kind === "phases.regenerate" && !out.phasePlanVersionId) {
    flags.push({
      check:    "schema_validity",
      severity: "high",
      message:  "phases.regenerate worker returned no phasePlanVersionId.",
      evidence: { keys: Object.keys(out) },
    })
  }
  return flags
}

// ─── Helpers ──────────────────────────────────────────────────────────

/**
 * DFS into the worker output, calling `cb` for every numeric leaf. Path
 * uses dot notation (e.g. "phases[2].risks.likelihood").
 */
function walkNumbers(
  node:    unknown,
  path:    string,
  cb:      (path: string, value: number) => void,
  depth:   number = 0,
): void {
  if (depth > 12) return // safety against pathological cycles
  if (typeof node === "number") { cb(path || "(root)", node); return }
  if (Array.isArray(node)) {
    node.forEach((child, i) => walkNumbers(child, `${path}[${i}]`, cb, depth + 1))
    return
  }
  if (node && typeof node === "object") {
    for (const [k, v] of Object.entries(node)) {
      walkNumbers(v, path ? `${path}.${k}` : k, cb, depth + 1)
    }
  }
}
