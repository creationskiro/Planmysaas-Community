"use client"

/**
 * Why-Now view — dated enabling-shifts timeline + thesis strength + risk.
 * ───────────────────────────────────────────────────────────────────────────
 * Hero is the thesis paragraph with a thesisStrength pill. Shifts render as
 * a left-rail vertical timeline keyed by approxDate. The honest counterfactual
 * pair (whyNotEarlier + whyHarderLater) renders side-by-side; the
 * already-happening risk gets its own callout.
 */

import { Calendar, TrendingUp, TrendingDown, AlertTriangle, Sparkles } from "lucide-react"
import type { WhyNowContent } from "@/lib/idea-validation/sections/why-now"
import type { SectionViewProps } from "./registry"
import {
  ACCENT, IV, Eyebrow, StatusPill, Callout, Paragraph,
} from "./primitives"

type Strength = "strong" | "moderate" | "thin"

const STRENGTH_VISUAL: Record<Strength, { tone: "success" | "warning" | "error"; label: string; blurb: string }> = {
  strong:   { tone: "success", label: "Strong thesis",   blurb: "3+ dated specific shifts that compound." },
  moderate: { tone: "warning", label: "Moderate thesis", blurb: "Real shifts, but one is hand-wavy." },
  thin:     { tone: "error",   label: "Thin thesis",     blurb: "Mostly AI hype — verify the shift evidence." },
}

const CATEGORY_COLORS: Record<string, string> = {
  "tech-cost":       "#0891b2",
  "tech-capability": "#7c3aed",
  "regulatory":      "#dc2626",
  "behaviour":       "#16a34a",
  "distribution":    ACCENT,
  "funding":         "#f59e0b",
}

export function WhyNowView({ content }: SectionViewProps) {
  const c = content as WhyNowContent | null
  if (!c) return null
  const strength = STRENGTH_VISUAL[c.thesisStrength as Strength] ?? STRENGTH_VISUAL.moderate

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      {/* Hero: thesis + strength pill */}
      <div
        style={{
          background:   IV.card,
          border:       `1px solid ${IV.border}`,
          borderRadius: 14,
          padding:      "20px 22px",
          position:     "relative",
          overflow:     "hidden",
        }}
      >
        <div
          style={{
            position:      "absolute",
            top:           -30,
            right:         -30,
            width:         110,
            height:        110,
            borderRadius:  "50%",
            background:    "radial-gradient(circle, rgba(255,122,0,0.12), transparent 70%)",
            pointerEvents: "none",
          }}
        />
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 10, position: "relative" }}>
          <Sparkles size={14} style={{ color: ACCENT }} />
          <Eyebrow color={ACCENT}>Why this — why now</Eyebrow>
          <span style={{ marginLeft: "auto" }}>
            <StatusPill tone={strength.tone} size="md">
              {strength.label}
            </StatusPill>
          </span>
        </div>
        <Paragraph>{c.thesis}</Paragraph>
        <p style={{ marginTop: 8, fontSize: 11.5, color: IV.muted, lineHeight: 1.5, position: "relative" }}>
          {strength.blurb}
        </p>
      </div>

      {/* Enabling shifts — timeline */}
      {c.enablingShifts.length > 0 && (
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 12 }}>
            <Calendar size={13} style={{ color: ACCENT }} />
            <Eyebrow>Enabling shifts · {c.enablingShifts.length}</Eyebrow>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 10, position: "relative" }}>
            {/* Vertical timeline line */}
            <div
              style={{
                position:     "absolute",
                left:         14,
                top:          12,
                bottom:       12,
                width:        2,
                background:   IV.border,
              }}
            />
            {c.enablingShifts.map((shift, idx) => {
              const catColor = CATEGORY_COLORS[shift.category] ?? IV.muted
              return (
                <div
                  key={idx}
                  style={{
                    display:    "flex",
                    gap:        16,
                    alignItems: "flex-start",
                    position:   "relative",
                  }}
                >
                  {/* Timeline dot */}
                  <div
                    style={{
                      width:        30,
                      height:       30,
                      borderRadius: "50%",
                      background:   `${catColor}18`,
                      border:       `2px solid ${catColor}`,
                      flexShrink:   0,
                      display:      "flex",
                      alignItems:   "center",
                      justifyContent: "center",
                      position:     "relative",
                      zIndex:       1,
                      boxShadow:    `0 0 0 4px ${IV.bg}`,
                    }}
                  >
                    <div
                      style={{
                        width:        8,
                        height:       8,
                        borderRadius: "50%",
                        background:   catColor,
                      }}
                    />
                  </div>

                  {/* Content card */}
                  <div
                    style={{
                      flex:         1,
                      minWidth:     0,
                      padding:      "12px 14px",
                      background:   IV.card,
                      border:       `1px solid ${IV.border}`,
                      borderRadius: 10,
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 10, marginBottom: 6, flexWrap: "wrap" }}>
                      <div style={{ fontSize: 13, fontWeight: 700, color: IV.text, lineHeight: 1.5 }}>
                        {shift.shift}
                      </div>
                      <div style={{ display: "flex", gap: 6, flexShrink: 0 }}>
                        <span
                          style={{
                            fontSize:     10,
                            fontWeight:   700,
                            color:        catColor,
                            padding:      "2px 8px",
                            borderRadius: 99,
                            background:   `${catColor}12`,
                            border:       `1px solid ${catColor}30`,
                            textTransform:"uppercase",
                            letterSpacing:"0.04em",
                          }}
                        >
                          {shift.category.replace(/-/g, " ")}
                        </span>
                        <span
                          style={{
                            fontSize:           10,
                            fontWeight:         700,
                            color:              IV.muted,
                            fontFamily:         "'SF Mono', 'Fira Code', Menlo, monospace",
                            padding:            "2px 8px",
                            borderRadius:       99,
                            background:         IV.bg,
                            border:             `1px solid ${IV.border}`,
                            fontVariantNumeric: "tabular-nums",
                          }}
                        >
                          {shift.approxDate}
                        </span>
                      </div>
                    </div>
                    {shift.unlocks && (
                      <div style={{ fontSize: 12, color: IV.sub, marginTop: 4, lineHeight: 1.6 }}>
                        <span style={{ fontWeight: 600, color: IV.text, marginRight: 6 }}>Unlocks:</span>
                        {shift.unlocks}
                      </div>
                    )}
                    {shift.evidence && (
                      <div style={{ fontSize: 11, color: IV.muted, marginTop: 6, lineHeight: 1.5, fontStyle: "italic" }}>
                        {shift.evidence.startsWith("http") ? (
                          <a
                            href={shift.evidence}
                            target="_blank"
                            rel="noreferrer noopener"
                            style={{ color: ACCENT, textDecoration: "none", fontWeight: 600 }}
                          >
                            {shift.evidence}
                          </a>
                        ) : (
                          shift.evidence
                        )}
                      </div>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      )}

      {/* Counterfactual pair */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: 12 }}>
        <Callout tone="success" title="Why not earlier (counterfactual)" icon={TrendingUp}>
          {c.whyNotEarlier}
        </Callout>
        <Callout tone="warning" title="Why harder later (the closing window)" icon={TrendingDown}>
          {c.whyHarderLater}
        </Callout>
      </div>

      {/* Already happening risk */}
      {c.alreadyHappeningRisk && (
        <Callout
          tone="error"
          title="Already-happening risk — how much of 'now' is already taken"
          icon={AlertTriangle}
        >
          {c.alreadyHappeningRisk}
        </Callout>
      )}
    </div>
  )
}
