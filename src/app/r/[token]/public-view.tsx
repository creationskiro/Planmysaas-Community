"use client"

/**
 * Public read-only validation report view
 * ───────────────────────────────────────────────────────────────────────────
 * Reuses the section-view registry — same look as the in-app report, minus
 * auth chrome, build CTA, and credit-charge UX.
 *
 * Premium layout (2026-05-17):
 *   • Full-width canvas (max 1200, was 880) so dense content breathes
 *   • Sections grouped by phase with phase headers (mirrors auth view)
 *   • Verdict + score in a hero band at top, idea text right below
 *   • Roast moved to its own card with clear "Honest critique" framing
 *   • Tier badges (Quick / Full / Paid etc.) intentionally REMOVED — visitors
 *     don't need our internal pricing taxonomy, just the validation itself
 */

import { formatDate } from "@/lib/format-stable"
import { useMemo, useState } from "react"
import { CheckCircle2, ChevronDown, ChevronRight, Sparkles, Star } from "lucide-react"
import { getSectionView } from "@/components/idea-validation/section-views/registry"
import { SectionRenderBoundary } from "@/components/idea-validation/v2/section-render-boundary"

const ACCENT      = "#FF7A00"
const ACCENT_DARK = "#E86E00"

const VERDICT_TONE: Record<string, { fg: string; bg: string; label: string }> = {
  BUILD_NOW:        { fg: "#15803d", bg: "rgba(22,163,74,0.12)",  label: "Build Now" },
  BUILD_WITH_PIVOT: { fg: "#b45309", bg: "rgba(245,158,11,0.12)", label: "Build With Pivot" },
  RECONSIDER:       { fg: "#a16207", bg: "rgba(202,138,4,0.12)",  label: "Reconsider" },
  DO_NOT_BUILD:     { fg: "#b91c1c", bg: "rgba(220,38,38,0.12)",  label: "Do Not Build" },
  // Upgrade verdicts can also flow through the public share route.
  MAJOR_UPGRADE:    { fg: "#15803d", bg: "rgba(22,163,74,0.12)",  label: "Major Upgrade" },
  INCREMENTAL:      { fg: "#0369a1", bg: "rgba(14,165,233,0.12)", label: "Incremental" },
  PIVOT:            { fg: "#b45309", bg: "rgba(245,158,11,0.12)", label: "Pivot" },
  MAINTAIN:         { fg: "#475569", bg: "rgba(100,116,139,0.12)", label: "Maintain" },
}

const SECTION_LABEL: Record<string, string> = {
  "problem-validation":     "Problem validation",
  "customer-personas":      "Customer personas",
  "jtbd-analysis":          "Jobs-to-be-Done",
  "founder-market-fit":     "Founder–market fit",
  "customer-interview-plan":"Customer interviews",
  "tam-sam-som":            "Market sizing (TAM/SAM/SOM)",
  "why-now":                "Why now?",
  "demand-signals":         "Demand signals",
  "analogies-postmortems":  "Analogous bets & postmortems",
  "competitive-landscape":  "Competitive landscape",
  "switching-costs":        "Switching costs",
  "brand-naming-check":     "Brand & domain availability",
  "willingness-to-pay":     "Willingness to pay",
  "unit-economics":         "Unit economics",
  "distribution-channels":  "Distribution channels",
  "content-seo-landscape":  "Content & SEO landscape",
  "legal-regulatory":       "Legal & regulatory",
  "founder-side-legal":     "Founder-side legal",
  "tech-stack-lockin-risk": "Tech-stack & lock-in risk",
  "talent-hiring-feasibility": "Talent & hiring feasibility",
  "risk-register":          "Risk register",
  "validation-experiments": "Validation experiments",
  "quick-verdict":          "Verdict",
  "upgrade-verdict":        "Upgrade verdict",
  "upgrade-snapshot":       "Product snapshot",
  "upgrade-positioning":    "Positioning today",
  "upgrade-tech-debt":      "Tech debt & risk",
  "upgrade-opportunity":    "v2 opportunity matrix",
}

const PHASE_TITLES: Record<number, { label: string; hint: string }> = {
  1: { label: "Problem & Customer", hint: "Is this a real, painful problem and who exactly feels it?" },
  2: { label: "Market",              hint: "How big is the opportunity, and why now?" },
  3: { label: "Competition & Positioning", hint: "Who else is solving this and where we can win." },
  4: { label: "Economics & Distribution",  hint: "Will the unit math work, and how will buyers be reached?" },
  5: { label: "Risk, Legal & Action",      hint: "What can kill this, and what to do this week." },
}

interface SectionShape {
  sectionKey:   string
  phase:        number
  tier:         string
  status:       string
  content:      unknown
  qualityScore: number | null
}

interface PublicReportProps {
  idea: {
    rawInput:     string
    verdict:      string | null
    verdictScore: number | null
    verdictBlurb: string | null
    roastText:    string | null
    createdAt:    string
    sections:     SectionShape[]
  }
}

export function PublicReportView({ idea }: PublicReportProps) {
  const tone = idea.verdict ? VERDICT_TONE[idea.verdict] : undefined

  // Verdict section is rendered separately as the hero detail. Other
  // sections fall into phase-grouped blocks below.
  const verdictSection = useMemo(
    () => idea.sections.find(
      (s) => s.sectionKey === "quick-verdict" || s.sectionKey === "upgrade-verdict",
    ) ?? null,
    [idea.sections],
  )
  const otherSections = useMemo(
    () => idea.sections.filter(
      (s) => s.sectionKey !== "quick-verdict" && s.sectionKey !== "upgrade-verdict",
    ),
    [idea.sections],
  )

  const sectionsByPhase = useMemo(() => {
    const groups = new Map<number, SectionShape[]>()
    for (const s of otherSections) {
      const arr = groups.get(s.phase) ?? []
      arr.push(s)
      groups.set(s.phase, arr)
    }
    return [...groups.entries()].sort(([a], [b]) => a - b)
  }, [otherSections])

  const completedCount = idea.sections.filter(s => s.status === "complete").length

  // This route sits outside the (marketing) group, so MarketingThemeLock never
  // runs on it and it was relying on next-themes' dark default landing on
  // <html>. The root layout now renders a static light theme and next-themes
  // is confined to /app and /admin, so this page carries its own theme — the
  // tokens are attribute-scoped, so they cascade from here.
  return (
    <div data-theme="dark" style={{ minHeight: "100vh", background: "var(--bg)" }}>
      {/* ── Top bar — minimal, no tier badge ─────────────────────────── */}
      <div
        style={{
          height: 52,
          borderBottom: "1px solid var(--border)",
          background: "var(--card)",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          padding: "0 24px",
          position: "sticky",
          top: 0,
          zIndex: 5,
        }}
      >
        <span style={{ fontSize: 13, fontWeight: 700, color: "var(--fg)", letterSpacing: "-0.01em" }}>
          Plan My SaaS · Validation report
        </span>
        <span style={{ fontSize: 11.5, color: "var(--muted-fg)" }}>
          Generated {formatDate(idea.createdAt)}
        </span>
      </div>

      <div
        className="public-report-grid"
        style={{
          maxWidth: 1200,
          margin: "0 auto",
          padding: "28px 24px 80px",
          display: "grid",
          gridTemplateColumns: "minmax(0, 1fr) 280px",
          gap: 24,
          alignItems: "start",
        }}
      >
        <main style={{ minWidth: 0, display: "flex", flexDirection: "column", gap: 18 }}>
          {/* Hero verdict band */}
          <div
            style={{
              borderRadius: 16,
              padding: "28px 30px",
              background: `linear-gradient(135deg, rgba(255,122,0,0.10), rgba(255,154,53,0.03))`,
              border: `1px solid ${ACCENT}33`,
            }}
          >
            <div
              style={{
                display: "flex", alignItems: "center", justifyContent: "space-between",
                flexWrap: "wrap", gap: 12, marginBottom: 14,
              }}
            >
              <span
                style={{
                  fontSize: 11, fontWeight: 700, color: ACCENT_DARK,
                  letterSpacing: "0.06em", textTransform: "uppercase",
                  display: "inline-flex", alignItems: "center", gap: 6,
                }}
              >
                <Sparkles size={11} /> Validation report
              </span>
              {tone && (
                <span
                  style={{
                    padding: "6px 14px", borderRadius: 99,
                    background: tone.bg, color: tone.fg,
                    fontSize: 12, fontWeight: 800,
                    letterSpacing: "0.04em", textTransform: "uppercase",
                    display: "inline-flex", alignItems: "center", gap: 6,
                  }}
                >
                  <Star size={12} /> {tone.label}
                  {idea.verdictScore !== null ? ` · ${idea.verdictScore}/100` : ""}
                </span>
              )}
            </div>
            <h1
              style={{
                fontSize: 24, fontWeight: 700, color: "var(--fg)",
                letterSpacing: "-0.02em", lineHeight: 1.35, margin: 0,
              }}
            >
              {idea.verdictBlurb ?? "An honest, source-backed validation."}
            </h1>
          </div>

          {/* Original idea text */}
          <div
            style={{
              padding: "18px 20px",
              borderRadius: 12,
              background: "var(--card)",
              border: "1px solid var(--border)",
            }}
          >
            <p
              style={{
                fontSize: 10.5, fontWeight: 800, color: "var(--muted-fg)",
                letterSpacing: "0.08em", textTransform: "uppercase", marginBottom: 8,
              }}
            >
              The idea
            </p>
            <p style={{ fontSize: 14, color: "var(--fg)", lineHeight: 1.6, whiteSpace: "pre-wrap", margin: 0 }}>
              {idea.rawInput}
            </p>
          </div>

          {/* Verdict rich detail — opens by default so visitors see the
              strengths/risks/next-action without an extra click. */}
          {verdictSection && (
            <SectionAccordion
              label={SECTION_LABEL[verdictSection.sectionKey] ?? verdictSection.sectionKey}
              phase={verdictSection.phase}
              qualityScore={verdictSection.qualityScore}
              content={verdictSection.content}
              sectionKey={verdictSection.sectionKey}
              defaultOpen
            />
          )}

          {/* Roast — surfaced as its own card with clear framing. */}
          {idea.roastText && (
            <div
              style={{
                padding: "18px 22px",
                borderRadius: 12,
                background: "rgba(220,38,38,0.05)",
                border: "1px solid rgba(220,38,38,0.20)",
              }}
            >
              <p
                style={{
                  fontSize: 10.5, fontWeight: 800, color: "#b91c1c",
                  letterSpacing: "0.08em", textTransform: "uppercase", marginBottom: 8,
                }}
              >
                Honest critique
              </p>
              <p style={{ fontSize: 14, color: "var(--fg)", lineHeight: 1.65, whiteSpace: "pre-wrap", margin: 0 }}>
                {idea.roastText}
              </p>
            </div>
          )}

          {/* Phase-grouped sections */}
          {sectionsByPhase.length > 0 && (
            <div style={{ display: "flex", flexDirection: "column", gap: 22, marginTop: 6 }}>
              <h2
                style={{
                  fontSize: 16, fontWeight: 700, color: "var(--fg)",
                  letterSpacing: "-0.01em", margin: 0,
                }}
              >
                Findings
              </h2>
              {sectionsByPhase.map(([phase, items]) => {
                const meta = PHASE_TITLES[phase] ?? { label: `Phase ${phase}`, hint: "" }
                return (
                  <section
                    key={phase}
                    id={`phase-${phase}`}
                    style={{ display: "flex", flexDirection: "column", gap: 10, scrollMarginTop: 70 }}
                  >
                    <div style={{ borderLeft: `3px solid ${ACCENT}`, paddingLeft: 12, marginBottom: 2 }}>
                      <div style={{ fontSize: 12.5, fontWeight: 800, color: "var(--fg)", letterSpacing: "0.02em" }}>
                        Phase {phase} · {meta.label}
                      </div>
                      {meta.hint && (
                        <div style={{ fontSize: 11.5, color: "var(--muted-fg)", marginTop: 2, lineHeight: 1.5 }}>
                          {meta.hint}
                        </div>
                      )}
                    </div>
                    {items.map((s) => (
                      <SectionAccordion
                        key={s.sectionKey}
                        label={SECTION_LABEL[s.sectionKey] ?? s.sectionKey}
                        phase={s.phase}
                        qualityScore={s.qualityScore}
                        content={s.content}
                        sectionKey={s.sectionKey}
                      />
                    ))}
                  </section>
                )
              })}
            </div>
          )}

          {/* Footer credit */}
          <div
            style={{
              marginTop: 12,
              padding: "16px 18px",
              borderRadius: 10,
              background: "var(--card)",
              border: "1px solid var(--border)",
              textAlign: "center",
              fontSize: 12.5,
              color: "var(--muted-fg)",
            }}
          >
            Validated with{" "}
            <a href="/" style={{ color: ACCENT_DARK, fontWeight: 700, textDecoration: "none" }}>
              Plan My SaaS
            </a>
            {" "}— honest, source-backed idea validation.
          </div>
        </main>

        {/* Sidebar — completion summary + phase nav. */}
        <aside
          className="public-report-aside"
          style={{
            position: "sticky",
            top: 70,  // stays clear of the sticky top bar
            alignSelf: "start",
            display: "flex",
            flexDirection: "column",
            gap: 12,
          }}
        >
          {/* Verdict mini-card — reinforces the verdict when the visitor
              scrolls past the hero. */}
          {tone && (
            <div
              style={{
                padding: "14px 16px",
                borderRadius: 12,
                background: tone.bg,
                border: `1px solid ${tone.fg}33`,
              }}
            >
              <div
                style={{
                  fontSize: 10, fontWeight: 800, letterSpacing: "0.08em",
                  textTransform: "uppercase", color: tone.fg, marginBottom: 6,
                }}
              >
                Verdict
              </div>
              <div style={{ fontSize: 17, fontWeight: 800, color: tone.fg, lineHeight: 1.2 }}>
                {tone.label}
              </div>
              {idea.verdictScore !== null && (
                <div style={{ fontSize: 12, color: tone.fg, marginTop: 4, opacity: 0.9 }}>
                  Score {idea.verdictScore}/100
                </div>
              )}
            </div>
          )}

          {/* Section count summary. */}
          <div
            style={{
              padding: "12px 14px",
              borderRadius: 12,
              background: "var(--card)",
              border: "1px solid var(--border)",
            }}
          >
            <div
              style={{
                fontSize: 10, fontWeight: 800, letterSpacing: "0.08em",
                textTransform: "uppercase", color: "var(--muted-fg)", marginBottom: 4,
              }}
            >
              Sections
            </div>
            <div style={{ fontSize: 22, fontWeight: 700, color: "var(--fg)", lineHeight: 1.1 }}>
              {completedCount}
              <span style={{ fontSize: 14, color: "var(--muted-fg)", fontWeight: 600 }}>
                {" "}/ {idea.sections.length}
              </span>
            </div>
            <div style={{ fontSize: 11, color: "var(--muted-fg)", marginTop: 2 }}>
              ready to read
            </div>
          </div>

          {/* Jump-to phase. */}
          {sectionsByPhase.length > 1 && (
            <div
              style={{
                padding: "12px 14px",
                borderRadius: 12,
                background: "var(--card)",
                border: "1px solid var(--border)",
              }}
            >
              <div
                style={{
                  fontSize: 10, fontWeight: 800, letterSpacing: "0.08em",
                  textTransform: "uppercase", color: "var(--muted-fg)", marginBottom: 8,
                }}
              >
                Jump to
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                {sectionsByPhase.map(([phase, items]) => {
                  const meta = PHASE_TITLES[phase]
                  return (
                    <a
                      key={phase}
                      href={`#phase-${phase}`}
                      style={{
                        display: "flex", alignItems: "center", justifyContent: "space-between",
                        gap: 8, padding: "7px 10px", borderRadius: 8,
                        color: "var(--fg)", textDecoration: "none",
                        fontSize: 12, fontWeight: 600,
                      }}
                      onMouseEnter={(e) => {
                        e.currentTarget.style.background = "var(--muted)"
                      }}
                      onMouseLeave={(e) => {
                        e.currentTarget.style.background = "transparent"
                      }}
                    >
                      <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        {meta?.label ?? `Phase ${phase}`}
                      </span>
                      <span style={{ fontSize: 10.5, color: "var(--muted-fg)", flexShrink: 0, fontWeight: 700 }}>
                        {items.length}
                      </span>
                    </a>
                  )
                })}
              </div>
            </div>
          )}
        </aside>
      </div>

      <style>{`
        /* Collapse the 2-col grid on small screens — sidebar drops below. */
        @media (max-width: 1024px) {
          .public-report-grid {
            grid-template-columns: minmax(0, 1fr) !important;
          }
          .public-report-aside {
            position: static !important;
            order: 2;
          }
        }
      `}</style>
    </div>
  )
}

function SectionAccordion({
  label,
  phase,
  qualityScore,
  content,
  sectionKey,
  defaultOpen = false,
}: {
  label:        string
  phase:        number
  qualityScore: number | null
  content:      unknown
  sectionKey:   string
  defaultOpen?: boolean
}) {
  const [open, setOpen] = useState(defaultOpen)
  const ViewComponent = getSectionView(sectionKey)
  return (
    <div
      style={{
        borderRadius: 12,
        border: "1px solid var(--border)",
        background: "var(--card)",
        overflow: "hidden",
      }}
    >
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        style={{
          width: "100%",
          padding: "14px 18px",
          background: "transparent",
          border: "none",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 14,
          cursor: "pointer",
          color: "var(--fg)",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 12, minWidth: 0, flex: 1, textAlign: "left" }}>
          <CheckCircle2 size={15} color="#16a34a" style={{ flexShrink: 0 }} />
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 13.5, fontWeight: 700 }}>{label}</div>
            <div style={{ fontSize: 11, color: "var(--muted-fg)", marginTop: 2 }}>
              Phase {phase}
              {qualityScore !== null ? ` · quality ${(qualityScore * 100).toFixed(0)}%` : ""}
            </div>
          </div>
        </div>
        {open ? <ChevronDown size={16} color="var(--muted-fg)" /> : <ChevronRight size={16} color="var(--muted-fg)" />}
      </button>
      {open && (
        <div style={{ padding: "0 18px 18px", borderTop: "1px solid var(--border)" }}>
          <div style={{ paddingTop: 14 }}>
            {/* One malformed section must not take down a shared report.
                These pages are opened by people the founder sent a link to —
                an investor, a co-founder — and a section missing one optional
                field used to blank the whole page for them. It happened on
                4 Sep on a real customer's link. */}
            <SectionRenderBoundary sectionKey={sectionKey} sectionTitle={label} content={content}>
              <ViewComponent content={content} />
            </SectionRenderBoundary>
          </div>
        </div>
      )}
    </div>
  )
}
