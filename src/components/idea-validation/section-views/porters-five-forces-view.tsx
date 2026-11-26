"use client"

/**
 * Porter's Five Forces view — radar centerpiece + expandable force panels.
 * ───────────────────────────────────────────────────────────────────────────
 * Restraint principle: ONE accent color (brand orange) anywhere we need
 * "the data". The 5 forces differentiate by icon + label, not by hue. The
 * SVG radar chart is the hero — single look-at gives the whole picture.
 * Below: 5 force cards in a clean grid with score bars + reasoning.
 */

import { Users, Truck, ShoppingBag, Repeat, UserPlus, Compass } from "lucide-react"
import type { PortersFiveForcesContent } from "@/lib/idea-validation/sections/porters-five-forces"
import type { SectionViewProps } from "./registry"
import {
  ACCENT, IV, Eyebrow, RingScore, PercentBar, StatusPill, Callout, ChipList, RadarChart,
} from "./primitives"

type Industry = "attractive" | "mixed" | "hostile"

const INDUSTRY_VISUAL: Record<Industry, { tone: "success" | "warning" | "error"; label: string; blurb: string }> = {
  attractive: { tone: "success", label: "Attractive industry", blurb: "Composite ≤ 4 — favourable structural forces." },
  mixed:      { tone: "warning", label: "Mixed industry",      blurb: "Composite 5-6 — some forces in your favour, some not." },
  hostile:    { tone: "error",   label: "Hostile industry",    blurb: "Composite ≥ 7 — structural headwinds dominate." },
}

interface ForceMeta {
  key: keyof Pick<PortersFiveForcesContent, "rivalry" | "supplierPower" | "buyerPower" | "substituteThreat" | "newEntrantThreat">
  label: string
  shortLabel: string
  icon: React.ComponentType<{ size?: number; style?: React.CSSProperties }>
  blurb: string
}

const FORCES: ForceMeta[] = [
  { key: "rivalry",          label: "Competitive rivalry",   shortLabel: "Rivalry",     icon: Users,       blurb: "How crowded the field is + how aggressively they compete" },
  { key: "supplierPower",    label: "Supplier power",        shortLabel: "Suppliers",   icon: Truck,       blurb: "Can your vendors squeeze margins or quality?" },
  { key: "buyerPower",       label: "Buyer power",           shortLabel: "Buyers",      icon: ShoppingBag, blurb: "Can customers force you to lower prices?" },
  { key: "substituteThreat", label: "Threat of substitutes", shortLabel: "Substitutes", icon: Repeat,      blurb: "What else solves the same job — including spreadsheets + AI?" },
  { key: "newEntrantThreat", label: "Threat of new entrants",shortLabel: "New entrants",icon: UserPlus,    blurb: "How easy is it for a new player to copy you?" },
]

function scoreColor(score: number): string {
  // Restraint: only true bad-news scores get the danger tint. Everything
  // else stays accent or neutral.
  if (score >= 8) return IV.error
  if (score >= 6) return IV.warning
  return ACCENT
}

export function PortersFiveForcesView({ content }: SectionViewProps) {
  const c = content as PortersFiveForcesContent | null
  if (!c) return null
  const industry = INDUSTRY_VISUAL[c.industryRead as Industry] ?? INDUSTRY_VISUAL.mixed

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
      {/* Radar + composite — visual hero */}
      <div
        style={{
          background:   IV.card,
          border:       `1px solid ${IV.border}`,
          borderRadius: 16,
          padding:      "20px 24px",
          boxShadow:    "0 1px 3px rgba(0,0,0,0.06), inset 0 1px 0 rgba(255,255,255,0.04)",
          display:      "grid",
          gridTemplateColumns: "minmax(0, 1fr) auto",
          gap:          24,
          alignItems:   "center",
        }}
      >
        {/* Composite + industry read */}
        <div style={{ minWidth: 0 }}>
          <Eyebrow color={ACCENT}>Industry attractiveness</Eyebrow>
          <div style={{ display: "flex", alignItems: "center", gap: 14, marginTop: 10 }}>
            <RingScore score={c.compositeScore} max={10} size={88} color={ACCENT} label="Composite" big />
            <div style={{ minWidth: 0 }}>
              <div style={{ marginBottom: 8 }}>
                <StatusPill tone={industry.tone} size="md">{industry.label}</StatusPill>
              </div>
              <p
                style={{
                  margin:     0,
                  fontSize:   12.5,
                  color:      IV.sub,
                  lineHeight: 1.6,
                  maxWidth:   320,
                }}
              >
                {industry.blurb}
              </p>
            </div>
          </div>
        </div>

        {/* Radar */}
        <div className="iv-porter-radar">
          <RadarChart
            axes={FORCES.map((f) => ({
              label: f.shortLabel,
              score: (c[f.key] as { score: number }).score,
            }))}
            max={10}
            size={300}
            color={ACCENT}
          />
        </div>
      </div>

      {/* Force panels — clean grid, accent-only */}
      <div>
        <Eyebrow style={{ marginBottom: 12 }}>Force breakdown</Eyebrow>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))", gap: 12 }}>
          {FORCES.map((meta) => (
            <ForcePanel key={meta.key} meta={meta} force={c[meta.key]} />
          ))}
        </div>
      </div>

      {/* Takeaway */}
      {c.takeaway && (
        <Callout tone="accent" title="Strategic takeaway for this founder + this idea" icon={Compass}>
          {c.takeaway}
        </Callout>
      )}

      <style>{`
        @media (max-width: 760px) {
          .iv-porter-radar > div { transform: scale(0.85); transform-origin: center; }
        }
      `}</style>
    </div>
  )
}

function ForcePanel({
  meta,
  force,
}: {
  meta: ForceMeta
  force: PortersFiveForcesContent["rivalry"]
}) {
  const Icon = meta.icon
  const fColor = scoreColor(force.score)
  return (
    <div
      style={{
        background:   IV.card,
        border:       `1px solid ${IV.border}`,
        borderRadius: 14,
        padding:      "14px 16px",
        display:      "flex",
        flexDirection:"column",
        gap:          10,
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
      {/* Header */}
      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
        <div
          style={{
            width:          32,
            height:         32,
            borderRadius:   9,
            background:     "rgba(255,122,0,0.10)",
            display:        "flex",
            alignItems:     "center",
            justifyContent: "center",
            flexShrink:     0,
          }}
        >
          <Icon size={14} style={{ color: ACCENT }} />
        </div>
        <div style={{ minWidth: 0, flex: 1 }}>
          <div style={{ fontSize: 13, fontWeight: 700, color: IV.text, lineHeight: 1.3 }}>
            {meta.label}
          </div>
          <div style={{ fontSize: 10.5, color: IV.muted, marginTop: 1, lineHeight: 1.4 }}>
            {meta.blurb}
          </div>
        </div>
        <span
          style={{
            fontSize:           20,
            fontWeight:         800,
            color:              fColor,
            letterSpacing:      "-0.02em",
            fontVariantNumeric: "tabular-nums",
            minWidth:           34,
            textAlign:          "right",
          }}
        >
          {force.score}
          <span style={{ fontSize: 11, color: IV.muted, fontWeight: 600, marginLeft: 1 }}>/10</span>
        </span>
      </div>

      <PercentBar value={force.score} max={10} color={fColor} />

      {/* Reasoning */}
      <div style={{ fontSize: 12.5, color: IV.text, lineHeight: 1.65 }}>
        {force.reasoning}
      </div>

      {/* Signals */}
      {force.signals.length > 0 && (
        <div>
          <Eyebrow style={{ marginBottom: 6 }}>Signals · {force.signals.length}</Eyebrow>
          <ChipList items={force.signals} />
        </div>
      )}

      {/* Founder lever */}
      {force.founderLever && (
        <div
          style={{
            padding:      "8px 12px",
            background:   "rgba(255,122,0,0.06)",
            border:       "1px solid rgba(255,122,0,0.20)",
            borderRadius: 8,
            fontSize:     12,
            color:        IV.text,
            lineHeight:   1.6,
          }}
        >
          <span
            style={{
              color:         ACCENT,
              fontWeight:    700,
              fontSize:      10,
              textTransform: "uppercase",
              letterSpacing: "0.06em",
              marginRight:   6,
            }}
          >
            Lever:
          </span>
          {force.founderLever}
        </div>
      )}
    </div>
  )
}
