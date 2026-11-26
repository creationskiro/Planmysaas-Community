"use client"

/**
 * Problem Validation rich view
 * ───────────────────────────────────────────────────────────────────────────
 * Renders ProblemValidationContent with:
 *   • Headline severity gauge (1-10) + frequency badge
 *   • Cost-per-sufferer card with source link
 *   • Trend chip (growing/stable/shrinking)
 *   • Evidence trail — quote cards with linked sources
 *   • Data confidence chip
 *
 * All citations preserve the source URL + 200-char quote per
 * docs/idea-validation/04-GENERATION-STRATEGY.md.
 */

import { useState } from "react"
import { ChevronDown, ChevronRight, ExternalLink, TrendingUp, TrendingDown, Minus } from "lucide-react"
import type { ProblemValidationContent } from "@/lib/idea-validation/sections/problem-validation"
import type { SectionViewProps } from "./registry"
import { SeverityGauge, ConfidenceBadge, FrequencyBadge, SourceChip } from "./shared"
import { fmtNum } from "@/components/idea-validation/section-views/primitives"

export function ProblemValidationView({ content }: SectionViewProps) {
  const c = content as Partial<ProblemValidationContent> | null
  if (!c) return null

  // The v3 generator writes a subset of this shape — a real report was saved
  // with no `isProblemGrowing` at all, and reading `.trend` off it took the
  // whole section down. The research that IS there is worth showing, so every
  // block below renders only when its own data arrived.
  const growth = c.isProblemGrowing
  const evidence = Array.isArray(c.evidenceTrail) ? c.evidenceTrail : []

  const TrendIcon = growth?.trend === "growing" ? TrendingUp
    : growth?.trend === "shrinking" ? TrendingDown
    : Minus

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      {/* Headline statement */}
      <div>
        <p
          style={{
            fontSize: 15,
            color: "var(--fg)",
            lineHeight: 1.6,
            fontWeight: 500,
            margin: 0,
          }}
        >
          {c.problemStatement}
        </p>
      </div>

      {/* Quick metrics row */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))",
          gap: 10,
        }}
      >
        {c.painSeverity !== undefined && <SeverityGauge severity={c.painSeverity} />}
        {c.problemFrequency !== undefined && <FrequencyBadge frequency={c.problemFrequency} />}
        {c.currentCostPerSufferer !== undefined && (
          <CostCard cost={c.currentCostPerSufferer} source={c.currentCostSource} />
        )}
        {growth?.trend !== undefined && (
          <TrendCard trend={growth.trend} reasoning={growth.reasoning ?? ""} Icon={TrendIcon} />
        )}
      </div>

      {/* Severity reasoning */}
      {c.painSeverityReasoning && (
        <div
          style={{
            padding: "10px 14px",
            background: "var(--bg)",
            border: "1px solid var(--border)",
            borderRadius: 8,
          }}
        >
          <div style={dimLabelStyle}>Why this severity</div>
          <p style={{ fontSize: 12.5, color: "var(--fg)", lineHeight: 1.55, margin: 0 }}>
            {c.painSeverityReasoning}
          </p>
        </div>
      )}

      {/* Who suffers */}
      {c.whoSuffersToday && (
        <div>
          <div style={dimLabelStyle}>Who suffers today</div>
          <p style={{ fontSize: 13, color: "var(--fg)", lineHeight: 1.55, margin: "0 0 6px" }}>
            {c.whoSuffersToday}
          </p>
          {c.whoSuffersTodaySource && <SourceChip source={c.whoSuffersTodaySource} />}
        </div>
      )}

      {/* Evidence trail */}
      {evidence.length > 0 && (
        <div>
          <div style={dimLabelStyle}>
            Evidence trail ({evidence.length})
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {evidence.map((e, i) => (
              <EvidenceCard key={i} evidence={e} />
            ))}
          </div>
        </div>
      )}

      {/* Data confidence */}
      {c.dataConfidence !== undefined && (
        <ConfidenceBadge level={c.dataConfidence} reasoning={c.dataConfidenceReasoning ?? ""} />
      )}
    </div>
  )
}

// ── Sub-cards ─────────────────────────────────────────────────────────────

function CostCard({
  cost,
  source,
}: {
  cost: ProblemValidationContent["currentCostPerSufferer"]
  // Optional: a saved report can carry the figure without its citation.
  source?: ProblemValidationContent["currentCostSource"]
}) {
  const formatted =
    cost.unit === "hours"
      ? `${cost.amount}h`
      : cost.unit === "both"
        ? `${cost.amount} ${cost.currency}/${cost.amount}h`
        : `${cost.currency} ${fmtNum(cost.amount)}`
  return (
    <div style={metricCardStyle}>
      <div style={dimLabelStyle}>Cost per sufferer</div>
      <div
        style={{
          fontSize: 18,
          fontWeight: 800,
          color: "var(--fg)",
          letterSpacing: "-0.02em",
        }}
      >
        {formatted}
      </div>
      {source && (
        <div style={{ marginTop: 6 }}>
          <SourceChip source={source} compact />
        </div>
      )}
    </div>
  )
}

function TrendCard({
  trend,
  reasoning,
  Icon,
}: {
  trend: "growing" | "stable" | "shrinking"
  reasoning: string
  Icon: React.ComponentType<{ style?: React.CSSProperties }>
}) {
  const color =
    trend === "growing" ? "#16a34a" : trend === "shrinking" ? "#dc2626" : "var(--muted-fg)"
  return (
    <div style={metricCardStyle}>
      <div style={dimLabelStyle}>Trend</div>
      <div
        style={{
          display: "inline-flex",
          alignItems: "center",
          gap: 6,
          fontSize: 14,
          fontWeight: 700,
          color,
          textTransform: "capitalize",
        }}
      >
        <Icon style={{ width: 15, height: 15 }} />
        {trend}
      </div>
      <p
        style={{
          fontSize: 11,
          color: "var(--muted-fg)",
          lineHeight: 1.45,
          margin: "6px 0 0",
        }}
      >
        {reasoning}
      </p>
    </div>
  )
}

function EvidenceCard({ evidence }: { evidence: ProblemValidationContent["evidenceTrail"][number] }) {
  const [open, setOpen] = useState(false)
  return (
    <div
      style={{
        padding: "10px 14px",
        background: "var(--bg)",
        border: "1px solid var(--border)",
        borderRadius: 8,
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
        }}
      >
        <div style={{ marginTop: 2 }}>
          {open
            ? <ChevronDown style={{ width: 12, height: 12, color: "var(--muted-fg)" }} />
            : <ChevronRight style={{ width: 12, height: 12, color: "var(--muted-fg)" }} />}
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div
            style={{
              display: "inline-block",
              padding: "2px 8px",
              background: "var(--muted)",
              borderRadius: 99,
              fontSize: 9.5,
              fontWeight: 700,
              color: "var(--muted-fg)",
              textTransform: "uppercase",
              letterSpacing: "0.04em",
              marginBottom: 6,
            }}
          >
            {evidence.type}
          </div>
          <p
            style={{
              fontSize: 12.5,
              color: "var(--fg)",
              lineHeight: 1.5,
              margin: 0,
              fontWeight: 500,
            }}
          >
            {evidence.summary}
          </p>
        </div>
      </button>

      {open && (
        <div
          style={{
            marginTop: 10,
            paddingLeft: 22,
            borderLeft: "2px solid var(--accent, #FF7A00)",
            paddingTop: 6,
            paddingBottom: 4,
          }}
        >
          <p
            style={{
              fontSize: 12,
              fontStyle: "italic",
              color: "var(--muted-fg)",
              lineHeight: 1.55,
              margin: "0 0 6px",
            }}
          >
            “{evidence.quote}”
          </p>
          {evidence.url && (
            <a
              href={evidence.url}
              target="_blank"
              rel="noreferrer noopener"
              style={{
                fontSize: 11,
                color: "#FF7A00",
                fontWeight: 600,
                textDecoration: "none",
                display: "inline-flex",
                alignItems: "center",
                gap: 3,
              }}
            >
              View source <ExternalLink style={{ width: 10, height: 10 }} />
            </a>
          )}
        </div>
      )}
    </div>
  )
}

// ── Local style helpers (mirror shared.tsx for clarity in this file) ─────

const dimLabelStyle: React.CSSProperties = {
  fontSize: 10,
  fontWeight: 700,
  color: "var(--muted-fg)",
  textTransform: "uppercase",
  letterSpacing: "0.06em",
  marginBottom: 6,
}

const metricCardStyle: React.CSSProperties = {
  padding: "10px 14px",
  background: "var(--bg)",
  border: "1px solid var(--border)",
  borderRadius: 8,
}

