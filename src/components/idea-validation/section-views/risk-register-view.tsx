"use client"

/**
 * Risk Register view — probability × impact matrix + risk cards + top-3.
 * ───────────────────────────────────────────────────────────────────────────
 * Hero is a 5×5 matrix where each risk plots by (probability, impact). High-
 * severity risks land top-right (high prob + high impact). Below the matrix,
 * risks render as expandable cards with mitigation + contingency split.
 * Top-3 "obsess this week" risks get an accent callout at the top.
 *
 * Restraint: matrix dots use muted severity colors (NOT the full rainbow),
 * cards use accent-only with severity bars (no card-color noise).
 */

import { useState } from "react"
import { AlertTriangle, Flame, ChevronDown, Shield, Compass } from "lucide-react"
import type { RiskRegisterContent } from "@/lib/idea-validation/sections/risk-register"
import type { SectionViewProps } from "./registry"
import {
  ACCENT, IV, Eyebrow, StatusPill, Callout, MatrixGrid, Paragraph,
} from "./primitives"

type Severity = "low" | "medium" | "high" | "critical"
type Composite = "manageable" | "elevated" | "high" | "founder-defining"

const SEVERITY_PCT: Record<Severity, number> = {
  low: 25, medium: 50, high: 75, critical: 100,
}

const COMPOSITE_VISUAL: Record<Composite, { tone: "success" | "warning" | "error"; label: string; blurb: string }> = {
  "manageable":       { tone: "success", label: "Manageable",         blurb: "Risk surface is tractable — known mitigations + contingencies for the meaningful ones." },
  "elevated":         { tone: "warning", label: "Elevated",           blurb: "Several real risks. Each has a path; you'll spend real cycles on mitigation." },
  "high":             { tone: "error",   label: "High",               blurb: "Multiple risks with high probability + high impact. Mitigation should be the first build week." },
  "founder-defining": { tone: "error",   label: "Founder-defining",   blurb: "Risk surface is the venture itself. Treat the top 3 as your only roadmap until they retire." },
}

// Map 0-100 prob/impact onto a 5×5 cell index.
function bucket(v: number): number {
  if (v < 20) return 0
  if (v < 40) return 1
  if (v < 60) return 2
  if (v < 80) return 3
  return 4
}

export function RiskRegisterView({ content }: SectionViewProps) {
  const c = content as Partial<RiskRegisterContent> | null
  if (!c) return null

  // The generator writes a subset of this shape on some reports, and a
  // missing optional array used to take the whole section down.
  const risks = Array.isArray(c.risks) ? c.risks : []
  const topThree = Array.isArray(c.topThree) ? c.topThree : []
  const composite = COMPOSITE_VISUAL[c.composite as Composite] ?? COMPOSITE_VISUAL.elevated

  // Sort risks by severity (critical → low) for the card list.
  const sortedRisks = [...risks].sort((a, b) => {
    const order: Record<Severity, number> = { critical: 4, high: 3, medium: 2, low: 1 }
    return (order[b.severity as Severity] ?? 0) - (order[a.severity as Severity] ?? 0)
  })

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      {/* Composite hero */}
      <div
        style={{
          background:   IV.card,
          border:       `1px solid ${IV.border}`,
          borderRadius: 16,
          padding:      "20px 24px",
          display:      "grid",
          gridTemplateColumns: "minmax(0, 1fr) auto",
          gap:          24,
          alignItems:   "center",
          position:     "relative",
          overflow:     "hidden",
          boxShadow:    "0 1px 3px rgba(0,0,0,0.06), inset 0 1px 0 rgba(255,255,255,0.04)",
        }}
        className="iv-risk-hero"
      >
        <div
          style={{
            position:      "absolute",
            top:           -30,
            right:         -30,
            width:         120,
            height:        120,
            borderRadius:  "50%",
            background:    "radial-gradient(circle, rgba(255,122,0,0.10), transparent 70%)",
            pointerEvents: "none",
          }}
        />
        <div style={{ minWidth: 0 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 8 }}>
            <Eyebrow color={ACCENT}>Risk surface</Eyebrow>
            <StatusPill tone={composite.tone} size="md">{composite.label}</StatusPill>
            <span style={{ fontSize: 11, color: IV.muted, marginLeft: "auto" }}>
              {risks.length} risk{risks.length === 1 ? "" : "s"}
            </span>
          </div>
          <Paragraph>{composite.blurb}</Paragraph>
          {c.takeaway && (
            <p style={{ marginTop: 10, fontSize: 12.5, color: IV.sub, lineHeight: 1.65 }}>
              {c.takeaway}
            </p>
          )}
        </div>

        {/* Probability × impact matrix */}
        <div className="iv-risk-matrix">
          <MatrixGrid
            xAxis={{ label: "Probability →", ticks: ["Rare", "Low", "Med", "High", "Cert"] }}
            yAxis={{ label: "Impact ↑",     ticks: ["Trivial", "Low", "Med", "High", "Existential"] }}
            items={sortedRisks.slice(0, 12).map((r) => ({
              x: bucket(r.probability),
              y: bucket(r.impact),
              label: r.title,
              severity: r.severity as Severity,
            }))}
            size={300}
          />
        </div>
      </div>

      {/* Top 3 obsessions */}
      {topThree.length > 0 && (
        <Callout tone="accent" title={`Obsess about these ${topThree.length} this week`} icon={Flame}>
          <ol style={{ margin: "4px 0 0", paddingLeft: 20, display: "flex", flexDirection: "column", gap: 6 }}>
            {topThree.map((r, idx) => (
              <li key={idx} style={{ fontSize: 13, lineHeight: 1.65, fontWeight: 500 }}>
                {r}
              </li>
            ))}
          </ol>
        </Callout>
      )}

      {/* Risk cards */}
      <div>
        <Eyebrow style={{ marginBottom: 10 }}>All risks · sorted by severity</Eyebrow>
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {sortedRisks.map((r, idx) => (
            <RiskCard key={idx} risk={r} idx={idx} />
          ))}
        </div>
      </div>

      <style>{`
        @media (max-width: 800px) {
          .iv-risk-hero { grid-template-columns: 1fr !important; }
          .iv-risk-matrix { display: flex; justify-content: center; }
        }
      `}</style>
    </div>
  )
}

function RiskCard({
  risk,
  idx,
}: {
  risk: RiskRegisterContent["risks"][number]
  idx: number
}) {
  const [open, setOpen] = useState(false)
  const sevPct = SEVERITY_PCT[risk.severity as Severity] ?? 50
  const sevColor =
    risk.severity === "critical" ? IV.error
    : risk.severity === "high"   ? IV.warning
    : risk.severity === "medium" ? ACCENT
    : IV.muted

  return (
    <div
      style={{
        background:   IV.card,
        border:       `1px solid ${IV.border}`,
        borderRadius: 12,
        overflow:     "hidden",
        boxShadow:    "0 1px 3px rgba(0,0,0,0.06), inset 0 1px 0 rgba(255,255,255,0.04)",
      }}
    >
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        style={{
          width:      "100%",
          padding:    "14px 16px",
          background: "transparent",
          border:     "none",
          cursor:     "pointer",
          textAlign:  "left",
          fontFamily: "inherit",
          display:    "flex",
          alignItems: "center",
          gap:        14,
        }}
      >
        <span
          style={{
            fontSize:           14,
            fontWeight:         800,
            color:              ACCENT,
            minWidth:           22,
            fontVariantNumeric: "tabular-nums",
            lineHeight:         1,
          }}
        >
          {idx + 1}
        </span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: "flex", alignItems: "baseline", gap: 8, marginBottom: 4, flexWrap: "wrap" }}>
            <span style={{ fontSize: 13.5, fontWeight: 700, color: IV.text, lineHeight: 1.4 }}>
              {risk.title}
            </span>
            <StatusPill tone={risk.severity === "critical" || risk.severity === "high" ? "error" : risk.severity === "medium" ? "warning" : "neutral"} size="sm">
              {risk.severity}
            </StatusPill>
            <span
              style={{
                fontSize:      10,
                fontWeight:    700,
                color:         IV.muted,
                textTransform: "uppercase",
                letterSpacing: "0.04em",
                marginLeft:    "auto",
              }}
            >
              {risk.category.replace(/-/g, " ")}
            </span>
          </div>
          {/* Severity bar */}
          <div style={{ height: 3, background: IV.bg, borderRadius: 99, overflow: "hidden", marginBottom: 4 }}>
            <div
              style={{
                height:     "100%",
                width:      `${sevPct}%`,
                background: sevColor,
                opacity:    0.85,
              }}
            />
          </div>
          <div style={{ display: "flex", gap: 16, fontSize: 11, color: IV.muted, marginTop: 4, fontVariantNumeric: "tabular-nums" }}>
            <span>Prob <strong style={{ color: IV.text, fontWeight: 700 }}>{risk.probability}</strong>/100</span>
            <span>Impact <strong style={{ color: IV.text, fontWeight: 700 }}>{risk.impact}</strong>/100</span>
          </div>
        </div>
        <ChevronDown
          size={13}
          style={{
            color:      IV.muted,
            transform:  open ? "rotate(180deg)" : "none",
            transition: "transform 0.15s",
            flexShrink: 0,
          }}
        />
      </button>
      {open && (
        <div
          style={{
            padding:      "14px 18px",
            borderTop:    `1px solid ${IV.border}`,
            background:   IV.bg,
            display:      "flex",
            flexDirection:"column",
            gap:          10,
          }}
        >
          <div>
            <Eyebrow style={{ marginBottom: 4 }}>Description</Eyebrow>
            <p style={{ margin: 0, fontSize: 12.5, color: IV.text, lineHeight: 1.6 }}>{risk.description}</p>
          </div>
          <div
            style={{
              display:             "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
              gap:                 10,
              marginTop:           4,
            }}
          >
            <div
              style={{
                padding:      "10px 12px",
                background:   IV.card,
                border:       `1px solid ${IV.border}`,
                borderRadius: 8,
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 4 }}>
                <Shield size={11} style={{ color: IV.success }} />
                <Eyebrow color={IV.success}>Mitigation · lower prob/impact</Eyebrow>
              </div>
              <p style={{ margin: 0, fontSize: 12, color: IV.text, lineHeight: 1.55 }}>{risk.mitigation}</p>
            </div>
            <div
              style={{
                padding:      "10px 12px",
                background:   IV.card,
                border:       `1px solid ${IV.border}`,
                borderRadius: 8,
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 4 }}>
                <AlertTriangle size={11} style={{ color: IV.warning }} />
                <Eyebrow color={IV.warning}>Contingency · if it lands</Eyebrow>
              </div>
              <p style={{ margin: 0, fontSize: 12, color: IV.text, lineHeight: 1.55 }}>{risk.contingency}</p>
            </div>
          </div>
          {risk.sourceSections.length > 0 && (
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 4, flexWrap: "wrap" }}>
              <Compass size={11} style={{ color: IV.muted }} />
              <span style={{ fontSize: 10.5, color: IV.muted, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.06em" }}>
                Flagged by
              </span>
              {risk.sourceSections.map((src) => (
                <span
                  key={src}
                  style={{
                    fontSize:     10.5,
                    color:        IV.sub,
                    padding:      "1px 8px",
                    background:   IV.bg,
                    border:       `1px solid ${IV.border}`,
                    borderRadius: 99,
                  }}
                >
                  {src}
                </span>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
