"use client"

/**
 * Founder-Market Fit view — score hero + strengths/gaps split + red flags.
 * ───────────────────────────────────────────────────────────────────────────
 * Hero shows the 0-100 score as a ring with the band label and the verdict.
 * Strengths and gaps render as two parallel columns so the founder reads
 * them side-by-side. Red flags get a warning callout. "What would raise
 * the score by 20pts" becomes an actionable list at the bottom.
 */

import { TrendingUp, AlertOctagon, ArrowUp, ShieldCheck, Compass } from "lucide-react"
import type { FounderMarketFitContent } from "@/lib/idea-validation/sections/founder-market-fit"
import type { SectionViewProps } from "./registry"
import {
  ACCENT, IV, Eyebrow, RingScore, Callout, Paragraph, StatusPill,
} from "./primitives"

type Band = "strong" | "moderate" | "weak" | "mismatch"
type ImpactBand = "minor" | "moderate" | "major"

const BAND_VISUAL: Record<Band, { fg: string; label: string; blurb: string }> = {
  strong:   { fg: "#16a34a", label: "Strong fit",   blurb: "Founder edge is real and compounding." },
  moderate: { fg: "#f59e0b", label: "Moderate fit", blurb: "Real strengths, addressable gaps." },
  weak:     { fg: "#ea580c", label: "Weak fit",     blurb: "Founder must close meaningful gaps to compete." },
  mismatch: { fg: "#dc2626", label: "Mismatch",     blurb: "Market would attract better-fitted founders." },
}

const IMPACT_VISUAL: Record<ImpactBand, "info" | "warning" | "error"> = {
  minor:    "info",
  moderate: "warning",
  major:    "error",
}

export function FounderMarketFitView({ content }: SectionViewProps) {
  const c = content as FounderMarketFitContent | null
  if (!c) return null
  const band = BAND_VISUAL[c.band as Band] ?? BAND_VISUAL.moderate

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      {/* Hero */}
      <div
        style={{
          background:   IV.card,
          border:       `1px solid ${IV.border}`,
          borderRadius: 14,
          padding:      "20px 22px",
          display:      "flex",
          alignItems:   "center",
          gap:          20,
          position:     "relative",
          overflow:     "hidden",
        }}
      >
        <div
          style={{
            position:      "absolute",
            top:           -40,
            right:         -40,
            width:         140,
            height:        140,
            borderRadius:  "50%",
            background:    `radial-gradient(circle, ${band.fg}18, transparent 70%)`,
            pointerEvents: "none",
          }}
        />
        <RingScore score={c.score} max={100} size={96} color={band.fg} label="FMF" big />
        <div style={{ flex: 1, minWidth: 0, position: "relative" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 8 }}>
            <Eyebrow color={band.fg}>{band.label}</Eyebrow>
            <StatusPill tone={c.band === "strong" ? "success" : c.band === "moderate" ? "warning" : "error"} size="sm">
              Score {c.score}
            </StatusPill>
          </div>
          <Paragraph>{c.verdict}</Paragraph>
          <p style={{ marginTop: 6, fontSize: 12, color: IV.muted, lineHeight: 1.5 }}>
            {band.blurb}
          </p>
        </div>
      </div>

      {/* Strengths + gaps side-by-side */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: 12 }}>
        {/* Strengths */}
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 10 }}>
            <ShieldCheck size={14} style={{ color: IV.success }} />
            <Eyebrow color={IV.success}>Strengths · {c.strengths.length}</Eyebrow>
          </div>
          {c.strengths.length === 0 ? (
            <Callout tone="neutral">No inherent strengths identified — be honest about this.</Callout>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {c.strengths.map((s, idx) => (
                <div
                  key={idx}
                  style={{
                    padding:      "12px 14px",
                    background:   "rgba(34,197,94,0.04)",
                    border:       "1px solid rgba(34,197,94,0.20)",
                    borderRadius: 10,
                  }}
                >
                  <div style={{ fontSize: 13, fontWeight: 700, color: IV.text, marginBottom: 6 }}>
                    {s.area}
                  </div>
                  {s.evidence && (
                    <div style={{ fontSize: 11.5, color: IV.sub, marginBottom: 6, lineHeight: 1.5, fontStyle: "italic" }}>
                      {s.evidence}
                    </div>
                  )}
                  <div style={{ fontSize: 12, color: IV.text, lineHeight: 1.55 }}>
                    <span style={{ fontWeight: 600, color: IV.success, marginRight: 6 }}>Leverage:</span>
                    {s.leverage}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Gaps */}
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 10 }}>
            <Compass size={14} style={{ color: IV.warning }} />
            <Eyebrow color={IV.warning}>Gaps · {c.gaps.length}</Eyebrow>
          </div>
          {c.gaps.length === 0 ? (
            <Callout tone="neutral">No gaps noted — verify the analysis ran fully.</Callout>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {c.gaps.map((g, idx) => (
                <div
                  key={idx}
                  style={{
                    padding:      "12px 14px",
                    background:   IV.card,
                    border:       `1px solid ${IV.border}`,
                    borderRadius: 10,
                  }}
                >
                  <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 8, marginBottom: 6, flexWrap: "wrap" }}>
                    <div style={{ fontSize: 13, fontWeight: 700, color: IV.text }}>{g.area}</div>
                    <StatusPill tone={IMPACT_VISUAL[g.impact as ImpactBand] ?? "warning"} size="sm">
                      {g.impact}
                    </StatusPill>
                  </div>
                  <div style={{ fontSize: 12, color: IV.sub, lineHeight: 1.55 }}>
                    <span style={{ fontWeight: 600, color: IV.text, marginRight: 6 }}>Fix:</span>
                    {g.fix}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Red flags */}
      {c.redFlags && c.redFlags.length > 0 && (
        <Callout tone="error" title={`Red flags · ${c.redFlags.length}`} icon={AlertOctagon}>
          <ul style={{ margin: 0, paddingLeft: 18, display: "flex", flexDirection: "column", gap: 6 }}>
            {c.redFlags.map((r, idx) => (
              <li key={idx} style={{ fontSize: 12.5, lineHeight: 1.6 }}>{r}</li>
            ))}
          </ul>
        </Callout>
      )}

      {/* What would raise the score */}
      {c.whatWouldRaiseScore && c.whatWouldRaiseScore.length > 0 && (
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 10 }}>
            <ArrowUp size={14} style={{ color: ACCENT }} />
            <Eyebrow color={ACCENT}>What would raise this score by 20pts</Eyebrow>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            {c.whatWouldRaiseScore.map((s, idx) => (
              <div
                key={idx}
                style={{
                  display:      "flex",
                  gap:          12,
                  padding:      "10px 14px",
                  background:   IV.card,
                  border:       `1px solid ${IV.border}`,
                  borderRadius: 8,
                }}
              >
                <span style={{ fontSize: 10, fontWeight: 800, color: ACCENT, minWidth: 16, paddingTop: 2 }}>
                  {idx + 1}
                </span>
                <span style={{ fontSize: 13, color: IV.text, lineHeight: 1.6 }}>{s}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* vs Alternatives */}
      {c.vsAlternatives && (
        <Callout tone="info" title="vs alternative founders this market would attract" icon={TrendingUp}>
          {c.vsAlternatives}
        </Callout>
      )}
    </div>
  )
}
