"use client"

/**
 * Business Model Canvas view — 9-cell Osterwalder grid (accent-only).
 * ───────────────────────────────────────────────────────────────────────────
 * Restraint: drop the 9 cell colors. The Value Propositions cell gets a
 * subtle accent treatment (it's the center / hero of the canvas); every
 * other cell uses the same neutral surface + icon-only differentiation.
 *
 * Canonical Osterwalder layout (responsive collapse on narrow screens).
 */

import {
  Users, Zap, Sparkles, Heart, Target, Server, Activity, Handshake, DollarSign, AlertTriangle,
} from "lucide-react"
import type { BusinessModelCanvasContent } from "@/lib/idea-validation/sections/business-model-canvas"
import type { SectionViewProps } from "./registry"
import { ACCENT, IV, Eyebrow, Callout, Paragraph } from "./primitives"

type BmcElement = BusinessModelCanvasContent["customerSegments"]

const CELLS = [
  { key: "keyPartners",          label: "Key Partners",       icon: Handshake },
  { key: "keyActivities",        label: "Key Activities",     icon: Activity  },
  { key: "valuePropositions",    label: "Value Propositions", icon: Sparkles,  primary: true },
  { key: "customerRelationships",label: "Customer Relations", icon: Heart     },
  { key: "customerSegments",     label: "Customer Segments",  icon: Users     },
  { key: "keyResources",         label: "Key Resources",      icon: Server    },
  { key: "channels",             label: "Channels",           icon: Target    },
  { key: "costStructure",        label: "Cost Structure",     icon: Zap       },
  { key: "revenueStreams",       label: "Revenue Streams",    icon: DollarSign},
] as const

export function BusinessModelCanvasView({ content }: SectionViewProps) {
  const c = content as BusinessModelCanvasContent | null
  if (!c) return null

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <div
        style={{
          display:             "grid",
          gridTemplateColumns: "repeat(5, minmax(0, 1fr))",
          gridTemplateRows:    "repeat(3, auto)",
          gap:                 8,
        }}
        className="iv-bmc-grid"
      >
        <Cell cell={CELLS[0]} content={c.keyPartners} gridArea="1 / 1 / 3 / 2" />
        <Cell cell={CELLS[1]} content={c.keyActivities} gridArea="1 / 2 / 2 / 3" />
        <Cell cell={CELLS[2]} content={c.valuePropositions} gridArea="1 / 3 / 3 / 4" />
        <Cell cell={CELLS[3]} content={c.customerRelationships} gridArea="1 / 4 / 2 / 5" />
        <Cell cell={CELLS[4]} content={c.customerSegments} gridArea="1 / 5 / 3 / 6" />
        <Cell cell={CELLS[5]} content={c.keyResources} gridArea="2 / 2 / 3 / 3" />
        <Cell cell={CELLS[6]} content={c.channels} gridArea="2 / 4 / 3 / 5" />
        <Cell cell={CELLS[7]} content={c.costStructure} gridArea="3 / 1 / 4 / 4" />
        <Cell cell={CELLS[8]} content={c.revenueStreams} gridArea="3 / 4 / 4 / 6" />
      </div>

      {c.bmcNarrative && (
        <Callout tone="accent" title="Business model narrative" icon={Sparkles}>
          {c.bmcNarrative}
        </Callout>
      )}

      {c.riskyAssumption && (
        <Callout tone="error" title="The single riskiest assumption — test this first" icon={AlertTriangle}>
          <Paragraph>{c.riskyAssumption}</Paragraph>
        </Callout>
      )}

      <style>{`
        @media (max-width: 880px) {
          .iv-bmc-grid {
            grid-template-columns: repeat(2, 1fr) !important;
            grid-template-rows: none !important;
          }
          .iv-bmc-grid > * { grid-area: auto !important; }
        }
        @media (max-width: 540px) {
          .iv-bmc-grid {
            grid-template-columns: 1fr !important;
          }
        }
      `}</style>
    </div>
  )
}

function Cell({
  cell,
  content,
  gridArea,
}: {
  cell: (typeof CELLS)[number]
  content: BmcElement
  gridArea: string
}) {
  const Icon = cell.icon
  const primary = (cell as { primary?: boolean }).primary === true
  return (
    <div
      style={{
        gridArea,
        background:   primary ? "rgba(255,122,0,0.04)" : IV.card,
        border:       `1px solid ${primary ? "rgba(255,122,0,0.30)" : IV.border}`,
        borderRadius: 12,
        padding:      "12px 14px",
        minHeight:    120,
        display:      "flex",
        flexDirection:"column",
        gap:          8,
        boxShadow:    "0 1px 3px rgba(0,0,0,0.06), inset 0 1px 0 rgba(255,255,255,0.04)",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
        <Icon size={11} style={{ color: primary ? ACCENT : IV.muted }} />
        <div
          style={{
            fontSize:      9.5,
            fontWeight:    800,
            color:         primary ? ACCENT : IV.muted,
            letterSpacing: "0.06em",
            textTransform: "uppercase",
          }}
        >
          {cell.label}
        </div>
      </div>
      {content.narrative && (
        <div style={{ fontSize: 12, fontWeight: 600, color: IV.text, lineHeight: 1.5 }}>
          {content.narrative}
        </div>
      )}
      {content.items && content.items.length > 0 && (
        <ul style={{ margin: 0, padding: 0, listStyle: "none", display: "flex", flexDirection: "column", gap: 4 }}>
          {content.items.slice(0, 5).map((b: string, idx: number) => (
            <li
              key={idx}
              style={{
                fontSize:   11,
                color:      IV.sub,
                lineHeight: 1.5,
                paddingLeft: 8,
                position:   "relative",
              }}
            >
              <span style={{ position: "absolute", left: 0, top: 8, width: 3, height: 3, borderRadius: "50%", background: primary ? ACCENT : IV.muted }} />
              {b}
            </li>
          ))}
        </ul>
      )}
      {content.source && (
        <div style={{ fontSize: 9.5, color: IV.muted, marginTop: "auto", fontStyle: "italic", opacity: 0.75 }}>
          {content.source}
        </div>
      )}
    </div>
  )
}
