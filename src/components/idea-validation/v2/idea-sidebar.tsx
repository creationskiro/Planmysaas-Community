"use client"

import Link from "next/link"
import { useEffect } from "react"
import { useParams, usePathname } from "next/navigation"
import useSWR from "swr"
import { ChevronLeft, Lightbulb, BarChart3, Loader2 } from "lucide-react"
import { useIsMobile } from "@/lib/hooks/use-is-mobile"

const ACCENT = "#FF7A00"

type SectionStatus = "pending" | "generating" | "complete" | "failed" | "skipped"

const PHASE_LABEL: Record<number, string> = {
  1: "Problem & Customer",
  2: "Market",
  3: "Competition",
  4: "Economics",
  5: "Risk · Legal · Synthesis",
}

const UPGRADE_PHASE_LABEL: Record<number, string> = {
  1: "Current State",
  2: "Positioning",
  3: "Tech Debt",
  4: "Opportunity",
  5: "Verdict",
}

export const SECTION_TITLE: Record<string, string> = {
  "problem-validation":     "Problem Validation",
  "customer-personas":      "Customer Personas",
  "jtbd-analysis":          "Jobs To Be Done",
  "founder-market-fit":     "Founder–Market Fit",
  "customer-interview-plan":"Customer Interviews",
  "tam-sam-som":            "TAM / SAM / SOM",
  "why-now":                "Why Now",
  "demand-signals":         "Demand Signals",
  "analogies-postmortems":  "Analogies & Post-mortems",
  "competitive-landscape":  "Competitive Landscape",
  "brand-naming-check":     "Brand & Naming",
  "switching-costs":        "Switching Costs",
  "willingness-to-pay":     "Willingness to Pay",
  "unit-economics":         "Unit Economics",
  "distribution-channels":  "Distribution Channels",
  "content-seo-landscape":  "Content & SEO",
  "legal-regulatory":       "Legal & Regulatory",
  "founder-side-legal":     "Founder-Side Legal",
  "tech-stack-lockin":      "Tech-Stack Lock-in",
  "talent-hiring":          "Talent & Hiring",
  "risk-register":          "Risk Register",
  "validation-experiments": "Validation Experiments",
  "swot":                   "SWOT",
  "porters-five-forces":    "Porter's Five Forces",
  "business-model-canvas":  "Business Model Canvas",
  "pmf-score":              "PMF Score",
  "research-synthesis":     "Research Synthesis",
  "roast":                  "The Roast",
  "executive-summary":      "Executive Summary",
  "quick-verdict":          "Quick Verdict",
  // upgrade
  "upgrade-snapshot":       "Current State",
  "upgrade-positioning":    "Repositioning",
  "upgrade-tech-debt":      "Tech Debt",
  "upgrade-opportunity":    "Opportunity Map",
  "upgrade-verdict":        "Upgrade Verdict",
}

const SECTION_PHASE_MAP: Record<string, number> = {
  "problem-validation":      1,
  "customer-personas":       1,
  "jtbd-analysis":           1,
  "founder-market-fit":      1,
  "customer-interview-plan": 1,
  "tam-sam-som":             2,
  "why-now":                 2,
  "demand-signals":          2,
  "analogies-postmortems":   2,
  "competitive-landscape":   3,
  "brand-naming-check":      3,
  "switching-costs":         3,
  "willingness-to-pay":      4,
  "unit-economics":          4,
  "distribution-channels":   4,
  "content-seo-landscape":   4,
  "legal-regulatory":        5,
  "founder-side-legal":      5,
  "tech-stack-lockin":       5,
  "talent-hiring":           5,
  "risk-register":           5,
  "validation-experiments":  5,
  "swot":                    5,
  "porters-five-forces":     5,
  "business-model-canvas":   5,
  "pmf-score":               5,
  "research-synthesis":      5,
  "roast":                   5,
  "executive-summary":       5,
  "quick-verdict":           5,
  // upgrade
  "upgrade-snapshot":        1,
  "upgrade-positioning":     2,
  "upgrade-tech-debt":       3,
  "upgrade-opportunity":     4,
  "upgrade-verdict":         5,
}

function StatusDot({ status }: { status: SectionStatus }) {
  if (status === "generating") {
    return (
      <Loader2
        style={{ width: 9, height: 9, color: ACCENT, flexShrink: 0 }}
        className="animate-spin"
      />
    )
  }
  const color =
    status === "complete" ? "#22c55e" :
    status === "failed"   ? "#dc2626" :
    "var(--border)"
  return (
    <span
      style={{
        width: 7, height: 7, borderRadius: "50%",
        backgroundColor: color, flexShrink: 0, display: "inline-block",
      }}
    />
  )
}

const fetcher = (url: string) => fetch(url).then(r => r.ok ? r.json() : null)

export function IdeaSidebar({
  mobileOpen = false,
  onMobileClose,
}: {
  mobileOpen?: boolean
  onMobileClose?: () => void
} = {}) {
  const params  = useParams()
  const pathname = usePathname()
  const id = params?.id as string
  const isMobile = useIsMobile()
  // Only behave as a slide-in drawer when a controller (ContextualSidebar /
  // v3) drives us via onMobileClose. Rendered inline (v1 layout) with no
  // controller, we stay the static rail so mobile isn't left with a hidden
  // drawer + no way to open it.
  const asDrawer = isMobile && Boolean(onMobileClose)

  // Tapping a section navigates — close the mobile drawer so the content shows.
  useEffect(() => {
    if (mobileOpen && onMobileClose) onMobileClose()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname])

  const { data } = useSWR(
    id ? `/api/ideas/${id}?expand=sections` : null,
    fetcher,
    { refreshInterval: 8000, revalidateOnFocus: false, dedupingInterval: 5000 }
  )

  const ideaInput: string = data?.rawInput ?? ""
  const isUpgrade: boolean = data?.kind === "upgrade"

  const sectionStatuses: Record<string, SectionStatus> = {}
  const sectionKeys: string[] = []

  if (data?.sections?.length) {
    for (const s of data.sections as Array<{ sectionKey: string; status: string }>) {
      if (s.sectionKey === "quick-verdict") continue
      sectionStatuses[s.sectionKey] = s.status as SectionStatus
      sectionKeys.push(s.sectionKey)
    }
  }

  // Group by phase preserving order from API
  const phaseGroups = new Map<number, string[]>()
  for (const key of sectionKeys) {
    const phase = SECTION_PHASE_MAP[key] ?? 99
    if (!phaseGroups.has(phase)) phaseGroups.set(phase, [])
    phaseGroups.get(phase)!.push(key)
  }
  const sortedPhases = Array.from(phaseGroups.keys()).sort((a, b) => a - b)

  const phaseLabels = isUpgrade ? UPGRADE_PHASE_LABEL : PHASE_LABEL

  const overviewHref = `/app/ideas/${id}`
  const isOverview = pathname === overviewHref

  const labelStr = ideaInput.length > 42 ? ideaInput.slice(0, 42) + "…" : ideaInput

  return (
    <>
      {/* Mobile backdrop — tap to close the drawer */}
      {asDrawer && mobileOpen && (
        <div
          onClick={onMobileClose}
          aria-hidden
          style={{ position: "fixed", inset: 0, zIndex: 48, backgroundColor: "var(--backdrop)", backdropFilter: "blur(2px)" }}
        />
      )}
      <div
        style={{
          // Mobile: fixed slide-in drawer driven by the main ☰ (via
          // ContextualSidebar). Desktop: static 224px rail.
          ...(asDrawer
            ? {
                position: "fixed", top: 0, left: 0, zIndex: 49,
                width: 280, maxWidth: "85vw", height: "100vh",
                transform: mobileOpen ? "translateX(0)" : "translateX(-100%)",
                transition: "transform 0.25s ease",
                boxShadow: mobileOpen ? "4px 0 24px rgba(0,0,0,0.14)" : "none",
              }
            : { width: 224, flexShrink: 0 }),
          borderRight: "1px solid var(--border)",
          backgroundColor: "var(--card)",
          display: "flex",
          flexDirection: "column",
          overflow: "hidden",
          height: "100%",
        }}
      >
      {/* Mobile-only "← Back to App" — path out to the main app nav */}
      {asDrawer && (
        <div style={{
          display: "flex", alignItems: "center", justifyContent: "space-between",
          padding: "10px 14px", borderBottom: "1px solid var(--border)", flexShrink: 0, gap: 10,
        }}>
          <Link
            href="/app/dashboard"
            onClick={onMobileClose}
            style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 12, fontWeight: 500, color: "var(--muted-fg)", textDecoration: "none", padding: "4px 0" }}
          >
            <ChevronLeft style={{ width: 14, height: 14 }} />
            Back to App
          </Link>
          <span style={{ fontSize: 10, fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase", color: "var(--muted-fg)" }}>
            Idea
          </span>
        </div>
      )}
      {/* Back + New idea */}
      <div
        style={{
          height: 44,
          display: "flex", alignItems: "center", justifyContent: "space-between",
          gap: 8, padding: "0 12px 0 14px",
          borderBottom: "1px solid var(--border)", flexShrink: 0,
        }}
      >
        <Link
          href="/app/ideas"
          style={{
            display: "flex", alignItems: "center", gap: 4,
            color: "var(--muted-fg)", textDecoration: "none",
            fontSize: 12, fontWeight: 500,
          }}
        >
          <ChevronLeft style={{ width: 14, height: 14 }} />
          Ideas
        </Link>
        <Link
          href="/app/ideas/new"
          title="Validate a new idea"
          style={{
            display: "inline-flex", alignItems: "center", gap: 4,
            padding: "3px 9px", borderRadius: 99,
            border: `1px solid ${ACCENT}40`,
            background: `${ACCENT}10`,
            color: ACCENT, textDecoration: "none",
            fontSize: 10.5, fontWeight: 700,
            letterSpacing: "0.04em", textTransform: "uppercase",
          }}
        >
          <Lightbulb style={{ width: 11, height: 11 }} />
          New
        </Link>
      </div>

      {/* Idea label */}
      <div
        style={{
          padding: "10px 16px 9px",
          borderBottom: "1px solid var(--border)", flexShrink: 0,
        }}
      >
        <p
          style={{
            fontSize: 13, fontWeight: 700, color: "var(--fg)",
            overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
            lineHeight: 1.35,
          }}
        >
          {labelStr || "Validation Report"}
        </p>
        <p style={{ fontSize: 11, color: "var(--muted-fg)", marginTop: 2 }}>
          {isUpgrade ? "Upgrade Analysis" : "Validation Report"}
        </p>
      </div>

      {/* Scrollable nav */}
      <nav style={{ flex: 1, overflowY: "auto", padding: "6px 0 16px" }}>

        {/* Overview */}
        <div style={{ padding: "0 8px", marginBottom: 2 }}>
          <NavItem
            href={overviewHref}
            active={isOverview}
            icon={<BarChart3 style={{ width: 14, height: 14, flexShrink: 0 }} />}
            label="Overview"
          />
        </div>

        {/* Phase groups */}
        {sortedPhases.map((phase) => {
          const keys = phaseGroups.get(phase)!
          const label = phaseLabels[phase] ?? "Other"
          return (
            <div key={phase} style={{ marginTop: 10 }}>
              <div
                style={{
                  padding: "4px 18px 2px",
                  fontSize: 9.5, fontWeight: 800,
                  letterSpacing: "0.12em", textTransform: "uppercase",
                  color: "var(--muted-fg)",
                }}
              >
                {label}
              </div>
              {keys.map((key) => {
                const href = `/app/ideas/${id}/${key}`
                const active = pathname === href
                const status = sectionStatuses[key] ?? "pending"
                return (
                  <div key={key} style={{ padding: "0 8px" }}>
                    <Link
                      href={href}
                      style={{
                        display: "flex", alignItems: "center", gap: 8,
                        padding: "5px 10px", borderRadius: 8,
                        textDecoration: "none",
                        backgroundColor: active ? `${ACCENT}12` : "transparent",
                        color: active ? ACCENT : "var(--muted-fg)",
                        fontSize: 12.5,
                        fontWeight: active ? 600 : 400,
                        transition: "all 0.1s",
                      }}
                    >
                      <StatusDot status={status} />
                      <span
                        style={{
                          flex: 1,
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                          minWidth: 0,
                        }}
                      >
                        {SECTION_TITLE[key] ?? key}
                      </span>
                    </Link>
                  </div>
                )
              })}
            </div>
          )
        })}
      </nav>
      </div>
    </>
  )
}

function NavItem({
  href,
  active,
  icon,
  label,
}: {
  href: string
  active: boolean
  icon: React.ReactNode
  label: string
}) {
  return (
    <Link
      href={href}
      style={{
        display: "flex", alignItems: "center", gap: 8,
        padding: "6px 10px", borderRadius: 8,
        textDecoration: "none",
        backgroundColor: active ? `${ACCENT}12` : "transparent",
        color: active ? ACCENT : "var(--fg)",
        fontSize: 13, fontWeight: active ? 600 : 500,
        transition: "all 0.1s",
      }}
    >
      {icon}
      {label}
    </Link>
  )
}
