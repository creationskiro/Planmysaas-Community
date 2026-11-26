"use client"

/**
 * TAM / SAM / SOM rich view
 * ───────────────────────────────────────────────────────────────────────────
 * Visual pyramid (TAM → SAM → SOM) with values, growth signal, and market
 * maturity. Bottom-up math card appears in Sprint 3 full-tier; this Quick
 * Check version surfaces just top-down.
 */

import type { TamSamSomContent } from "@/lib/idea-validation/sections/tam-sam-som"
import type { SectionViewProps } from "./registry"
import { ConfidenceBadge, SourceChip } from "./shared"
import { TrendingUp } from "lucide-react"

export function TamSamSomView({ content }: SectionViewProps) {
  const c = content as TamSamSomContent | null
  if (!c) return null

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      {/* Headline insight (if present) */}
      {c.headlineInsight && (
        <p
          style={{
            fontSize: 14,
            color: "var(--fg)",
            lineHeight: 1.6,
            fontWeight: 500,
            margin: 0,
            padding: "10px 14px",
            background: "rgba(255,122,0,0.07)",
            border: "1px solid rgba(255,122,0,0.25)",
            borderRadius: 8,
          }}
        >
          {c.headlineInsight}
        </p>
      )}

      {/* Pyramid */}
      <PyramidView topDown={c.topDown} />

      {/* Market dynamics row */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "1fr 1fr",
          gap: 10,
        }}
      >
        <MaturityCard maturity={c.marketMaturity} />
        <GrowthCard growth={c.growthSignal} />
      </div>

      {/* Bottom-up note (Quick Check defers to Full) */}
      {c.bottomUpDeferred && (
        <div
          style={{
            padding: "10px 14px",
            background: "var(--muted)",
            borderRadius: 8,
            fontSize: 11.5,
            color: "var(--muted-fg)",
            lineHeight: 1.5,
          }}
        >
          <strong style={{ color: "var(--fg)" }}>Bottom-up math</strong> (price ×
          volume × penetration) lands in the Full Validation Report alongside
          source-cited industry studies. This Quick Check shows top-down only.
        </div>
      )}

      {/* Confidence */}
      <ConfidenceBadge level={c.confidence} reasoning={c.confidenceReasoning} />
    </div>
  )
}

// ── Pyramid ───────────────────────────────────────────────────────────────

function PyramidView({ topDown }: { topDown: TamSamSomContent["topDown"] }) {
  const tiers: Array<{
    name: string
    color: string
    value: number
    currency: string
    range?: { low?: number; high?: number }
    methodology?: string
    achievablePercent?: number
    source: TamSamSomContent["topDown"]["tam"]["source"]
  }> = [
    {
      name: "TAM",
      color: "#94a3b8",
      value: topDown.tam.value,
      currency: topDown.tam.currency,
      range: { low: topDown.tam.rangeLow, high: topDown.tam.rangeHigh },
      source: topDown.tam.source,
    },
    {
      name: "SAM",
      color: "#f59e0b",
      value: topDown.sam.value,
      currency: topDown.sam.currency,
      range: { low: topDown.sam.rangeLow, high: topDown.sam.rangeHigh },
      methodology: topDown.sam.methodology,
      source: topDown.sam.source,
    },
    {
      name: "SOM",
      color: "#FF7A00",
      value: topDown.som.value,
      currency: topDown.som.currency,
      range: { low: topDown.som.rangeLow, high: topDown.som.rangeHigh },
      methodology: topDown.som.methodology,
      achievablePercent: topDown.som.achievablePercent,
      source: topDown.som.source,
    },
  ]

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      {tiers.map((t, i) => {
        const widthPct = 100 - i * 22       // 100% → 78% → 56%
        return (
          <div
            key={t.name}
            style={{
              alignSelf: "center",
              width: `${widthPct}%`,
              padding: "12px 16px",
              borderRadius: 10,
              background: t.color + "1A",
              border: `1.5px solid ${t.color}66`,
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 12,
              flexWrap: "wrap",
            }}
          >
            <div style={{ flex: 1, minWidth: 140 }}>
              <div
                style={{
                  fontSize: 10,
                  fontWeight: 800,
                  letterSpacing: "0.1em",
                  color: t.color,
                  marginBottom: 4,
                }}
              >
                {t.name}
              </div>
              <div
                style={{
                  fontSize: 18,
                  fontWeight: 800,
                  color: "var(--fg)",
                  letterSpacing: "-0.02em",
                  lineHeight: 1.1,
                }}
              >
                {formatMoney(t.value, t.currency)}
                {t.range?.low != null && t.range?.high != null && (
                  <span
                    style={{
                      fontSize: 11,
                      color: "var(--muted-fg)",
                      fontWeight: 500,
                      marginLeft: 6,
                    }}
                  >
                    (range {formatMoney(t.range.low, t.currency)} – {formatMoney(t.range.high, t.currency)})
                  </span>
                )}
              </div>
              {t.methodology && (
                <p
                  style={{
                    fontSize: 11,
                    color: "var(--muted-fg)",
                    lineHeight: 1.5,
                    margin: "5px 0 0",
                  }}
                >
                  {t.methodology}
                </p>
              )}
              {t.achievablePercent !== undefined && (
                <p
                  style={{
                    fontSize: 11,
                    color: t.color,
                    fontWeight: 600,
                    margin: "5px 0 0",
                  }}
                >
                  {t.achievablePercent}% of SAM realistically capturable in 3 yrs
                </p>
              )}
            </div>
            <SourceChip source={t.source} compact />
          </div>
        )
      })}
    </div>
  )
}

// ── Sub-cards ─────────────────────────────────────────────────────────────

function MaturityCard({ maturity }: { maturity: TamSamSomContent["marketMaturity"] }) {
  const visual = {
    nascent:    { color: "#3b82f6", text: "Early-stage, evidence pending" },
    growing:    { color: "#16a34a", text: "Active growth, multiple players entering" },
    mature:     { color: "#f59e0b", text: "Established, incumbents own segments" },
    saturated:  { color: "#ea580c", text: "Crowded, hard to differentiate on basics" },
    declining:  { color: "#dc2626", text: "Shrinking, look for adjacency" },
  }[maturity]
  return (
    <div
      style={{
        padding: "10px 14px",
        background: "var(--bg)",
        border: "1px solid var(--border)",
        borderRadius: 8,
      }}
    >
      <div style={dimLabel}>Market maturity</div>
      <div
        style={{
          fontSize: 14,
          fontWeight: 700,
          color: visual.color,
          textTransform: "capitalize",
          marginBottom: 4,
        }}
      >
        {maturity}
      </div>
      <p style={{ fontSize: 11, color: "var(--muted-fg)", lineHeight: 1.45, margin: 0 }}>
        {visual.text}
      </p>
    </div>
  )
}

function GrowthCard({ growth }: { growth: TamSamSomContent["growthSignal"] }) {
  const positive = growth.rateAnnualPct > 0
  return (
    <div
      style={{
        padding: "10px 14px",
        background: "var(--bg)",
        border: "1px solid var(--border)",
        borderRadius: 8,
      }}
    >
      <div style={dimLabel}>Annual growth signal</div>
      <div
        style={{
          fontSize: 18,
          fontWeight: 800,
          color: positive ? "#16a34a" : "#dc2626",
          letterSpacing: "-0.02em",
          marginBottom: 4,
          display: "inline-flex",
          alignItems: "center",
          gap: 4,
        }}
      >
        <TrendingUp style={{ width: 15, height: 15 }} />
        {positive ? "+" : ""}{growth.rateAnnualPct}%
      </div>
      <SourceChip source={growth.source} compact />
    </div>
  )
}

// ── Helpers ───────────────────────────────────────────────────────────────

function formatMoney(value: number, currency: string): string {
  const sym = currency.toUpperCase() === "USD" ? "$"
            : currency.toUpperCase() === "INR" ? "₹"
            : currency.toUpperCase() === "EUR" ? "€"
            : currency.toUpperCase() === "GBP" ? "£"
            : currency + " "
  if (value >= 1_000_000_000) return `${sym}${(value / 1_000_000_000).toFixed(1)}B`
  if (value >= 1_000_000)     return `${sym}${(value / 1_000_000).toFixed(1)}M`
  if (value >= 1_000)         return `${sym}${(value / 1_000).toFixed(1)}K`
  return `${sym}${value.toLocaleString()}`
}

const dimLabel: React.CSSProperties = {
  fontSize: 10,
  fontWeight: 700,
  color: "var(--muted-fg)",
  textTransform: "uppercase",
  letterSpacing: "0.06em",
  marginBottom: 6,
}
