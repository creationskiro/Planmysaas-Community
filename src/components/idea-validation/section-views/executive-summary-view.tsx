"use client"

/**
 * Executive Summary view — elevator pitch + 4-paragraph narrative + key
 * metrics row + diligence flags.
 * ───────────────────────────────────────────────────────────────────────────
 * This is the "give-to-investor" surface. Each paragraph stands as a card
 * with its purpose labeled (so a reader scanning section-by-section finds
 * what they need). Key metrics render as a horizontal stat row. Flags for
 * diligence land last as a callout — investor-mind questions the founder
 * should be ready for.
 */

import {
  Briefcase, Target, Sparkles, TrendingUp, AlertOctagon, MessageSquare,
  DollarSign, Users, Calendar, Megaphone,
} from "lucide-react"
import type { ExecutiveSummaryContent } from "@/lib/idea-validation/sections/executive-summary"
import type { SectionViewProps } from "./registry"
import { ACCENT, IV, Eyebrow, Callout, Paragraph } from "./primitives"

interface ParaMeta {
  key: keyof ExecutiveSummaryContent["narrative"]
  label: string
  icon: React.ComponentType<{ size?: number; style?: React.CSSProperties }>
}

const PARAS: ParaMeta[] = [
  { key: "problemAndMarket",       label: "Problem & market",            icon: Target    },
  { key: "productAndEdge",         label: "Product & edge",              icon: Sparkles  },
  { key: "economicsAndGoToMarket", label: "Economics & go-to-market",    icon: TrendingUp },
  { key: "risksAndNext",           label: "Risks & next experiments",    icon: AlertOctagon },
]

interface MetricMeta {
  key: keyof ExecutiveSummaryContent["keyMetrics"]
  label: string
  icon: React.ComponentType<{ size?: number; style?: React.CSSProperties }>
}

const METRICS: MetricMeta[] = [
  { key: "tam",            label: "TAM",             icon: Users    },
  { key: "sam",            label: "SAM",             icon: Users    },
  { key: "som",            label: "SOM",             icon: Users    },
  { key: "targetPrice",    label: "Target price",    icon: DollarSign },
  { key: "primaryChannel", label: "Primary channel", icon: Megaphone },
  { key: "timeline",       label: "Timeline",        icon: Calendar },
]

export function ExecutiveSummaryView({ content }: SectionViewProps) {
  const c = content as ExecutiveSummaryContent | null
  if (!c) return null

  const visibleMetrics = METRICS.filter((m) => c.keyMetrics[m.key] && String(c.keyMetrics[m.key]).trim().length > 0)

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      {/* Elevator pitch hero */}
      {c.elevatorPitch && (
        <div
          style={{
            background:   IV.card,
            border:       `1px solid ${IV.border}`,
            borderRadius: 16,
            padding:      "22px 26px",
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
              width:         140,
              height:        140,
              borderRadius:  "50%",
              background:    "radial-gradient(circle, rgba(255,122,0,0.10), transparent 70%)",
              pointerEvents: "none",
            }}
          />
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 12, position: "relative" }}>
            <Briefcase size={14} style={{ color: ACCENT }} />
            <Eyebrow color={ACCENT}>Elevator pitch</Eyebrow>
          </div>
          <div
            style={{
              fontSize:      20,
              fontWeight:    700,
              color:         IV.text,
              letterSpacing: "-0.02em",
              lineHeight:    1.45,
              position:      "relative",
            }}
          >
            {c.elevatorPitch}
          </div>
        </div>
      )}

      {/* Key metrics row — visual stat strip */}
      {visibleMetrics.length > 0 && (
        <div>
          <Eyebrow style={{ marginBottom: 10 }}>Key metrics</Eyebrow>
          <div
            style={{
              display:             "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))",
              gap:                 8,
            }}
          >
            {visibleMetrics.map((m) => {
              const Icon = m.icon
              const value = c.keyMetrics[m.key] as string
              return (
                <div
                  key={m.key}
                  style={{
                    padding:      "12px 14px",
                    background:   IV.card,
                    border:       `1px solid ${IV.border}`,
                    borderRadius: 10,
                    display:      "flex",
                    flexDirection:"column",
                    gap:          4,
                    boxShadow:    "0 1px 3px rgba(0,0,0,0.06)",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                    <Icon size={11} style={{ color: IV.muted }} />
                    <div
                      style={{
                        fontSize:      9.5,
                        fontWeight:    700,
                        color:         IV.muted,
                        textTransform: "uppercase",
                        letterSpacing: "0.06em",
                      }}
                    >
                      {m.label}
                    </div>
                  </div>
                  <div
                    style={{
                      fontSize:           14,
                      fontWeight:         700,
                      color:              IV.text,
                      letterSpacing:      "-0.01em",
                      lineHeight:         1.3,
                      fontVariantNumeric: "tabular-nums",
                    }}
                  >
                    {value}
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      )}

      {/* 4-paragraph narrative — each in its own card */}
      <div>
        <Eyebrow style={{ marginBottom: 10 }}>Investor-grade narrative</Eyebrow>
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {PARAS.map((p) => {
            const text = c.narrative[p.key]
            if (!text || text.trim().length === 0) return null
            return <NarrativeCard key={p.key} meta={p} text={text} />
          })}
        </div>
      </div>

      {/* Flags for diligence */}
      {c.flagsForDiligence.length > 0 && (
        <Callout
          tone="warning"
          title={`Flags for diligence · ${c.flagsForDiligence.length}`}
          icon={AlertOctagon}
        >
          <ul style={{ margin: "4px 0 0", paddingLeft: 18, display: "flex", flexDirection: "column", gap: 6 }}>
            {c.flagsForDiligence.map((f, idx) => (
              <li key={idx} style={{ fontSize: 12.5, lineHeight: 1.65 }}>{f}</li>
            ))}
          </ul>
        </Callout>
      )}

      {/* Ask line */}
      {c.askLine && (
        <Callout tone="accent" title="The ask" icon={MessageSquare}>
          <Paragraph>{c.askLine}</Paragraph>
        </Callout>
      )}
    </div>
  )
}

function NarrativeCard({
  meta,
  text,
}: {
  meta: ParaMeta
  text: string
}) {
  const Icon = meta.icon
  return (
    <div
      style={{
        background:   IV.card,
        border:       `1px solid ${IV.border}`,
        borderRadius: 12,
        padding:      "14px 18px",
        display:      "flex",
        gap:          14,
        boxShadow:    "0 1px 3px rgba(0,0,0,0.06), inset 0 1px 0 rgba(255,255,255,0.04)",
      }}
    >
      <div
        style={{
          width:          30,
          height:         30,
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
            fontSize:      10.5,
            fontWeight:    700,
            color:         ACCENT,
            textTransform: "uppercase",
            letterSpacing: "0.06em",
            marginBottom:  6,
          }}
        >
          {meta.label}
        </div>
        <Paragraph>{text}</Paragraph>
      </div>
    </div>
  )
}
