/**
 * Static legal-rules catalog
 * ───────────────────────────────────────────────────────────────────────────
 * Scaffolding for the spec's "12 industries × 5 jurisdictions" rule table
 * (docs/idea-validation/02-SECTION-CATALOG.md §5.1). Each cell lists the
 * regulations / permissions / costs / timelines that apply to an idea in
 * that industry × jurisdiction.
 *
 * Why a STATIC catalog and not "ask Claude every time":
 *   · Deterministic — same idea returns same rules across re-runs.
 *   · Auditable — admin can review + correct entries; Claude can't.
 *   · Cheap — no extra Anthropic call per legal section.
 *   · Citable — every entry has a sourceUrl that the report can link to.
 *
 * How the legal-regulatory section uses it:
 *   1. Industry detector picks 1-3 industry tags (existing flow)
 *   2. Geography from intake picks 1-3 jurisdictions
 *   3. We fetch the matching cells via `lookupLegalRules({industries, jurisdictions})`
 *   4. Section prompt prepends the structured rules so Claude grounds its
 *      output in our catalog instead of inventing
 *
 * Coverage status (be honest — this is partial v1):
 *   · Fully populated: fintech×US, fintech×India, health×US (HIPAA), AI×EU,
 *                      data-privacy ROW (GDPR/CCPA/DPDP)
 *   · Skeleton w/ source pointers: marketplace, edu, kids, crypto, defense,
 *                                  consumer-app, hardware-saas, devtools
 *   · `[needs population]` markers in cells the founder/admin can grow over
 *     time. The legal section degrades gracefully — when no rules match,
 *     it falls back to the existing dynamic Claude prompt.
 *
 * IMPORTANT: this catalog is DIRECTIONAL guidance, not legal advice. The
 * legal-regulatory section ALWAYS appends the standard "consult an attorney"
 * disclaimer. Don't rip that out.
 */

export type Industry =
  | "fintech"
  | "health"
  | "edu"
  | "kids"
  | "ai"
  | "crypto"
  | "defense"
  | "marketplace"
  | "consumer-app"
  | "hardware-saas"
  | "devtools"
  | "data-privacy" // cross-cutting; always relevant

export type Jurisdiction = "US" | "EU" | "UK" | "India" | "Singapore"

export interface LegalRuleEntry {
  /** Regulation / permission / framework name. */
  name:        string
  /** What it requires in 1-2 sentences. */
  requirement: string
  /** Issuing body (regulator, agency, court). */
  issuer?:     string
  /** Cost range to comply (setup + annual, in USD). */
  costRange?:  string
  /** Timeline to obtain / become compliant. */
  timeline?:   string
  /** Authoritative source URL. Founder can verify in 30s. */
  sourceUrl:   string
  /** Severity if you ignore it. */
  severity:    "critical" | "high" | "medium" | "low"
}

// Top-level shape: industry → jurisdiction → entries.
type Catalog = Partial<Record<Industry, Partial<Record<Jurisdiction, LegalRuleEntry[]>>>>

/**
 * Static catalog. Add entries directly to this object — every export +
 * helper below picks them up automatically.
 *
 * Convention for [needs population] cells:
 *   `entries: []` — explicitly empty. Lookup returns "no entries known"
 *   instead of falsely claiming none exist.
 */
const CATALOG: Catalog = {
  // ───────────────────────────────────────────────────────────────
  // FINTECH
  // ───────────────────────────────────────────────────────────────
  fintech: {
    US: [
      {
        name:        "MSB registration (FinCEN)",
        requirement: "Money Services Businesses must register with FinCEN within 180 days of starting activity. Includes money transmission, currency exchange, prepaid access.",
        issuer:      "FinCEN (US Treasury)",
        costRange:   "$0 federal; $1k–$30k per state surety bond + license",
        timeline:    "180 days federal; 6-18 months for full state-by-state coverage",
        sourceUrl:   "https://www.fincen.gov/money-services-business-msb-registration",
        severity:    "critical",
      },
      {
        name:        "State money transmitter licenses",
        requirement: "Each state where you operate may require a Money Transmitter License (MTL). 49 states + DC have varying thresholds. NMLS portal for applications.",
        issuer:      "State financial regulators (NMLS)",
        costRange:   "$50k–$500k bond per state; $5k–$25k application fees",
        timeline:    "6-24 months per state; many founders use sponsor banks (BaaS) to defer",
        sourceUrl:   "https://nationwidelicensingsystem.org/",
        severity:    "critical",
      },
      {
        name:        "BSA / AML program",
        requirement: "Bank Secrecy Act compliance program required for any MSB: KYC/CIP, transaction monitoring, SAR filings, designated AML officer.",
        issuer:      "FinCEN",
        costRange:   "$30k–$200k/yr depending on volume",
        timeline:    "Operational from day 1 of customer onboarding",
        sourceUrl:   "https://www.fincen.gov/resources/statutes-and-regulations/bank-secrecy-act",
        severity:    "critical",
      },
    ],
    EU: [
      {
        name:        "PSD2 / Payment Institution authorisation",
        requirement: "Operating payment services in the EU requires authorisation from a national competent authority under PSD2 (Directive 2015/2366). Strong Customer Authentication (SCA) for online payments mandatory.",
        issuer:      "National regulators (e.g. BaFin DE, ACPR FR, Bank of Lithuania)",
        costRange:   "€20k–€125k initial capital depending on PI category",
        timeline:    "6-12 months to full authorisation; passport across EU once granted",
        sourceUrl:   "https://www.eba.europa.eu/regulation-and-policy/payment-services-and-electronic-money",
        severity:    "critical",
      },
      {
        name:        "MiCA (crypto-asset providers)",
        requirement: "Markets in Crypto-Assets Regulation — phased application 2024-2025 — requires CASP authorisation for exchanges, custody, advisory, brokerage.",
        issuer:      "ESMA + national regulators",
        costRange:   "€50k–€350k initial capital + governance costs",
        timeline:    "Transitional period through 2025; full enforcement 2026+",
        sourceUrl:   "https://www.esma.europa.eu/esmas-activities/digital-finance-and-innovation/markets-crypto-assets-regulation-mica",
        severity:    "critical",
      },
    ],
    India: [
      {
        name:        "RBI Payment Aggregator licence",
        requirement: "Any entity onboarding merchants and processing payments must hold an RBI PA licence (as per RBI's March 2020 guidelines, updated 2022). Net worth ≥ ₹15 Cr at application; ₹25 Cr by year 3.",
        issuer:      "Reserve Bank of India",
        costRange:   "₹15-25 Cr net-worth requirement; ₹25k application fee",
        timeline:    "9-18 months",
        sourceUrl:   "https://www.rbi.org.in/Scripts/NotificationUser.aspx?Id=11822",
        severity:    "critical",
      },
      {
        name:        "DPDP Act (Digital Personal Data Protection)",
        requirement: "India's DPDP Act 2023 — consent-based data collection, breach notification, DPO for significant fiduciaries, data localisation for sensitive personal data.",
        issuer:      "Data Protection Board of India",
        costRange:   "₹2-15 lakh setup; ongoing compliance officer cost",
        timeline:    "Rules being phased in 2024-2026",
        sourceUrl:   "https://www.meity.gov.in/data-protection-framework",
        severity:    "high",
      },
      {
        name:        "RBI Account Aggregator framework",
        requirement: "If you facilitate consent-based data sharing between FIPs (banks, NBFCs) and FIUs (lenders, advisors), you need NBFC-AA licence or work via a licensed AA.",
        issuer:      "Reserve Bank of India",
        costRange:   "₹2 Cr minimum net worth",
        timeline:    "12-18 months",
        sourceUrl:   "https://www.rbi.org.in/Scripts/BS_PressReleaseDisplay.aspx?prid=37944",
        severity:    "high",
      },
    ],
    UK:        [],
    Singapore: [],
  },

  // ───────────────────────────────────────────────────────────────
  // HEALTH
  // ───────────────────────────────────────────────────────────────
  health: {
    US: [
      {
        name:        "HIPAA Privacy + Security Rules",
        requirement: "Covered entities + business associates handling PHI must implement administrative, physical, technical safeguards. Signed BAAs with every vendor that touches PHI.",
        issuer:      "HHS Office for Civil Rights",
        costRange:   "$10k–$100k initial security audit + ongoing compliance officer",
        timeline:    "Operational before processing any PHI",
        sourceUrl:   "https://www.hhs.gov/hipaa/for-professionals/index.html",
        severity:    "critical",
      },
      {
        name:        "FDA SaMD (Software as a Medical Device)",
        requirement: "If your software diagnoses, treats, mitigates, or prevents disease, it likely qualifies as a medical device. 510(k) clearance, De Novo, or PMA depending on risk class.",
        issuer:      "FDA",
        costRange:   "$25k–$500k+ regulatory consulting; $20k FDA user fee for 510(k)",
        timeline:    "9-24 months",
        sourceUrl:   "https://www.fda.gov/medical-devices/digital-health-center-excellence/software-medical-device-samd",
        severity:    "critical",
      },
      {
        name:        "State telehealth regulations",
        requirement: "Cross-state practice requires provider licensure in patient's state OR participation in IMLC compact. Eligibility, e-prescribing, controlled substances all state-specific.",
        issuer:      "State medical boards",
        costRange:   "Varies — provider-side cost",
        timeline:    "30-180 days per state for licensing",
        sourceUrl:   "https://www.imlcc.org/",
        severity:    "high",
      },
    ],
    EU:    [],
    India: [],
    UK:    [],
    Singapore: [],
  },

  // ───────────────────────────────────────────────────────────────
  // AI (cross-cutting model + product regulation)
  // ───────────────────────────────────────────────────────────────
  ai: {
    EU: [
      {
        name:        "EU AI Act",
        requirement: "Risk-tiered framework. Prohibited (social scoring, biometric ID), high-risk (HR, credit, education, law enforcement → conformity assessment + CE mark), limited-risk (chatbot disclosure), minimal-risk. GPAI providers face transparency obligations.",
        issuer:      "European Commission + national supervisory authorities",
        costRange:   "€50k–€500k for high-risk conformity assessment",
        timeline:    "Phased Aug 2024 → Aug 2026 → Aug 2027",
        sourceUrl:   "https://artificialintelligenceact.eu/",
        severity:    "critical",
      },
      {
        name:        "GDPR Article 22 (automated decisions)",
        requirement: "Any solely-automated decision producing legal or similarly significant effects requires explicit consent, contract necessity, or law authorization. Right to human review.",
        issuer:      "National DPAs (e.g. CNIL, ICO equivalent for non-EU UK)",
        costRange:   "Operational integration cost",
        timeline:    "Required from product launch",
        sourceUrl:   "https://gdpr-info.eu/art-22-gdpr/",
        severity:    "high",
      },
    ],
    US: [
      {
        name:        "FTC AI guidance + Section 5",
        requirement: "FTC has signalled AI claims are subject to Section 5 (deceptive/unfair practices). 'Operation AI Comply' targets misleading AI marketing. Specific state laws (CO, NY, CA) on automated employment decisions + algorithmic discrimination.",
        issuer:      "FTC + state AGs",
        costRange:   "Marketing review cost",
        timeline:    "Ongoing — already in force",
        sourceUrl:   "https://www.ftc.gov/business-guidance/blog/2023/02/keep-your-ai-claims-check",
        severity:    "high",
      },
    ],
    India:     [],
    UK:        [],
    Singapore: [],
  },

  // ───────────────────────────────────────────────────────────────
  // DATA PRIVACY (cross-cutting — always relevant)
  // ───────────────────────────────────────────────────────────────
  "data-privacy": {
    EU: [
      {
        name:        "GDPR",
        requirement: "Lawful basis for every processing operation, data subject rights, 72-hour breach notification, DPO if core activities involve large-scale monitoring or sensitive data, DPIA for high-risk processing.",
        issuer:      "National DPAs",
        costRange:   "$10k-$50k DPA + ongoing DPO if applicable",
        timeline:    "Operational from launch",
        sourceUrl:   "https://gdpr-info.eu/",
        severity:    "critical",
      },
      {
        name:        "ePrivacy + cookie consent",
        requirement: "Prior consent for non-essential cookies + similar tracking technologies. Granular consent UI, easy withdrawal, no dark patterns.",
        issuer:      "National DPAs",
        costRange:   "Cookie banner solution $0-$5k/yr",
        timeline:    "Day-one requirement",
        sourceUrl:   "https://edpb.europa.eu/our-work-tools/our-documents/guidelines/guidelines-052020-consent-under-regulation-2016679_en",
        severity:    "high",
      },
    ],
    US: [
      {
        name:        "CCPA / CPRA (California)",
        requirement: "Right to know, delete, correct, opt-out of sale/share. Annual privacy notice. Threshold-based: $25M revenue OR 100k consumers OR 50%+ revenue from selling personal info.",
        issuer:      "California Privacy Protection Agency",
        costRange:   "$5k-$30k initial; ongoing privacy officer",
        timeline:    "Required when threshold hit",
        sourceUrl:   "https://cppa.ca.gov/regulations/",
        severity:    "high",
      },
      {
        name:        "State omnibus privacy laws (10+ and growing)",
        requirement: "VA, CO, CT, UT, OR, TX, MT, IA, TN, IN — each with own thresholds + rights. Multistate compliance via single privacy program is the practical approach.",
        issuer:      "State AGs",
        costRange:   "Folded into CCPA program",
        timeline:    "Phased 2023-2026",
        sourceUrl:   "https://iapp.org/resources/article/us-state-privacy-legislation-tracker/",
        severity:    "high",
      },
    ],
    India: [
      {
        name:        "DPDP Act 2023",
        requirement: "Consent-based collection, notice, right to access/correct/erase, breach notification, DPO for significant fiduciaries (size or sensitivity threshold).",
        issuer:      "Data Protection Board of India",
        costRange:   "₹2-15 lakh setup",
        timeline:    "Rules phased in 2024-2026",
        sourceUrl:   "https://www.meity.gov.in/data-protection-framework",
        severity:    "high",
      },
    ],
    UK: [
      {
        name:        "UK GDPR + DPA 2018",
        requirement: "Mirror of EU GDPR with UK-specific tailoring (ICO as supervisory authority). Adequacy decision allows EU↔UK data flow.",
        issuer:      "Information Commissioner's Office (ICO)",
        costRange:   "£5k-£40k initial; ongoing DPO",
        timeline:    "Operational from launch",
        sourceUrl:   "https://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/",
        severity:    "critical",
      },
    ],
    Singapore: [
      {
        name:        "PDPA",
        requirement: "Consent + notification, purpose limitation, breach notification (within 72 hrs to PDPC + affected individuals if significant). DPO required.",
        issuer:      "Personal Data Protection Commission",
        costRange:   "S$5k-S$40k setup",
        timeline:    "Operational from launch",
        sourceUrl:   "https://www.pdpc.gov.sg/",
        severity:    "high",
      },
    ],
  },

  // ───────────────────────────────────────────────────────────────
  // KIDS — COPPA + EU UK age-appropriate design code
  // ───────────────────────────────────────────────────────────────
  kids: {
    US: [
      {
        name:        "COPPA",
        requirement: "Verifiable parental consent before collecting personal info from children under 13. Privacy policy explicitly addressed to parents. Limits on retention + sharing.",
        issuer:      "FTC",
        costRange:   "$5k-$50k privacy program; $51,744 per violation potential fine",
        timeline:    "Day-one requirement if user base includes <13",
        sourceUrl:   "https://www.ftc.gov/business-guidance/privacy-security/childrens-privacy",
        severity:    "critical",
      },
    ],
    UK: [
      {
        name:        "Age-Appropriate Design Code (Children's Code)",
        requirement: "15 standards covering UK services likely to be accessed by children. Default high-privacy settings, data minimisation, no nudge techniques, parental controls.",
        issuer:      "ICO",
        costRange:   "£10k-£50k for compliance refit",
        timeline:    "Already in force",
        sourceUrl:   "https://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/childrens-information/childrens-code-guidance-and-resources/",
        severity:    "high",
      },
    ],
    EU: [], India: [], Singapore: [],
  },

  // ───────────────────────────────────────────────────────────────
  // CRYPTO — wide-open, mostly source-pointers for now
  // ───────────────────────────────────────────────────────────────
  crypto: {
    US: [
      {
        name:        "FinCEN MSB (crypto)",
        requirement: "Crypto exchanges, custodians, and money transmitters must register as MSB. State MTL on top.",
        issuer:      "FinCEN",
        costRange:   "Per fintech.US.MSB",
        timeline:    "Per fintech.US.MSB",
        sourceUrl:   "https://www.fincen.gov/news/news-releases/fincens-mandate-virtual-currency",
        severity:    "critical",
      },
      {
        name:        "SEC framework for digital assets",
        requirement: "Token offerings analysed under Howey for securities registration. Active enforcement against unregistered offerings + exchanges.",
        issuer:      "SEC",
        costRange:   "$50k-$500k legal counsel",
        timeline:    "Pre-launch analysis required",
        sourceUrl:   "https://www.sec.gov/securities-topics/ICO",
        severity:    "critical",
      },
    ],
    EU: [
      {
        name:        "MiCA",
        requirement: "See ai.EU and fintech.EU. Comprehensive licensing for CASPs, stablecoin issuers, market abuse rules.",
        issuer:      "ESMA + national",
        costRange:   "Per fintech.EU.MiCA",
        timeline:    "Phased through 2026",
        sourceUrl:   "https://www.esma.europa.eu/esmas-activities/digital-finance-and-innovation/markets-crypto-assets-regulation-mica",
        severity:    "critical",
      },
    ],
    India: [], UK: [], Singapore: [],
  },

  // ───────────────────────────────────────────────────────────────
  // SCAFFOLDING — needs population. Empty arrays trigger Claude
  // dynamic fallback in the legal-regulatory section.
  // ───────────────────────────────────────────────────────────────
  edu:           { US: [], EU: [], India: [], UK: [], Singapore: [] },
  defense:       { US: [], EU: [], India: [], UK: [], Singapore: [] },
  marketplace:   { US: [], EU: [], India: [], UK: [], Singapore: [] },
  "consumer-app":{ US: [], EU: [], India: [], UK: [], Singapore: [] },
  "hardware-saas":{ US: [], EU: [], India: [], UK: [], Singapore: [] },
  devtools:      { US: [], EU: [], India: [], UK: [], Singapore: [] },
}

// ─── Lookup helpers ────────────────────────────────────────────────────────

/**
 * Fetch all entries that match the given industries × jurisdictions cross.
 * Empty array means "we have no entries for these cells" (the section
 * should fall back to the dynamic Claude prompt).
 */
export function lookupLegalRules(args: {
  industries:    Industry[]
  jurisdictions: Jurisdiction[]
}): LegalRuleEntry[] {
  const out: LegalRuleEntry[] = []
  // Always include data-privacy entries for every jurisdiction — these are
  // cross-cutting and should always appear when a jurisdiction is in scope.
  const industriesWithPrivacy = Array.from(new Set([...args.industries, "data-privacy" as Industry]))
  for (const ind of industriesWithPrivacy) {
    const byJur = CATALOG[ind]
    if (!byJur) continue
    for (const jur of args.jurisdictions) {
      const entries = byJur[jur]
      if (Array.isArray(entries) && entries.length > 0) {
        out.push(...entries)
      }
    }
  }
  // Stable order: critical → high → medium → low; secondary by name.
  const rank = { critical: 0, high: 1, medium: 2, low: 3 } as const
  out.sort((a, b) => rank[a.severity] - rank[b.severity] || a.name.localeCompare(b.name))
  return out
}

/**
 * Format the rules as a Markdown briefing the legal-regulatory section
 * prompt can prepend. Empty when no rules match → caller falls back to
 * dynamic Claude generation.
 */
export function formatLegalRulesForPrompt(rules: LegalRuleEntry[]): string {
  if (rules.length === 0) return ""
  const lines: string[] = []
  lines.push("─── STATIC LEGAL CATALOG (cite these directly when applicable) ───")
  for (const r of rules) {
    lines.push("")
    lines.push(`• ${r.name} [${r.severity.toUpperCase()}]`)
    lines.push(`    ${r.requirement}`)
    if (r.issuer)    lines.push(`    Issuer: ${r.issuer}`)
    if (r.costRange) lines.push(`    Cost: ${r.costRange}`)
    if (r.timeline)  lines.push(`    Timeline: ${r.timeline}`)
    lines.push(`    Source: ${r.sourceUrl}`)
  }
  lines.push("─── END STATIC LEGAL CATALOG ───")
  return lines.join("\n")
}

/** All industries the catalog knows about (for the industry detector to pick from). */
export const KNOWN_INDUSTRIES: Industry[] = Object.keys(CATALOG) as Industry[]

/** All jurisdictions the catalog knows about. */
export const KNOWN_JURISDICTIONS: Jurisdiction[] = ["US", "EU", "UK", "India", "Singapore"]
