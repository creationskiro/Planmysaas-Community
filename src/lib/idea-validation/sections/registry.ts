/**
 * Section registry — single source of truth for which sections exist
 * ───────────────────────────────────────────────────────────────────────────
 * Add a new section → import it here → register in ALL_SECTIONS → it's
 * automatically picked up by the orchestrator + UI + admin dashboard.
 *
 * Sprint 2 ships only the 5 Quick Check sections. Sprint 3+ adds the
 * remaining 17 (full Phase 1-5 + roast + exec summary).
 */

import type { ReportTier } from "../types"
import {
  buildExecutionGroups,
  sectionsForTier,
  type SectionDef,
} from "./types"

import { problemValidationDef } from "./problem-validation"
import { tamSamSomDef } from "./tam-sam-som"
import { competitiveLandscapeDef } from "./competitive-landscape"
import { legalRegulatoryDef } from "./legal-regulatory"
import { quickVerdictDef } from "./quick-verdict"
import { roastDef } from "./roast"
import { executiveSummaryDef } from "./executive-summary"
// Sprint 3 — Phase 1+2 full sections (Full tier only):
import { customerPersonasDef } from "./customer-personas"
import { jtbdAnalysisDef } from "./jtbd-analysis"
import { founderMarketFitDef } from "./founder-market-fit"
import { customerInterviewPlanDef } from "./customer-interview-plan"
import { whyNowDef } from "./why-now"
import { demandSignalsDef } from "./demand-signals"
import { analogiesPostmortemsDef } from "./analogies-postmortems"
// Sprint 4 — Phase 3+4 full sections (Full tier only):
import { switchingCostsDef } from "./switching-costs"
import { brandNamingCheckDef } from "./brand-naming-check"
import { willingnessToPayDef } from "./willingness-to-pay"
import { unitEconomicsDef } from "./unit-economics"
import { distributionChannelsDef } from "./distribution-channels"
import { contentSeoLandscapeDef } from "./content-seo-landscape"
// Sprint 5 — Phase 5 full sections (Full tier only):
import { founderSideLegalDef } from "./founder-side-legal"
import { techStackLockinDef } from "./tech-stack-lockin"
import { talentHiringDef } from "./talent-hiring"
import { riskRegisterDef } from "./risk-register"
import { validationExperimentsDef } from "./validation-experiments"
// Stage G.5 — Upgrade tier U.1–U.5 (kind="upgrade", tier="upgrade-quick"):
import { upgradeSnapshotDef }    from "./upgrade-snapshot"
import { upgradePositioningDef } from "./upgrade-positioning"
import { upgradeTechDebtDef }    from "./upgrade-tech-debt"
import { upgradeOpportunityDef } from "./upgrade-opportunity"
import { upgradeVerdictDef }     from "./upgrade-verdict"
// Phase H — Professional-grade synthesis sections (Full tier, 2026-05-18):
import { swotDef }                 from "./swot"
import { portersFiveForcesDef }    from "./porters-five-forces"
import { businessModelCanvasDef }  from "./business-model-canvas"
import { pmfScoreDef }             from "./pmf-score"
import { researchSynthesisDef }    from "./research-synthesis"

/**
 * Every section the system knows about. Keep this list in dependency-free
 * order for readability; the orchestrator handles dependency resolution.
 *
 * Tier filtering happens at run time:
 *   - Quick tier (5 sections):         the 4 phase-1-2 + quick-verdict
 *   - Full tier (22 sections):         all of Quick + Sprint 3-5 + roast + exec summary
 *   - Upgrade-quick tier (5 sections): U.1 snapshot, U.2 positioning, U.3 tech-debt,
 *                                       U.4 opportunity, U.5 upgrade-verdict
 *
 * Adding a new section: import the def + push to ALL_SECTIONS — the
 * orchestrator picks it up automatically based on its `tiers` field.
 */
export const ALL_SECTIONS: SectionDef[] = [
  problemValidationDef,
  tamSamSomDef,
  competitiveLandscapeDef,
  legalRegulatoryDef,
  quickVerdictDef,
  // Sprint 6 (Full-tier only — depend on the 5 quick sections + verdict):
  roastDef,             // 6.2 — brutal-but-kind honest assessment
  executiveSummaryDef,  // 6.3 — investor-friendly 4-paragraph narrative
  // Sprint 3 (Full-tier only — Phase 1 + Phase 2 depth):
  customerPersonasDef,         // 1.2
  jtbdAnalysisDef,             // 1.3
  founderMarketFitDef,         // 1.4
  customerInterviewPlanDef,    // 1.5
  whyNowDef,                   // 2.2
  demandSignalsDef,            // 2.3
  analogiesPostmortemsDef,     // 2.4
  // Sprint 4 (Full-tier only — Phase 3 + Phase 4 depth):
  switchingCostsDef,           // 3.2
  brandNamingCheckDef,         // 3.3
  willingnessToPayDef,         // 4.1
  unitEconomicsDef,            // 4.2
  distributionChannelsDef,     // 4.3
  contentSeoLandscapeDef,      // 4.4
  // Sprint 5 (Full-tier only — Phase 5 depth: legal/risk/action/people):
  founderSideLegalDef,         // 5.2
  techStackLockinDef,          // 5.3
  talentHiringDef,             // 5.4
  riskRegisterDef,             // 5.5
  validationExperimentsDef,    // 5.6
  // Stage G.5 (upgrade-quick tier only — kind="upgrade" pipeline):
  upgradeSnapshotDef,          // U.1
  upgradePositioningDef,       // U.2
  upgradeTechDebtDef,          // U.3
  upgradeOpportunityDef,       // U.4
  upgradeVerdictDef,           // U.5 — depends on U.1-U.4
  // Phase H (Full-tier only — strategic synthesis layer):
  swotDef,                     // H.1 — SWOT matrix
  portersFiveForcesDef,        // H.2 — Porter's 5 Forces
  businessModelCanvasDef,      // H.3 — BMC
  pmfScoreDef,                 // H.4 — PMF score
  researchSynthesisDef,        // H.5 — Research narrative digest
]

/**
 * Returns the ordered execution plan for a given tier. Each inner array can
 * run concurrently; outer arrays must run sequentially (later groups depend
 * on earlier).
 *
 * Quick tier example:
 *   Group 0: [problem-validation, tam-sam-som, competitive-landscape, legal-regulatory]
 *   Group 1: [quick-verdict]                    (depends on all 4 above)
 */
export function getExecutionPlan(tier: ReportTier): SectionDef[][] {
  const sections = sectionsForTier(ALL_SECTIONS, tier)
  return buildExecutionGroups(sections)
}

/**
 * Get a section by key. Throws if not found — fail loud so a typo in an API
 * route doesn't silently ship a broken pipeline.
 */
export function getSection(key: string): SectionDef {
  const def = ALL_SECTIONS.find((d) => d.key === key)
  if (!def) {
    throw new Error(`Unknown section key: "${key}". Add it to registry.ts.`)
  }
  return def
}

/**
 * Map a tier's section keys (used by API + orchestrator). Stable order so
 * UI can pre-render skeletons in the right order before any data arrives.
 */
export function getTierSectionKeys(tier: ReportTier): string[] {
  return sectionsForTier(ALL_SECTIONS, tier).map((d) => d.key)
}
