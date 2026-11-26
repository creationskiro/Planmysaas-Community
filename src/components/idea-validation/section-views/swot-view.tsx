"use client"

/**
 * SWOT view — 4-quadrant matrix with accent-only palette + weight bars.
 * ───────────────────────────────────────────────────────────────────────────
 * Restraint: drop the 4 different quadrant colors (success/warning/info/error)
 * and use a single brand accent. Quadrants differentiate by icon + position.
 * Each SWOT item shows a small weight indicator (minor/moderate/major) as
 * a thin bar below the text — visual without color noise.
 */

import { Shield, AlertTriangle, Compass, Target, Zap, AlertOctagon } from "lucide-react"
import type { SwotContent } from "@/lib/idea-validation/sections/swot"
import type { SectionViewProps } from "./registry"
import { ACCENT, IV, Eyebrow, StatusPill, Callout, Paragraph } from "./primitives"

type Weight = "minor" | "moderate" | "major"
type Position = "strong" | "balanced" | "stretched" | "fragile"

const POSITION_VISUAL: Record<Position, { tone: "success" | "warning" | "error"; label: string }> = {
  strong:    { tone: "success", label: "Strong position" },
  balanced:  { tone: "success", label: "Balanced" },
  stretched: { tone: "warning", label: "Stretched" },
  fragile:   { tone: "error",   label: "Fragile" },
}

const WEIGHT_PCT: Record<Weight, number> = {
  minor:    33,
  moderate: 66,
  major:    100,
}

export function SwotView({ content }: SectionViewProps) {
  const c = content as SwotContent | null
  if (!c) return null
  const position = POSITION_VISUAL[c.swotPosition as Position] ?? POSITION_VISUAL.balanced

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      {/* Strategic narrative + position hero */}
      {c.strategicNarrative && (
        <div
          style={{
            background:   IV.card,
            border:       `1px solid ${IV.border}`,
            borderRadius: 16,
            padding:      "18px 22px",
            position:     "relative",
            overflow:     "hidden",
            boxShadow:    "0 1px 3px rgba(0,0,0,0.06), inset 0 1px 0 rgba(255,255,255,0.04)",
          }}
        >
          <div
            style={{
              position:      "absolute",
              top:           -30,
              right:         -30,
              width:         100,
              height:        100,
              borderRadius:  "50%",
              background:    `radial-gradient(circle, rgba(255,122,0,0.12), transparent 70%)`,
              pointerEvents: "none",
            }}
          />
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, marginBottom: 10, position: "relative" }}>
            <Eyebrow color={ACCENT}>Strategic position</Eyebrow>
            <StatusPill tone={position.tone} size="md">{position.label}</StatusPill>
          </div>
          <Paragraph>{c.strategicNarrative}</Paragraph>
        </div>
      )}

      {/* 4-quadrant grid */}
      <div
        style={{
          display:             "grid",
          gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
          gap:                 10,
        }}
        className="iv-swot-grid"
      >
        <Quadrant title="Strengths"      subtitle="Internal · what you have" icon={Shield}        items={c.strengths} />
        <Quadrant title="Weaknesses"     subtitle="Internal · what you lack" icon={AlertTriangle} items={c.weaknesses} />
        <Quadrant title="Opportunities"  subtitle="External · where to play" icon={Compass}       items={c.opportunities} />
        <Quadrant title="Threats"        subtitle="External · what to watch" icon={AlertOctagon}  items={c.threats} />
      </div>

      {/* TOWS crosses */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: 12 }}>
        <Callout tone="accent" title="Leverage move · Strengths × Opportunities" icon={Zap}>
          {c.leverageMove}
        </Callout>
        <Callout tone="neutral" title="Mitigate first · Weaknesses × Threats" icon={Target}>
          {c.mitigateFirst}
        </Callout>
      </div>

      <style>{`
        @media (max-width: 640px) {
          .iv-swot-grid { grid-template-columns: 1fr !important; }
        }
      `}</style>
    </div>
  )
}

function Quadrant({
  title,
  subtitle,
  icon: Icon,
  items,
}: {
  title: string
  subtitle: string
  icon: React.ComponentType<{ size?: number; style?: React.CSSProperties }>
  items: SwotContent["strengths"]
}) {
  return (
    <div
      style={{
        background:   IV.card,
        border:       `1px solid ${IV.border}`,
        borderRadius: 14,
        padding:      "16px 18px",
        minHeight:    150,
        display:      "flex",
        flexDirection:"column",
        gap:          12,
        boxShadow:    "0 1px 3px rgba(0,0,0,0.06), inset 0 1px 0 rgba(255,255,255,0.04)",
        transition:   "border-color 0.2s ease, transform 0.2s ease",
      }}
      onMouseEnter={(e) => {
        e.currentTarget.style.borderColor = `${ACCENT}30`
      }}
      onMouseLeave={(e) => {
        e.currentTarget.style.borderColor = IV.border
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
        <div
          style={{
            width:          28,
            height:         28,
            borderRadius:   8,
            background:     "rgba(255,122,0,0.10)",
            display:        "flex",
            alignItems:     "center",
            justifyContent: "center",
            flexShrink:     0,
          }}
        >
          <Icon size={13} style={{ color: ACCENT }} />
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div
            style={{
              fontSize:      13,
              fontWeight:    700,
              color:         IV.text,
              letterSpacing: "-0.01em",
              lineHeight:    1.3,
            }}
          >
            {title}
          </div>
          <div style={{ fontSize: 10.5, color: IV.muted, marginTop: 1 }}>{subtitle}</div>
        </div>
        <span
          style={{
            fontSize:           11,
            fontWeight:         700,
            color:              IV.muted,
            fontVariantNumeric: "tabular-nums",
          }}
        >
          {items.length}
        </span>
      </div>
      {items.length === 0 ? (
        <p style={{ fontSize: 11.5, color: IV.muted, margin: 0, lineHeight: 1.5, fontStyle: "italic" }}>
          (none noted)
        </p>
      ) : (
        <ul style={{ margin: 0, padding: 0, listStyle: "none", display: "flex", flexDirection: "column", gap: 10 }}>
          {items.map((it, idx) => (
            <li key={idx}>
              <div style={{ fontSize: 12.5, color: IV.text, lineHeight: 1.55, fontWeight: 600 }}>{it.headline}</div>
              {it.detail && (
                <div style={{ fontSize: 11.5, color: IV.sub, lineHeight: 1.55, marginTop: 3 }}>
                  {it.detail}
                </div>
              )}
              {/* Weight bar — no color noise, just length tells the story */}
              <div
                style={{
                  marginTop:    6,
                  height:       3,
                  background:   IV.bg,
                  borderRadius: 99,
                  overflow:     "hidden",
                }}
              >
                <div
                  style={{
                    height:     "100%",
                    width:      `${WEIGHT_PCT[it.weight as Weight] ?? 50}%`,
                    background: ACCENT,
                    opacity:    it.weight === "minor" ? 0.35 : it.weight === "moderate" ? 0.6 : 1,
                  }}
                />
              </div>
              {it.source && (
                <div style={{ fontSize: 10.5, color: IV.muted, marginTop: 4, fontStyle: "italic" }}>
                  {it.source}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
