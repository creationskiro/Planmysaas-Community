export interface IdeaCompetitor {
  name:        string
  description: string
  url?:        string
}

export interface ListItem {
  title:           string
  description:     string
  tags:            string[]
  /* ── rich detail fields (optional for backward compat) ── */
  slug?:           string
  mrrPotential?:   string          // e.g. "$10K–$50K"
  difficulty?:     "Easy" | "Medium" | "Hard"
  timeToMvp?:      string          // e.g. "6–8 weeks"
  targetAudience?: string
  problemStatement?: string
  solution?:       string
  keyFeatures?:    string[]
  revenueModel?:   string
  competitors?:    IdeaCompetitor[]
  marketSize?:     string          // only alongside a cited `proof` entry — never an unsourced estimate
  whyNow?:         string
  techStack?:      string[]
  seoKeywords?:    string[]         // auto-generated long-tail SEO keywords
  /* ── optional wizard-prefill enrichment (auto-derivable) ── */
  tagline?:        string          // 1-sentence hook
  businessModel?:  string          // "Subscription", "Freemium", "Usage-based", etc.
  targetPlatform?: string[]        // ["Web", "Mobile iOS", "Mobile Android", "API", "Desktop"]
  pricingDetails?: string          // clean pricing copy for the wizard
  /* ── platform-ecosystem fields (used by /ideas/million-dollar-saas-ideas) ──
   * These describe ideas that are built ON an existing platform (Shopify,
   * WordPress, Chrome, YouTube, WhatsApp, Amazon, Atlassian...). Every value
   * must be sourced — see `proof` below. Optional so the other 16 directories
   * are unaffected. */
  platform?:       string          // "Shopify", "WordPress", "Chrome", "WhatsApp"...
  platformReach?:  string          // verified size of the host platform's user base
  distribution?:   string          // how the first 100 customers actually arrive
  mrrMath?:        string          // customers x price = $1M MRR, spelled out
  platformRisk?:   string          // dependency risk + the hedge against it
  proof?:          IdeaProofPoint[] // comparable companies with real revenue + source
  /** Evidence that buyers want this — every entry opened and checked against its source.
   *  An idea is kept only with at least two entries, one of them "paying-market". */
  demand?:         DemandEvidence[]
  /** Date the demand evidence was last checked, YYYY-MM-DD */
  evidenceCheckedOn?: string
  /** What the evidence does not prove — the main risk a founder should weigh */
  demandCaveat?:   string
}

export type DemandEvidenceKind =
  | "paying-market"   // a company sells this job to these buyers, with published customers/revenue/funding
  | "buyer-growth"    // the buyer group itself is growing, per a published figure
  | "forcing-change"  // a law, deadline or platform rule makes buyers act
  | "consolidation"   // incumbents are being acquired — proof of value, and a sign of crowding

export interface DemandEvidence {
  kind: DemandEvidenceKind
  /** What the source shows, stated no stronger than the source states it */
  finding: string
  /** Publisher and title */
  source: string
  url: string
  /** Publication date of the source, YYYY-MM-DD */
  published: string
}

/** A comparable company that proves the revenue ceiling for an idea. */
export interface IdeaProofPoint {
  company: string
  /** e.g. "$70M ARR (2024), 15,000 merchants" — must be a published figure */
  metric:  string
  /** Where the figure came from, so a reader can check it */
  source:  string
  /** Absolute URL of the source */
  url?:    string
}

export interface ListPage {
  slug:         string
  title:        string
  description:  string
  category:     string
  icon:         string          // Lucide icon name (e.g. "Cpu", "Zap")
  items:        ListItem[]
}

export interface GuidePage {
  slug:        string
  title:       string
  description: string
  category:    string
  icon:        string           // Lucide icon name
  readTime:    string
  sections:    GuideSection[]
}

export interface GuideSection {
  heading: string
  content: string
  bullets?: string[]
}

/** Mega-menu category grouping for Ideas dropdown */
export interface IdeaCategory {
  label:    string
  items:    { title: string; slug: string; count: number }[]
}
