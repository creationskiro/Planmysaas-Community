"use client"

/**
 * Competitive Landscape rich view
 * ───────────────────────────────────────────────────────────────────────────
 * 4-tier competitor table (direct / adjacent / substitute / manual) with
 * strengths, weaknesses, pricing, traffic. Whitespace gaps + market patterns
 * surface separately. Intensity badge at top.
 *
 * Premium upgrade (2026-05-17): adds a Map view that renders competitors
 * on the same SVG bubble landscape used by the Project research stage.
 * Strength + position taxonomy are derived from idea-competitor signals
 * (funding stage / employees / traffic / founded year) via the shared
 * scoring helpers — so the same competitor scored once produces the same
 * coordinates regardless of which surface renders it.
 */

import { useMemo, useState } from "react"
import { ExternalLink, ChevronDown, ChevronRight, Lightbulb, Map as MapIcon, List } from "lucide-react"
import type { CompetitiveLandscapeContent } from "@/lib/idea-validation/sections/competitive-landscape"
import type { SectionViewProps } from "./registry"
import { LandscapeMap, type LandscapeCompetitor } from "@/components/research/landscape-map"
import { scoreCompetitorStrength, assignPositionTaxonomy } from "@/lib/competitor-research/scoring"

const TIER_VISUAL: Record<
  CompetitiveLandscapeContent["competitors"][number]["tier"],
  { color: string; bg: string; label: string; explain: string }
> = {
  direct:     { color: "#dc2626", bg: "rgba(220,38,38,0.10)",  label: "Direct",      explain: "Same user, same workflow, same promise" },
  adjacent:   { color: "#f59e0b", bg: "rgba(245,158,11,0.10)", label: "Adjacent",    explain: "Overlapping user/workflow, different promise" },
  substitute: { color: "#3b82f6", bg: "rgba(59,130,246,0.10)", label: "Substitute",  explain: "Different category solving the same JTBD" },
  manual:     { color: "#71717a", bg: "rgba(113,113,122,0.10)",label: "Manual",      explain: "How people solve this without software today" },
}

const INTENSITY_VISUAL: Record<
  CompetitiveLandscapeContent["competitiveIntensity"],
  { color: string; label: string }
> = {
  low:         { color: "#16a34a", label: "Low intensity" },
  medium:      { color: "#f59e0b", label: "Medium intensity" },
  high:        { color: "#ea580c", label: "High intensity" },
  "red-ocean": { color: "#dc2626", label: "Red ocean" },
}

/**
 * Map an Idea-shaped competitor into the LandscapeMap input shape. We derive
 * `strength` + `position` deterministically from the same signals the project
 * stage uses, so the same competitor in both surfaces ranks identically.
 *
 * Two type quirks:
 *  • `estimatedEmployees` on the idea-competitor schema is a STRING (free-form
 *    like "10-50" or "200+"). We parse the leading integer and fall back to
 *    a bucket midpoint for ranges. Unparseable → null (contributes 0 points).
 *  • `estimatedTraffic` is `{ monthly, source }` on the idea side and a flat
 *    number on the project side — unwrap when adapting.
 */
function toLandscape(
  competitors: CompetitiveLandscapeContent["competitors"],
): LandscapeCompetitor[] {
  return competitors.map((c, idx) => {
    const employees = parseEmployees(c.estimatedEmployees ?? null)
    const traffic   = c.estimatedTraffic?.monthly ?? null
    const founded   = c.foundedYear ?? null
    const strength  = scoreCompetitorStrength({
      foundedYear:        founded,
      fundingStage:       c.fundingStage ?? null,
      estimatedEmployees: employees,
      estimatedTraffic:   traffic,
    })
    const ageYears  = founded && founded > 1990 ? new Date().getFullYear() - founded : 0
    const position  = assignPositionTaxonomy({ strength, ageYears })
    return {
      // Stable id from name + index so React keys stay consistent across
      // renders. Idea-competitors don't have a DB id like project ones do.
      id:                  `${idx}-${c.name.replace(/\s+/g, "-").toLowerCase()}`,
      name:                c.name,
      url:                 c.url ?? null,
      tier:                c.tier,
      strength,
      position,
      foundedYear:         founded,
      fundingStage:        c.fundingStage ?? null,
      estimatedEmployees:  employees,
      estimatedTraffic:    traffic,
    }
  })
}

/** Parse "200+", "10-50", "5,000", "1000" → integer. Range → midpoint. */
function parseEmployees(s: string | null): number | null {
  if (!s) return null
  const cleaned = s.replace(/[,\s]/g, "")
  const range = cleaned.match(/^(\d+)\s*[-–]\s*(\d+)/)
  if (range) {
    const lo = parseInt(range[1], 10)
    const hi = parseInt(range[2], 10)
    if (!isNaN(lo) && !isNaN(hi)) return Math.round((lo + hi) / 2)
  }
  const plus = cleaned.match(/^(\d+)\+/)
  if (plus) return parseInt(plus[1], 10)
  const flat = cleaned.match(/^(\d+)/)
  if (flat) return parseInt(flat[1], 10)
  return null
}

export function CompetitiveLandscapeView({ content }: SectionViewProps) {
  const c = content as CompetitiveLandscapeContent | null
  // View toggle: bubble Map vs. detailed Table. Defaults to Map because the
  // bubble layout reads faster at a glance — the table is for drilldown.
  const [view, setView] = useState<"map" | "table">("map")

  // Hooks must come before the early-return. Idea-side competitors live on
  // `c?.competitors`; empty array is safe input for the adapter.
  const mapData = useMemo(
    () => toLandscape(c?.competitors ?? []),
    [c?.competitors],
  )

  if (!c) return null

  const intensity = INTENSITY_VISUAL[c.competitiveIntensity]
  // Group competitors by tier for cleaner section rendering.
  const byTier = new Map<string, typeof c.competitors>()
  for (const tier of ["direct", "adjacent", "substitute", "manual"] as const) {
    byTier.set(tier, c.competitors.filter((x) => x.tier === tier))
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      {/* View toggle — Map vs. Table */}
      <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: -6 }}>
        <div
          role="tablist"
          aria-label="Competitor view"
          style={{
            display: "inline-flex",
            padding: 3,
            borderRadius: 10,
            background: "var(--muted)",
            border: "1px solid var(--border)",
            gap: 2,
          }}
        >
          <button
            type="button"
            role="tab"
            aria-selected={view === "map"}
            onClick={() => setView("map")}
            style={{
              display: "inline-flex", alignItems: "center", gap: 6,
              padding: "6px 12px", borderRadius: 7,
              border: "none", cursor: "pointer",
              fontSize: 11.5, fontWeight: 700,
              background: view === "map" ? "var(--card)" : "transparent",
              color: view === "map" ? "var(--fg)" : "var(--muted-fg)",
              boxShadow: view === "map" ? "0 1px 3px rgba(0,0,0,0.06)" : "none",
              transition: "all 0.15s ease",
            }}
          >
            <MapIcon size={12} /> Map
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={view === "table"}
            onClick={() => setView("table")}
            style={{
              display: "inline-flex", alignItems: "center", gap: 6,
              padding: "6px 12px", borderRadius: 7,
              border: "none", cursor: "pointer",
              fontSize: 11.5, fontWeight: 700,
              background: view === "table" ? "var(--card)" : "transparent",
              color: view === "table" ? "var(--fg)" : "var(--muted-fg)",
              boxShadow: view === "table" ? "0 1px 3px rgba(0,0,0,0.06)" : "none",
              transition: "all 0.15s ease",
            }}
          >
            <List size={12} /> Table
          </button>
        </div>
      </div>

      {/* Headline + intensity */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 12,
          flexWrap: "wrap",
          padding: "10px 14px",
          background: intensity.color + "10",
          border: `1px solid ${intensity.color}33`,
          borderRadius: 8,
        }}
      >
        <div style={{ flex: 1, minWidth: 200 }}>
          <div
            style={{
              fontSize: 14,
              fontWeight: 700,
              color: intensity.color,
              marginBottom: 4,
            }}
          >
            {intensity.label}
          </div>
          <p style={{ fontSize: 12, color: "var(--fg)", lineHeight: 1.5, margin: 0 }}>
            {c.competitiveIntensityReasoning}
          </p>
        </div>
        {c.fastestGrowingCompetitor && (
          <div
            style={{
              padding: "6px 12px",
              background: "var(--bg)",
              border: "1px solid var(--border)",
              borderRadius: 8,
              fontSize: 11,
            }}
          >
            <div style={dimLabel}>Fastest growing</div>
            <div style={{ fontWeight: 700, color: "var(--fg)" }}>
              {c.fastestGrowingCompetitor.name}
            </div>
          </div>
        )}
      </div>

      {/* Headline insight (if present) */}
      {c.headlineInsight && (
        <p
          style={{
            fontSize: 14,
            color: "var(--fg)",
            lineHeight: 1.6,
            fontWeight: 500,
            margin: 0,
          }}
        >
          {c.headlineInsight}
        </p>
      )}

      {/* Map view — SVG bubble landscape. Tier on X, strength on Y. */}
      {view === "map" && (
        <div
          style={{
            background: "var(--card)",
            border: "1px solid var(--border)",
            borderRadius: 12,
            padding: "16px 16px 8px",
          }}
        >
          <div
            style={{
              display: "flex", alignItems: "baseline", justifyContent: "space-between",
              gap: 10, flexWrap: "wrap", marginBottom: 4,
            }}
          >
            <div
              style={{
                fontSize: 11, fontWeight: 800, color: "var(--muted-fg)",
                letterSpacing: "0.08em", textTransform: "uppercase",
              }}
            >
              {c.competitors.length} competitor{c.competitors.length === 1 ? "" : "s"} — bubble = strength · column = tier
            </div>
            <span style={{ fontSize: 11, color: "var(--muted-fg)" }}>
              Hover any bubble for funding, traffic, and signals.
            </span>
          </div>
          <LandscapeMap competitors={mapData} />
        </div>
      )}

      {/* Table view — tier-grouped detailed cards. */}
      {view === "table" && (["direct", "adjacent", "substitute", "manual"] as const).map((tier) => {
        const list = byTier.get(tier) ?? []
        if (list.length === 0) return null
        const v = TIER_VISUAL[tier]
        return (
          <div key={tier}>
            <div
              style={{
                display: "flex",
                alignItems: "baseline",
                gap: 8,
                marginBottom: 8,
              }}
            >
              <div
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  padding: "3px 9px",
                  borderRadius: 99,
                  background: v.bg,
                  color: v.color,
                  fontSize: 10.5,
                  fontWeight: 700,
                  letterSpacing: "0.06em",
                  textTransform: "uppercase",
                }}
              >
                {v.label} ({list.length})
              </div>
              <span style={{ fontSize: 11, color: "var(--muted-fg)" }}>
                {v.explain}
              </span>
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              {list.map((cx, i) => (
                <CompetitorCard key={i} competitor={cx} tierColor={v.color} />
              ))}
            </div>
          </div>
        )
      })}

      {/* Whitespace */}
      {c.whitespace.length > 0 && (
        <div>
          <div
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 5,
              fontSize: 11,
              fontWeight: 700,
              color: "#FF7A00",
              textTransform: "uppercase",
              letterSpacing: "0.06em",
              marginBottom: 8,
            }}
          >
            <Lightbulb style={{ width: 12, height: 12 }} />
            Whitespace ({c.whitespace.length})
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            {c.whitespace.map((w, i) => (
              <div
                key={i}
                style={{
                  padding: "10px 14px",
                  background: "rgba(255,122,0,0.05)",
                  border: "1px solid rgba(255,122,0,0.20)",
                  borderRadius: 8,
                }}
              >
                <p
                  style={{
                    fontSize: 13,
                    fontWeight: 600,
                    color: "var(--fg)",
                    margin: "0 0 4px",
                    lineHeight: 1.5,
                  }}
                >
                  {w.gap}
                </p>
                <p
                  style={{
                    fontSize: 12,
                    color: "var(--muted-fg)",
                    lineHeight: 1.5,
                    margin: 0,
                  }}
                >
                  Why unclaimed: {w.whyUnclaimed}
                  {w.sizeEstimate && (
                    <>
                      {" · "}
                      <span style={{ fontWeight: 600, color: "var(--fg)" }}>
                        Size: {w.sizeEstimate}
                      </span>
                    </>
                  )}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Market patterns */}
      {c.marketPatterns.length > 0 && (
        <div>
          <div style={dimLabel}>Market patterns</div>
          <ul
            style={{
              listStyle: "none",
              padding: 0,
              margin: 0,
              display: "flex",
              flexDirection: "column",
              gap: 6,
            }}
          >
            {c.marketPatterns.map((p, i) => (
              <li
                key={i}
                style={{
                  fontSize: 12.5,
                  color: "var(--fg)",
                  lineHeight: 1.5,
                  paddingLeft: 12,
                  borderLeft: "2px solid var(--border)",
                }}
              >
                <strong>{p.pattern}</strong>
                <span style={{ color: "var(--muted-fg)" }}> — {p.implication}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}

// ── Competitor card (collapsible) ────────────────────────────────────────

function CompetitorCard({
  competitor,
  tierColor,
}: {
  competitor: CompetitiveLandscapeContent["competitors"][number]
  tierColor: string
}) {
  const [open, setOpen] = useState(false)
  return (
    <div
      style={{
        padding: "10px 14px",
        background: "var(--bg)",
        border: "1px solid var(--border)",
        borderRadius: 8,
        borderLeft: `3px solid ${tierColor}`,
      }}
    >
      <button
        onClick={() => setOpen((v) => !v)}
        style={{
          width: "100%",
          background: "none",
          border: "none",
          padding: 0,
          cursor: "pointer",
          display: "flex",
          alignItems: "flex-start",
          gap: 10,
          textAlign: "left",
          color: "var(--fg)",
        }}
      >
        <div style={{ marginTop: 2, flexShrink: 0 }}>
          {open
            ? <ChevronDown style={{ width: 12, height: 12, color: "var(--muted-fg)" }} />
            : <ChevronRight style={{ width: 12, height: 12, color: "var(--muted-fg)" }} />}
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 8,
              marginBottom: 3,
              flexWrap: "wrap",
            }}
          >
            <span style={{ fontSize: 13.5, fontWeight: 700 }}>
              {competitor.name}
            </span>
            {competitor.url && (
              <a
                href={competitor.url}
                target="_blank"
                rel="noreferrer noopener"
                onClick={(e) => e.stopPropagation()}
                style={{
                  color: "#FF7A00",
                  fontSize: 10,
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 2,
                }}
              >
                <ExternalLink style={{ width: 10, height: 10 }} />
              </a>
            )}
            {competitor.fundingStage && (
              <span style={pillStyle}>{competitor.fundingStage}</span>
            )}
            {competitor.estimatedEmployees && (
              <span style={pillStyle}>{competitor.estimatedEmployees}</span>
            )}
            {competitor.foundedYear && (
              <span style={pillStyle}>est. {competitor.foundedYear}</span>
            )}
          </div>
          <p
            style={{
              fontSize: 12,
              color: "var(--muted-fg)",
              lineHeight: 1.5,
              margin: 0,
            }}
          >
            {competitor.oneLiner}
          </p>
        </div>
      </button>

      {open && (
        <div
          style={{
            marginTop: 12,
            paddingTop: 10,
            paddingLeft: 22,
            borderTop: "1px solid var(--border)",
            display: "grid",
            gridTemplateColumns: "1fr 1fr",
            gap: 14,
          }}
        >
          <div>
            <div style={dimLabel}>Strengths</div>
            <ul style={listStyle}>
              {competitor.strengths.map((s, i) => (
                <li key={i} style={liStyle}>
                  <span style={{ color: "#16a34a" }}>+</span> {s}
                </li>
              ))}
            </ul>
          </div>
          <div>
            <div style={dimLabel}>Weaknesses</div>
            <ul style={listStyle}>
              {competitor.weaknesses.map((w, i) => (
                <li key={i} style={liStyle}>
                  <span style={{ color: "#dc2626" }}>−</span> {w}
                </li>
              ))}
            </ul>
          </div>

          {(competitor.pricing || competitor.estimatedTraffic) && (
            <div style={{ gridColumn: "1 / -1", display: "flex", gap: 18, fontSize: 12 }}>
              {competitor.pricing && (
                <div>
                  <div style={dimLabel}>Pricing</div>
                  <span style={{ color: "var(--fg)", fontWeight: 600 }}>
                    {competitor.pricing.entryPrice != null
                      ? `${competitor.pricing.currency} ${competitor.pricing.entryPrice}`
                      : "—"}
                    <span style={{ color: "var(--muted-fg)", fontWeight: 400 }}>
                      {" "}({competitor.pricing.model})
                    </span>
                  </span>
                </div>
              )}
              {competitor.estimatedTraffic?.monthly != null && (
                <div>
                  <div style={dimLabel}>Monthly traffic</div>
                  <span style={{ color: "var(--fg)", fontWeight: 600 }}>
                    {formatTraffic(competitor.estimatedTraffic.monthly)}
                  </span>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  )
}

// ── Local style + helpers ─────────────────────────────────────────────────

function formatTraffic(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`
  if (n >= 1_000)     return `${(n / 1_000).toFixed(1)}K`
  return n.toString()
}

const pillStyle: React.CSSProperties = {
  padding: "1px 7px",
  background: "var(--muted)",
  borderRadius: 99,
  fontSize: 9.5,
  fontWeight: 600,
  color: "var(--muted-fg)",
  textTransform: "uppercase",
  letterSpacing: "0.04em",
}

const listStyle: React.CSSProperties = {
  listStyle: "none",
  padding: 0,
  margin: 0,
  display: "flex",
  flexDirection: "column",
  gap: 4,
}

const liStyle: React.CSSProperties = {
  fontSize: 12,
  color: "var(--fg)",
  lineHeight: 1.5,
  display: "flex",
  alignItems: "flex-start",
  gap: 6,
}

const dimLabel: React.CSSProperties = {
  fontSize: 10,
  fontWeight: 700,
  color: "var(--muted-fg)",
  textTransform: "uppercase",
  letterSpacing: "0.06em",
  marginBottom: 6,
}
