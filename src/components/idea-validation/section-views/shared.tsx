"use client"

/**
 * Shared primitives used across multiple section views.
 * ───────────────────────────────────────────────────────────────────────────
 * Severity gauges, confidence badges, source chips — anything more than one
 * view re-uses lives here so we don't drift between Problem Validation's
 * severity meter and (eventually) Risk Register's risk score meter.
 */

import { ExternalLink, Quote, AlertTriangle, CheckCircle2, MinusCircle } from "lucide-react"

/** A 1-10 severity / score gauge with a coloured pill + bar. */
export function SeverityGauge({
  severity,
  label = "Pain severity",
  scaleMax = 10,
}: {
  severity: number
  label?: string
  scaleMax?: number
}) {
  const pct = Math.min(100, Math.max(0, (severity / scaleMax) * 100))
  const color =
    severity <= 3 ? "#16a34a"
    : severity <= 6 ? "#f59e0b"
    : severity <= 8 ? "#ea580c"
    : "#dc2626"

  return (
    <div
      style={{
        padding: "10px 14px",
        background: "var(--bg)",
        border: "1px solid var(--border)",
        borderRadius: 8,
      }}
    >
      <div style={dimLabel}>{label}</div>
      <div
        style={{
          display: "flex",
          alignItems: "baseline",
          justifyContent: "space-between",
          marginBottom: 6,
        }}
      >
        <span
          style={{
            fontSize: 22,
            fontWeight: 800,
            color,
            letterSpacing: "-0.02em",
            lineHeight: 1,
          }}
        >
          {severity}
        </span>
        <span style={{ fontSize: 11, color: "var(--muted-fg)", fontWeight: 600 }}>
          / {scaleMax}
        </span>
      </div>
      <div
        style={{
          height: 5,
          background: "var(--muted)",
          borderRadius: 99,
          overflow: "hidden",
        }}
      >
        <div
          style={{
            height: "100%",
            width: `${pct}%`,
            background: color,
            transition: "width 0.4s ease",
          }}
        />
      </div>
    </div>
  )
}

/** Frequency badge — daily/weekly/monthly etc. */
export function FrequencyBadge({ frequency }: { frequency: string }) {
  return (
    <div
      style={{
        padding: "10px 14px",
        background: "var(--bg)",
        border: "1px solid var(--border)",
        borderRadius: 8,
      }}
    >
      <div style={dimLabel}>How often?</div>
      <div
        style={{
          fontSize: 14,
          fontWeight: 700,
          color: "var(--fg)",
          textTransform: "capitalize",
        }}
      >
        {frequency}
      </div>
      <div style={{ fontSize: 11, color: "var(--muted-fg)", marginTop: 4 }}>
        {{
          daily: "Every day in the user's workflow",
          weekly: "Recurs every week",
          monthly: "Recurs every month",
          quarterly: "Recurs every quarter",
          annual: "Recurs once a year",
        }[frequency] ?? ""}
      </div>
    </div>
  )
}

/** Confidence chip with one-liner reasoning beneath. */
export function ConfidenceBadge({
  level,
  reasoning,
}: {
  level: "low" | "medium" | "high"
  reasoning?: string
}) {
  const visual = {
    low:    { color: "#dc2626", bg: "rgba(220,38,38,0.10)",  Icon: AlertTriangle, text: "Low confidence" },
    medium: { color: "#f59e0b", bg: "rgba(245,158,11,0.10)", Icon: MinusCircle,   text: "Medium confidence" },
    high:   { color: "#16a34a", bg: "rgba(22,163,74,0.10)",  Icon: CheckCircle2,  text: "High confidence" },
  }[level]
  const Icon = visual.Icon

  return (
    <div
      style={{
        padding: "10px 14px",
        borderRadius: 8,
        background: visual.bg,
        border: `1px solid ${visual.color}33`,
      }}
    >
      <div
        style={{
          display: "inline-flex",
          alignItems: "center",
          gap: 6,
          fontSize: 12,
          fontWeight: 700,
          color: visual.color,
          marginBottom: reasoning ? 4 : 0,
        }}
      >
        <Icon style={{ width: 13, height: 13 }} />
        {visual.text}
      </div>
      {reasoning && (
        <p
          style={{
            fontSize: 11.5,
            color: "var(--fg)",
            lineHeight: 1.5,
            margin: 0,
            opacity: 0.85,
          }}
        >
          {reasoning}
        </p>
      )}
    </div>
  )
}

/** Source citation chip — URL link OR inline source-type badge. */
export function SourceChip({
  source,
  compact,
}: {
  source: { url?: string; title?: string; quote?: string; sourceType: string }
  compact?: boolean
}) {
  const label = source.title ?? source.url ?? source.sourceType.replace(/-/g, " ")
  const isUrl = !!source.url

  if (isUrl) {
    return (
      <a
        href={source.url!}
        target="_blank"
        rel="noreferrer noopener"
        title={source.quote ? `“${source.quote}”` : undefined}
        style={{
          display: "inline-flex",
          alignItems: "center",
          gap: 4,
          padding: compact ? "2px 7px" : "3px 9px",
          borderRadius: 99,
          background: "var(--muted)",
          color: "#FF7A00",
          fontSize: compact ? 10 : 11,
          fontWeight: 600,
          textDecoration: "none",
          maxWidth: 320,
          whiteSpace: "nowrap",
          overflow: "hidden",
          textOverflow: "ellipsis",
        }}
      >
        <ExternalLink style={{ width: compact ? 9 : 10, height: compact ? 9 : 10, flexShrink: 0 }} />
        {label}
      </a>
    )
  }

  // Non-URL source — show the type as a chip, with quote tooltip if present.
  return (
    <span
      title={source.quote ? `“${source.quote}”` : undefined}
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 4,
        padding: compact ? "2px 7px" : "3px 9px",
        borderRadius: 99,
        background: "var(--muted)",
        color: "var(--muted-fg)",
        fontSize: compact ? 10 : 11,
        fontWeight: 600,
        textTransform: "capitalize",
      }}
    >
      <Quote style={{ width: compact ? 9 : 10, height: compact ? 9 : 10 }} />
      {label}
    </span>
  )
}

const dimLabel: React.CSSProperties = {
  fontSize: 10,
  fontWeight: 700,
  color: "var(--muted-fg)",
  textTransform: "uppercase",
  letterSpacing: "0.06em",
  marginBottom: 6,
}
