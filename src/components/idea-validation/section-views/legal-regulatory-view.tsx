"use client"

/**
 * Legal & Regulatory rich view (Quick Check version)
 * ───────────────────────────────────────────────────────────────────────────
 * Industry-detected chips + risk score gauge + relevant regulations card +
 * privacy laws + must-resolve checklist + the always-present disclaimer.
 *
 * Sprint 5 will add: full IP / contracts / founder-side legal sections, expanded
 * to the 12-industry × 5+ jurisdiction matrix.
 */

import { Scale, AlertTriangle, ShieldCheck, FileBadge } from "lucide-react"
import type { LegalRegulatoryContent } from "@/lib/idea-validation/sections/legal-regulatory"
import type { SectionViewProps } from "./registry"
import { SourceChip } from "./shared"

const RISK_VISUAL: Record<
  LegalRegulatoryContent["overallRiskLabel"],
  { color: string; bg: string; text: string }
> = {
  low:      { color: "#16a34a", bg: "rgba(22,163,74,0.10)",  text: "Low risk" },
  medium:   { color: "#f59e0b", bg: "rgba(245,158,11,0.10)", text: "Medium risk" },
  high:     { color: "#ea580c", bg: "rgba(234,88,12,0.10)",  text: "High risk" },
  critical: { color: "#dc2626", bg: "rgba(220,38,38,0.10)",  text: "Critical risk" },
}

export function LegalRegulatoryView({ content }: SectionViewProps) {
  const c = content as Partial<LegalRegulatoryContent> | null
  if (!c) return null

  // The v3 generator writes a subset of this shape — a saved report carried
  // industrySpecific but no mustResolveBeforeLaunch and no privacyDataLaws,
  // and reading `.length` off those took the section down. Each list is read
  // defensively so the research that did arrive still renders.
  const mustResolve = Array.isArray(c.mustResolveBeforeLaunch) ? c.mustResolveBeforeLaunch : []
  const industry = Array.isArray(c.industrySpecific) ? c.industrySpecific : []
  const privacy = Array.isArray(c.privacyDataLaws) ? c.privacyDataLaws : []

  const risk = c.overallRiskLabel ? RISK_VISUAL[c.overallRiskLabel] : undefined

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      {/* Headline insight */}
      {c.headlineInsight && (
        <p
          style={{
            fontSize: 14,
            color: "var(--fg)",
            lineHeight: 1.6,
            fontWeight: 500,
            margin: 0,
          }}
        >
          {c.headlineInsight}
        </p>
      )}

      {/* Risk score + industries detected */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "1fr 1fr",
          gap: 10,
        }}
      >
        {c.overallRiskScore !== undefined && risk && (
          <RiskScoreCard score={c.overallRiskScore} risk={risk} />
        )}
        <DetectedScopeCard
          industries={c.industriesDetected ?? []}
          jurisdictions={c.jurisdictionsAnalyzed ?? []}
        />
      </div>

      {/* Must resolve before launch */}
      {mustResolve.length > 0 && (
        <div
          style={{
            padding: "12px 14px",
            background: "rgba(220,38,38,0.06)",
            border: "1px solid rgba(220,38,38,0.25)",
            borderRadius: 8,
          }}
        >
          <div
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              fontSize: 11,
              fontWeight: 700,
              color: "#dc2626",
              textTransform: "uppercase",
              letterSpacing: "0.06em",
              marginBottom: 8,
            }}
          >
            <AlertTriangle style={{ width: 12, height: 12 }} />
            Must resolve before launch ({mustResolve.length})
          </div>
          <ul
            style={{
              listStyle: "none",
              padding: 0,
              margin: 0,
              display: "flex",
              flexDirection: "column",
              gap: 4,
            }}
          >
            {mustResolve.map((m, i) => (
              <li
                key={i}
                style={{
                  fontSize: 12.5,
                  color: "var(--fg)",
                  lineHeight: 1.5,
                  paddingLeft: 14,
                  position: "relative",
                }}
              >
                <span
                  style={{
                    position: "absolute",
                    left: 0,
                    top: 7,
                    width: 5,
                    height: 5,
                    borderRadius: "50%",
                    background: "#dc2626",
                  }}
                />
                {m}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Industry-specific regulations */}
      {industry.length > 0 && (
        <div>
          <div style={dimLabel}>Industry regulations ({industry.length})</div>
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {industry.map((r, i) => (
              <RegulationCard key={i} reg={r} />
            ))}
          </div>
        </div>
      )}

      {/* Privacy / data laws */}
      {privacy.length > 0 && (
        <div>
          <div style={dimLabel}>Privacy & data laws</div>
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
              gap: 8,
            }}
          >
            {privacy.map((p, i) => (
              <PrivacyLawCard key={i} law={p} />
            ))}
          </div>
        </div>
      )}

      {/* Disclaimer — always last, always full-width, never softened */}
      <div
        style={{
          padding: "10px 14px",
          background: "var(--muted)",
          borderRadius: 8,
          fontSize: 11.5,
          color: "var(--muted-fg)",
          lineHeight: 1.55,
          display: "flex",
          alignItems: "flex-start",
          gap: 8,
        }}
      >
        <ShieldCheck style={{ width: 13, height: 13, marginTop: 2, flexShrink: 0 }} />
        <span>{c.disclaimer}</span>
      </div>
    </div>
  )
}

// ── Sub-cards ─────────────────────────────────────────────────────────────

function RiskScoreCard({
  score,
  risk,
}: {
  score: number
  risk: typeof RISK_VISUAL[keyof typeof RISK_VISUAL]
}) {
  return (
    <div
      style={{
        padding: "10px 14px",
        background: risk.bg,
        border: `1px solid ${risk.color}33`,
        borderRadius: 8,
      }}
    >
      <div style={dimLabel}>Overall risk</div>
      <div
        style={{
          display: "flex",
          alignItems: "baseline",
          gap: 8,
          marginBottom: 6,
        }}
      >
        <span
          style={{
            fontSize: 22,
            fontWeight: 800,
            color: risk.color,
            letterSpacing: "-0.02em",
            lineHeight: 1,
          }}
        >
          {score}
        </span>
        <span style={{ fontSize: 11, color: "var(--muted-fg)", fontWeight: 600 }}>
          / 100
        </span>
        <span
          style={{
            marginLeft: "auto",
            fontSize: 11,
            fontWeight: 700,
            color: risk.color,
            textTransform: "uppercase",
            letterSpacing: "0.04em",
          }}
        >
          {risk.text}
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
            width: `${score}%`,
            background: risk.color,
            transition: "width 0.4s ease",
          }}
        />
      </div>
    </div>
  )
}

function DetectedScopeCard({
  industries,
  jurisdictions,
}: {
  industries: string[]
  jurisdictions: string[]
}) {
  return (
    <div
      style={{
        padding: "10px 14px",
        background: "var(--bg)",
        border: "1px solid var(--border)",
        borderRadius: 8,
      }}
    >
      <div style={dimLabel}>Scope detected</div>
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          gap: 4,
          marginBottom: 8,
        }}
      >
        {industries.map((ind) => (
          <span key={ind} style={chipStyle("#FF7A00")}>
            <Scale style={{ width: 9, height: 9 }} />
            {ind}
          </span>
        ))}
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
        {jurisdictions.map((j) => (
          <span key={j} style={chipStyle("var(--muted-fg)")}>
            {j}
          </span>
        ))}
      </div>
    </div>
  )
}

function RegulationCard({
  reg,
}: {
  reg: LegalRegulatoryContent["industrySpecific"][number]
}) {
  return (
    <div
      style={{
        padding: "12px 14px",
        background: "var(--bg)",
        border: "1px solid var(--border)",
        borderRadius: 8,
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 8,
          marginBottom: 6,
          flexWrap: "wrap",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
          <FileBadge style={{ width: 13, height: 13, color: "#FF7A00", flexShrink: 0 }} />
          <span style={{ fontSize: 13.5, fontWeight: 700, color: "var(--fg)" }}>
            {reg.regulation}
          </span>
          <span style={pillStyle}>{reg.jurisdiction}</span>
        </div>
        {reg.source && <SourceChip source={reg.source} compact />}
      </div>
      <p
        style={{
          fontSize: 12,
          color: "var(--muted-fg)",
          lineHeight: 1.55,
          margin: "0 0 6px",
        }}
      >
        <strong style={{ color: "var(--fg)" }}>Applies:</strong> {reg.appliesBecause}
      </p>
      <p style={{ fontSize: 12, color: "var(--fg)", lineHeight: 1.55, margin: "0 0 6px" }}>
        {reg.requirementsSummary}
      </p>

      {(reg.complianceCostEstimate || reg.complianceTimeEstimate) && (
        <div style={{ display: "flex", gap: 14, fontSize: 11, color: "var(--muted-fg)", marginBottom: 6 }}>
          {reg.complianceCostEstimate && (
            <div>
              <span style={{ fontWeight: 700, color: "var(--fg)" }}>Cost:</span>{" "}
              {reg.complianceCostEstimate}
            </div>
          )}
          {reg.complianceTimeEstimate && (
            <div>
              <span style={{ fontWeight: 700, color: "var(--fg)" }}>Time:</span>{" "}
              {reg.complianceTimeEstimate}
            </div>
          )}
        </div>
      )}

      {reg.governmentPermissionsNeeded.length > 0 && (
        <div
          style={{
            marginTop: 8,
            padding: "8px 10px",
            background: "rgba(255,122,0,0.05)",
            borderRadius: 6,
          }}
        >
          <div
            style={{
              fontSize: 10,
              fontWeight: 700,
              color: "#FF7A00",
              textTransform: "uppercase",
              letterSpacing: "0.06em",
              marginBottom: 5,
            }}
          >
            Government permissions ({reg.governmentPermissionsNeeded.length})
          </div>
          <ul style={listStyle}>
            {reg.governmentPermissionsNeeded.map((p, i) => (
              <li key={i} style={{ fontSize: 11.5, color: "var(--fg)", lineHeight: 1.5 }}>
                <strong>{p.permission}</strong>
                <span style={{ color: "var(--muted-fg)" }}> · {p.issuingBody}</span>
                {p.cost && <span style={{ color: "var(--muted-fg)" }}> · {p.cost}</span>}
                {p.typicalProcessingTime && (
                  <span style={{ color: "var(--muted-fg)" }}> · {p.typicalProcessingTime}</span>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      <p
        style={{
          marginTop: 8,
          fontSize: 11,
          color: "#dc2626",
          lineHeight: 1.5,
          margin: "8px 0 0",
        }}
      >
        <strong>Risk if ignored:</strong> {reg.risksIfIgnored}
      </p>
    </div>
  )
}

function PrivacyLawCard({
  law,
}: {
  law: LegalRegulatoryContent["privacyDataLaws"][number]
}) {
  return (
    <div
      style={{
        padding: "10px 14px",
        background: "var(--bg)",
        border: "1px solid var(--border)",
        borderRadius: 8,
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 6,
          marginBottom: 4,
        }}
      >
        <span style={{ fontSize: 13, fontWeight: 700, color: "var(--fg)" }}>
          {law.law}
        </span>
        <span style={pillStyle}>{law.jurisdiction}</span>
      </div>
      <ul style={{ ...listStyle, marginTop: 6 }}>
        {law.keyRequirements.map((r, i) => (
          <li
            key={i}
            style={{
              fontSize: 11.5,
              color: "var(--fg)",
              lineHeight: 1.5,
              paddingLeft: 10,
              position: "relative",
            }}
          >
            <span
              style={{
                position: "absolute",
                left: 0,
                top: 7,
                width: 4,
                height: 4,
                borderRadius: "50%",
                background: "var(--muted-fg)",
              }}
            />
            {r}
          </li>
        ))}
      </ul>
      {law.cookieConsentRequired && (
        <p
          style={{
            marginTop: 6,
            fontSize: 11,
            color: "#f59e0b",
            fontWeight: 600,
          }}
        >
          ⚠ Cookie consent banner required
        </p>
      )}
    </div>
  )
}

// ── Local styles ──────────────────────────────────────────────────────────

function chipStyle(color: string): React.CSSProperties {
  return {
    display: "inline-flex",
    alignItems: "center",
    gap: 4,
    padding: "2px 8px",
    background: color === "var(--muted-fg)" ? "var(--muted)" : color + "15",
    color: color === "var(--muted-fg)" ? "var(--muted-fg)" : color,
    borderRadius: 99,
    fontSize: 10.5,
    fontWeight: 700,
    textTransform: "uppercase",
    letterSpacing: "0.04em",
  }
}

const pillStyle: React.CSSProperties = {
  padding: "1px 7px",
  background: "var(--muted)",
  borderRadius: 99,
  fontSize: 9.5,
  fontWeight: 600,
  color: "var(--muted-fg)",
  textTransform: "uppercase",
  letterSpacing: "0.04em",
}

const listStyle: React.CSSProperties = {
  listStyle: "none",
  padding: 0,
  margin: 0,
  display: "flex",
  flexDirection: "column",
  gap: 4,
}

const dimLabel: React.CSSProperties = {
  fontSize: 10,
  fontWeight: 700,
  color: "var(--muted-fg)",
  textTransform: "uppercase",
  letterSpacing: "0.06em",
  marginBottom: 6,
}
