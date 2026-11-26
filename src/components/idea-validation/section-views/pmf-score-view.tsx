"use client"

/**
 * PMF Score view — composite ring hero + sub-dimension bars + raisers.
 * ───────────────────────────────────────────────────────────────────────────
 * Hero shows the 0-100 composite as a large RingScore with band label.
 * 5 sub-dimensions render as labeled horizontal bars (visual data viz —
 * scannable in <2 seconds). Weakest + strongest pillars get callout
 * treatment. Each sub-dimension's raisers expand into action items.
 */

import { useState } from "react"
import {
  Sparkles, ChevronDown, AlertCircle, Star, Target, Users, UserCheck, Lightbulb,
} from "lucide-react"
import type { PmfScoreContent } from "@/lib/idea-validation/sections/pmf-score"
import type { SectionViewProps } from "./registry"
import {
  ACCENT, IV, Eyebrow, RingScore, PercentBar, StatusPill, Callout, Paragraph,
} from "./primitives"

type Band = "strong" | "moderate" | "weak" | "concerning"

const BAND_VISUAL: Record<Band, { tone: "success" | "warning" | "error"; label: string; blurb: string }> = {
  strong:     { tone: "success", label: "Strong PMF posture",   blurb: "≥75 composite — your problem, persona, and edge align." },
  moderate:   { tone: "warning", label: "Moderate PMF posture", blurb: "50-74 composite — solid pillars, one or two soft spots." },
  weak:       { tone: "warning", label: "Weak PMF posture",     blurb: "25-49 composite — multiple pillars need attention before scaling." },
  concerning: { tone: "error",   label: "Concerning PMF",       blurb: "<25 composite — foundational issues across most pillars." },
}

interface DimMeta {
  key: keyof Pick<PmfScoreContent, "problemClarity" | "marketPull" | "personaSpecificity" | "founderFit" | "solutionDifferentiation">
  label: string
  icon: React.ComponentType<{ size?: number; style?: React.CSSProperties }>
}

const DIMS: DimMeta[] = [
  { key: "problemClarity",          label: "Problem clarity",          icon: Target     },
  { key: "marketPull",              label: "Market pull",              icon: Sparkles   },
  { key: "personaSpecificity",      label: "Persona specificity",      icon: Users      },
  { key: "founderFit",              label: "Founder fit",              icon: UserCheck  },
  { key: "solutionDifferentiation", label: "Solution differentiation", icon: Lightbulb  },
]

export function PmfScoreView({ content }: SectionViewProps) {
  const c = content as PmfScoreContent | null
  if (!c) return null
  const band = BAND_VISUAL[c.compositeBand as Band] ?? BAND_VISUAL.moderate

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
      {/* Composite hero */}
      <div
        style={{
          background:   IV.card,
          border:       `1px solid ${IV.border}`,
          borderRadius: 16,
          padding:      "22px 24px",
          display:      "flex",
          alignItems:   "center",
          gap:          24,
          position:     "relative",
          overflow:     "hidden",
          boxShadow:    "0 1px 3px rgba(0,0,0,0.06), inset 0 1px 0 rgba(255,255,255,0.04)",
        }}
      >
        <div
          style={{
            position:      "absolute",
            top:           -40,
            right:         -40,
            width:         150,
            height:        150,
            borderRadius:  "50%",
            background:    `radial-gradient(circle, rgba(255,122,0,0.12), transparent 70%)`,
            pointerEvents: "none",
          }}
        />
        <RingScore score={c.compositeScore} max={100} size={108} color={ACCENT} label="PMF" big />
        <div style={{ flex: 1, minWidth: 0, position: "relative" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 10, flexWrap: "wrap" }}>
            <Eyebrow color={ACCENT}>Composite PMF score</Eyebrow>
            <StatusPill tone={band.tone} size="md">{band.label}</StatusPill>
          </div>
          <p style={{ fontSize: 13, color: IV.text, margin: 0, lineHeight: 1.65, fontWeight: 500 }}>
            {band.blurb}
          </p>
          {c.weighting && (
            <p style={{ fontSize: 11.5, color: IV.muted, margin: "8px 0 0", lineHeight: 1.55, fontStyle: "italic" }}>
              <span style={{ fontWeight: 700, color: IV.sub, marginRight: 6, fontStyle: "normal" }}>Weighting:</span>
              {c.weighting}
            </p>
          )}
        </div>
      </div>

      {/* Sub-dimension bars — visual data viz */}
      <div
        style={{
          background:   IV.card,
          border:       `1px solid ${IV.border}`,
          borderRadius: 16,
          padding:      "20px 22px",
          boxShadow:    "0 1px 3px rgba(0,0,0,0.06), inset 0 1px 0 rgba(255,255,255,0.04)",
        }}
      >
        <Eyebrow style={{ marginBottom: 14 }}>Sub-dimension breakdown</Eyebrow>
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          {DIMS.map((meta) => (
            <DimensionRow key={meta.key} meta={meta} dim={c[meta.key]} />
          ))}
        </div>
      </div>

      {/* Weakest + strongest callouts */}
      {(c.weakestLink || c.strongestPillar) && (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: 12 }}>
          {c.weakestLink && (
            <Callout tone="error" title="Weakest link — fix this first" icon={AlertCircle}>
              {c.weakestLink}
            </Callout>
          )}
          {c.strongestPillar && (
            <Callout tone="success" title="Strongest pillar — lead with this" icon={Star}>
              {c.strongestPillar}
            </Callout>
          )}
        </div>
      )}

      {/* Overall takeaway */}
      {c.takeaway && (
        <div
          style={{
            background:   IV.card,
            border:       `1px solid ${IV.border}`,
            borderRadius: 12,
            padding:      "14px 18px",
            boxShadow:    "0 1px 3px rgba(0,0,0,0.06)",
          }}
        >
          <Eyebrow color={ACCENT} style={{ marginBottom: 8 }}>Overall takeaway</Eyebrow>
          <Paragraph>{c.takeaway}</Paragraph>
        </div>
      )}
    </div>
  )
}

function DimensionRow({
  meta,
  dim,
}: {
  meta: DimMeta
  dim: PmfScoreContent["problemClarity"]
}) {
  const [open, setOpen] = useState(false)
  const Icon = meta.icon
  const barColor =
    dim.score >= 75 ? IV.success
    : dim.score >= 50 ? ACCENT
    : dim.score >= 25 ? IV.warning
    : IV.error
  const hasRaisers = dim.raisers && dim.raisers.length > 0

  return (
    <div>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        style={{
          width:          "100%",
          background:     "transparent",
          border:         "none",
          padding:        0,
          cursor:         "pointer",
          textAlign:      "left",
          fontFamily:     "inherit",
          display:        "flex",
          flexDirection:  "column",
          gap:            6,
        }}
      >
        <div
          style={{
            display:        "flex",
            alignItems:     "center",
            justifyContent: "space-between",
            gap:            10,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
            <div
              style={{
                width:          26,
                height:         26,
                borderRadius:   7,
                background:     "rgba(255,122,0,0.10)",
                display:        "flex",
                alignItems:     "center",
                justifyContent: "center",
                flexShrink:     0,
              }}
            >
              <Icon size={12} style={{ color: ACCENT }} />
            </div>
            <span style={{ fontSize: 13, fontWeight: 700, color: IV.text }}>{meta.label}</span>
            {hasRaisers && (
              <ChevronDown
                size={11}
                style={{
                  color:      IV.muted,
                  transform:  open ? "rotate(180deg)" : "none",
                  transition: "transform 0.15s",
                }}
              />
            )}
          </div>
          <span
            style={{
              fontSize:           15,
              fontWeight:         800,
              color:              barColor,
              letterSpacing:      "-0.02em",
              fontVariantNumeric: "tabular-nums",
            }}
          >
            {dim.score}
            <span style={{ fontSize: 10, color: IV.muted, fontWeight: 600, marginLeft: 2 }}>/100</span>
          </span>
        </div>
        <PercentBar value={dim.score} max={100} color={barColor} />
        {dim.reasoning && (
          <p style={{ fontSize: 12, color: IV.sub, margin: "4px 0 0", lineHeight: 1.6 }}>
            {dim.reasoning}
          </p>
        )}
      </button>
      {open && hasRaisers && (
        <div
          style={{
            marginTop:    10,
            padding:      "10px 14px",
            background:   IV.bg,
            border:       `1px solid ${IV.border}`,
            borderRadius: 8,
          }}
        >
          <Eyebrow style={{ marginBottom: 6 }}>Raisers · what would push this score up</Eyebrow>
          <ul style={{ margin: 0, padding: 0, listStyle: "none", display: "flex", flexDirection: "column", gap: 5 }}>
            {dim.raisers.map((r, idx) => (
              <li
                key={idx}
                style={{
                  fontSize:   12,
                  color:      IV.text,
                  lineHeight: 1.6,
                  paddingLeft: 14,
                  position:   "relative",
                }}
              >
                <span style={{ position: "absolute", left: 0, top: 8, width: 6, height: 1, background: ACCENT }} />
                {r}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}
