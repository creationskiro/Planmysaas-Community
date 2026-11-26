"use client"

/**
 * Section view registry — maps `sectionKey → React component`.
 * ───────────────────────────────────────────────────────────────────────────
 * Each renderer receives the parsed `content` JSON for its section and
 * displays it richly. Falls back to a generic JSON dump if no specific
 * renderer is registered (useful for sections we haven't built yet).
 *
 * Adding a new renderer:
 *   1. Build the component (typed against the section's schema)
 *   2. Register it here
 *   3. The report client picks it up automatically
 */

import { ProblemValidationView } from "./problem-validation-view"
import { TamSamSomView } from "./tam-sam-som-view"
import { CompetitiveLandscapeView } from "./competitive-landscape-view"
import { LegalRegulatoryView } from "./legal-regulatory-view"
import { BrandNamingCheckView } from "./brand-naming-check-view"
import { DemandSignalsView } from "./demand-signals-view"
import { CustomerPersonasView } from "./customer-personas-view"
import { FounderMarketFitView } from "./founder-market-fit-view"
import { WhyNowView } from "./why-now-view"
import { SwotView } from "./swot-view"
import { BusinessModelCanvasView } from "./business-model-canvas-view"
import { PortersFiveForcesView } from "./porters-five-forces-view"
import { PmfScoreView } from "./pmf-score-view"
import { RoastView } from "./roast-view"
import { ExecutiveSummaryView } from "./executive-summary-view"
import { RiskRegisterView } from "./risk-register-view"
import { JtbdAnalysisView } from "./jtbd-analysis-view"
import { ValidationExperimentsView } from "./validation-experiments-view"
import { GenericJsonView } from "./generic-json-view"

/** Props every section view receives. */
export interface SectionViewProps {
  content: unknown
}

// Each view returns either a rendered tree or null if content is missing.
type SectionViewComponent = (props: SectionViewProps) => React.ReactElement | null

const SECTION_VIEWS: Record<string, SectionViewComponent> = {
  "problem-validation":     ProblemValidationView,
  "tam-sam-som":            TamSamSomView,
  "competitive-landscape":  CompetitiveLandscapeView,
  "legal-regulatory":       LegalRegulatoryView,
  // Phase X UI (2026-05-24): premium bespoke views for content-rich sections.
  // The remaining 20+ sections fall through to the GenericJsonView which now
  // renders a premium structured layout (no more raw JSON).
  "brand-naming-check":     BrandNamingCheckView,
  "demand-signals":         DemandSignalsView,
  "customer-personas":      CustomerPersonasView,
  "founder-market-fit":     FounderMarketFitView,
  "why-now":                WhyNowView,
  "swot":                   SwotView,
  "business-model-canvas":  BusinessModelCanvasView,
  "porters-five-forces":    PortersFiveForcesView,
  "pmf-score":              PmfScoreView,
  "roast":                  RoastView,
  "executive-summary":      ExecutiveSummaryView,
  "risk-register":          RiskRegisterView,
  "jtbd-analysis":          JtbdAnalysisView,
  "validation-experiments": ValidationExperimentsView,
  // quick-verdict is rendered by VerdictCard at the report top, not as
  // a section card. No renderer needed here.
}

/** Get the renderer for a section, or fall back to the generic JSON view. */
export function getSectionView(sectionKey: string): SectionViewComponent {
  return SECTION_VIEWS[sectionKey] ?? GenericJsonView
}
