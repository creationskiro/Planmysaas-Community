"use client"

/**
 * Demand Signals view — quantified market pull evidence.
 * ───────────────────────────────────────────────────────────────────────────
 * Shows the AI's signals as a structured grid (source · metric · trend ·
 * strength) plus the composite read, the narrative, and an honest
 * "missing demand" callout. Where demand is shopping today links into
 * the distribution-channels section.
 */

import { TrendingUp, TrendingDown, Minus, ShoppingCart, AlertCircle, Zap } from "lucide-react"
import type { DemandSignalsContent } from "@/lib/idea-validation/sections/demand-signals"
import type { SectionViewProps } from "./registry"
import { SourceChip } from "./shared"

const ACCENT = "#FF7A00"

const TREND_VISUAL = {
  growing:    { Icon: TrendingUp,   color: "#16a34a" },
  flat:       { Icon: Minus,        color: "#94a3b8" },
  declining:  { Icon: TrendingDown, color: "#dc2626" },
}

const STRENGTH_VISUAL = {
  strong:   { color: "#16a34a", bg: "rgba(22,163,74,0.10)" },
  moderate: { color: "#f59e0b", bg: "rgba(245,158,11,0.10)" },
  weak:     { color: "#94a3b8", bg: "rgba(148,163,184,0.10)" },
}

const COMPOSITE_VISUAL = {
  pulling:  { color: "#16a34a", bg: "rgba(22,163,74,0.10)",  label: "Pulling",  blurb: "Strong cross-category demand. The market is already moving." },
  stirring: { color: "#f59e0b", bg: "rgba(245,158,11,0.10)", label: "Stirring", blurb: "Some signals but uneven. Demand exists in pockets." },
  absent:   { color: "#dc2626", bg: "rgba(220,38,38,0.10)",  label: "Absent",   blurb: "Mostly hand-waving. Market hasn't shown up yet." },
}

export function DemandSignalsView({ content }: SectionViewProps) {
  const c = content as DemandSignalsContent | null
  if (!c) return null
  const composite = COMPOSITE_VISUAL[c.composite]

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      {/* Composite headline */}
      <div
        style={{
          padding: "14px 18px",
          background: composite.bg,
          border: `1px solid ${composite.color}33`,
          borderRadius: 12,
          display: "flex",
          alignItems: "center",
          gap: 14,
        }}
      >
        <Zap size={18} style={{ color: composite.color, flexShrink: 0 }} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div
            style={{
              fontSize: 11,
              fontWeight: 700,
              color: composite.color,
              textTransform: "uppercase",
              letterSpacing: "0.06em",
              marginBottom: 2,
            }}
          >
            Composite read
          </div>
          <div
            style={{
              fontSize: 18,
              fontWeight: 800,
              color: "var(--fg)",
              letterSpacing: "-0.01em",
              marginBottom: 4,
            }}
          >
            {composite.label}
          </div>
          <p style={{ fontSize: 12.5, color: "var(--muted-fg)", margin: 0, lineHeight: 1.55 }}>
            {composite.blurb}
          </p>
        </div>
      </div>

      {/* Narrative */}
      {c.narrative && c.narrative.trim().length > 0 && (
        <div
          style={{
            padding: "12px 16px",
            background: "var(--card)",
            border: "1px solid var(--border)",
            borderRadius: 10,
          }}
        >
          <div style={dimLabel}>The story</div>
          <p style={{ fontSize: 13.5, color: "var(--fg)", margin: "6px 0 0", lineHeight: 1.65 }}>
            {c.narrative}
          </p>
        </div>
      )}

      {/* Signal grid */}
      {c.signals.length > 0 && (
        <div>
          <div style={dimLabel}>Quantified signals ({c.signals.length})</div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: 10, marginTop: 8 }}>
            {c.signals.map((s, idx) => (
              <SignalCard key={idx} signal={s} />
            ))}
          </div>
        </div>
      )}

      {/* Where demand shops */}
      {c.whereDemandShops.length > 0 && (
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
            <ShoppingCart size={13} style={{ color: ACCENT }} />
            <span style={dimLabel}>Where this demand shops today</span>
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            {c.whereDemandShops.map((w, idx) => (
              <span
                key={idx}
                style={{
                  padding: "6px 12px",
                  background: "var(--bg)",
                  border: "1px solid var(--border)",
                  borderRadius: 99,
                  fontSize: 12,
                  color: "var(--fg)",
                  fontWeight: 500,
                }}
              >
                {w}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Missing demand — honest gap */}
      {c.missingDemand && c.missingDemand.trim().length > 0 && (
        <div
          style={{
            padding: "12px 16px",
            background: "rgba(148,163,184,0.06)",
            border: "1px solid rgba(148,163,184,0.25)",
            borderRadius: 10,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
            <AlertCircle size={13} style={{ color: "#94a3b8" }} />
            <span style={{ ...dimLabel, color: "#64748b" }}>Missing demand (honest gap)</span>
          </div>
          <p style={{ fontSize: 12.5, color: "var(--fg)", margin: 0, lineHeight: 1.6 }}>
            {c.missingDemand}
          </p>
        </div>
      )}
    </div>
  )
}

function SignalCard({ signal }: { signal: DemandSignalsContent["signals"][number] }) {
  const trend = TREND_VISUAL[signal.trend]
  const TIcon = trend.Icon
  const strength = STRENGTH_VISUAL[signal.strength]

  // Detect HN / Reddit URLs and surface them with a tighter link affordance.
  const url = signal.evidence && /^https?:\/\//.test(signal.evidence) ? signal.evidence : null

  return (
    <div
      style={{
        padding: "12px 14px",
        background: "var(--card)",
        border: "1px solid var(--border)",
        borderRadius: 10,
        display: "flex",
        flexDirection: "column",
        gap: 8,
      }}
    >
      <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 10 }}>
        <span style={{ fontSize: 12.5, fontWeight: 700, color: "var(--fg)", lineHeight: 1.4 }}>
          {signal.source}
        </span>
        <span
          style={{
            padding: "2px 8px",
            background: strength.bg,
            color: strength.color,
            fontSize: 10,
            fontWeight: 700,
            borderRadius: 99,
            textTransform: "uppercase",
            letterSpacing: "0.04em",
            flexShrink: 0,
          }}
        >
          {signal.strength}
        </span>
      </div>

      <div style={{ display: "flex", alignItems: "baseline", gap: 8 }}>
        <span
          style={{
            fontSize: 16,
            fontWeight: 800,
            color: "var(--fg)",
            letterSpacing: "-0.01em",
            lineHeight: 1.1,
          }}
        >
          {signal.metric}
        </span>
        <TIcon size={13} style={{ color: trend.color }} />
        <span style={{ fontSize: 11, color: "var(--muted-fg)" }}>{signal.window}</span>
      </div>

      <p style={{ fontSize: 12, color: "var(--muted-fg)", margin: 0, lineHeight: 1.55 }}>
        {signal.interpretation}
      </p>

      {url && (
        <SourceChip
          source={{
            url,
            sourceType: url.includes("news.ycombinator") ? "url" : url.includes("reddit.com") ? "url" : "url",
            title: url.includes("news.ycombinator") ? "View on Hacker News" : url.includes("reddit.com") ? "View on Reddit" : "View evidence",
          }}
          compact
        />
      )}
    </div>
  )
}

const dimLabel: React.CSSProperties = {
  fontSize: 10.5,
  fontWeight: 700,
  color: "var(--muted-fg)",
  textTransform: "uppercase",
  letterSpacing: "0.06em",
}
