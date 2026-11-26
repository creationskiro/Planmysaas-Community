"use client"

/**
 * Brand & Naming Check view — domain / trademark / social / risks.
 * ───────────────────────────────────────────────────────────────────────────
 * Renders the AI-generated check matrix PLUS the USPTO open-data results
 * pulled in by the section's enrich() pass. The latter is the new bit that
 * makes this section feel real — it shows the founder concrete registered
 * marks with TSDR links and a "live mark" warning when there's a hit.
 */

import { useState } from "react"
import {
  CheckCircle2, AlertTriangle, MinusCircle, ExternalLink, ChevronDown,
  Globe, Shield, AtSign, AlertOctagon,
} from "lucide-react"
import type { BrandNamingCheckContent } from "@/lib/idea-validation/sections/brand-naming-check"
import type { SectionViewProps } from "./registry"

const ACCENT = "#FF7A00"

type CheckStatus = "likely-clear" | "likely-conflict" | "unknown"
type Overall = "clear" | "watch-out" | "blocker"

const STATUS_VISUAL: Record<CheckStatus, { color: string; bg: string; Icon: React.ComponentType<{ size?: number; style?: React.CSSProperties }> }> = {
  "likely-clear":    { color: "#16a34a", bg: "rgba(22,163,74,0.10)",  Icon: CheckCircle2 },
  "likely-conflict": { color: "#dc2626", bg: "rgba(220,38,38,0.10)",  Icon: AlertTriangle },
  "unknown":         { color: "#94a3b8", bg: "rgba(148,163,184,0.10)", Icon: MinusCircle },
}

const OVERALL_VISUAL: Record<Overall, { color: string; bg: string; label: string }> = {
  "clear":     { color: "#16a34a", bg: "rgba(22,163,74,0.10)", label: "Clear to use" },
  "watch-out": { color: "#f59e0b", bg: "rgba(245,158,11,0.12)", label: "Watch out" },
  "blocker":   { color: "#dc2626", bg: "rgba(220,38,38,0.12)", label: "Blocker" },
}

export function BrandNamingCheckView({ content }: SectionViewProps) {
  const c = content as BrandNamingCheckContent | null
  if (!c) return null

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
      {c.names.map((n, idx) => (
        <NameCard key={`${n.name}-${idx}`} name={n} />
      ))}

      {c.recommendation && c.recommendation.trim().length > 0 && (
        <Callout
          tone="accent"
          label="Recommendation"
          body={c.recommendation}
        />
      )}

      {c.disclaimer && (
        <p
          style={{
            fontSize: 11.5,
            color: "var(--muted-fg)",
            lineHeight: 1.6,
            fontStyle: "italic",
            margin: 0,
            paddingTop: 6,
          }}
        >
          {c.disclaimer}
        </p>
      )}
    </div>
  )
}

function NameCard({ name }: { name: BrandNamingCheckContent["names"][number] }) {
  const overall = OVERALL_VISUAL[name.overall]
  return (
    <div
      style={{
        border: "1px solid var(--border)",
        background: "var(--card)",
        borderRadius: 12,
        overflow: "hidden",
      }}
    >
      <div
        style={{
          padding: "14px 18px",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 12,
          background: overall.bg,
          borderBottom: "1px solid var(--border)",
        }}
      >
        <span
          style={{
            fontSize: 18,
            fontWeight: 800,
            color: "var(--fg)",
            letterSpacing: "-0.02em",
          }}
        >
          {name.name}
        </span>
        <span
          style={{
            fontSize: 11,
            fontWeight: 700,
            color: overall.color,
            padding: "4px 10px",
            borderRadius: 99,
            background: "var(--bg)",
            border: `1px solid ${overall.color}40`,
            letterSpacing: "0.04em",
            textTransform: "uppercase",
          }}
        >
          {overall.label}
        </span>
      </div>

      <div style={{ padding: "16px 18px", display: "flex", flexDirection: "column", gap: 14 }}>
        {name.domains.length > 0 && (
          <CheckGroup icon={Globe} title="Domain availability" checks={name.domains} />
        )}
        {name.trademarks.length > 0 && (
          <CheckGroup icon={Shield} title="Trademark exposure (AI estimates)" checks={name.trademarks} />
        )}
        {name.socialHandles.length > 0 && (
          <CheckGroup icon={AtSign} title="Social handles" checks={name.socialHandles} />
        )}
        {name.usptoMarks && name.usptoMarks.length > 0 && (
          <UsptoBlock marks={name.usptoMarks} hasLive={!!name.usptoHasLiveMark} brand={name.name} />
        )}
        {name.namingRisks.length > 0 && (
          <RisksBlock risks={name.namingRisks} />
        )}
      </div>
    </div>
  )
}

function CheckGroup({
  icon: Icon,
  title,
  checks,
}: {
  icon: React.ComponentType<{ size?: number; style?: React.CSSProperties }>
  title: string
  checks: BrandNamingCheckContent["names"][number]["domains"]
}) {
  return (
    <div>
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
        <Icon size={13} style={{ color: "var(--muted-fg)" }} />
        <span style={dimLabel}>{title}</span>
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        {checks.map((check, idx) => (
          <CheckRow key={`${check.surface}-${idx}`} check={check} />
        ))}
      </div>
    </div>
  )
}

function CheckRow({ check }: { check: BrandNamingCheckContent["names"][number]["domains"][number] }) {
  const visual = STATUS_VISUAL[check.status]
  const Icon = visual.Icon
  return (
    <div
      style={{
        display: "flex",
        alignItems: "flex-start",
        gap: 10,
        padding: "8px 12px",
        background: "var(--bg)",
        border: "1px solid var(--border)",
        borderRadius: 8,
      }}
    >
      <div
        style={{
          width: 22,
          height: 22,
          borderRadius: 99,
          background: visual.bg,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          flexShrink: 0,
          marginTop: 1,
        }}
      >
        <Icon size={12} style={{ color: visual.color }} />
      </div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
          <span style={{ fontSize: 13, fontWeight: 600, color: "var(--fg)" }}>
            {check.surface}
          </span>
          <span
            style={{
              fontSize: 10.5,
              fontWeight: 700,
              color: visual.color,
              textTransform: "uppercase",
              letterSpacing: "0.04em",
            }}
          >
            {check.status.replace(/-/g, " ")}
          </span>
        </div>
        {check.evidence && (
          <p style={{ fontSize: 11.5, color: "var(--muted-fg)", margin: "4px 0 0", lineHeight: 1.55 }}>
            {check.evidence}
          </p>
        )}
        {check.verifyAction && (
          <p
            style={{
              fontSize: 11,
              color: "var(--fg)",
              margin: "6px 0 0",
              lineHeight: 1.5,
              fontWeight: 500,
            }}
          >
            <strong style={{ color: ACCENT }}>Verify:</strong> {check.verifyAction}
          </p>
        )}
      </div>
    </div>
  )
}

function UsptoBlock({
  marks,
  hasLive,
  brand,
}: {
  marks: NonNullable<BrandNamingCheckContent["names"][number]["usptoMarks"]>
  hasLive: boolean
  brand: string
}) {
  const [open, setOpen] = useState(false)
  return (
    <div>
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
        <Shield size={13} style={{ color: hasLive ? "#dc2626" : "#16a34a" }} />
        <span style={dimLabel}>USPTO trademark records (live data)</span>
      </div>
      <div
        style={{
          padding: "10px 14px",
          background: hasLive ? "rgba(220,38,38,0.06)" : "rgba(22,163,74,0.06)",
          border: `1px solid ${hasLive ? "rgba(220,38,38,0.25)" : "rgba(22,163,74,0.25)"}`,
          borderRadius: 8,
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 10,
            marginBottom: marks.length > 0 ? 8 : 0,
          }}
        >
          <span style={{ fontSize: 12.5, color: "var(--fg)", fontWeight: 600 }}>
            {hasLive
              ? `${marks.length} mark${marks.length === 1 ? "" : "s"} — at least one live in USPTO registry`
              : marks.length > 0
                ? `${marks.length} mark${marks.length === 1 ? "" : "s"} — all dead / abandoned`
                : "No USPTO record found for this exact spelling"}
          </span>
          {marks.length > 0 && (
            <button
              onClick={() => setOpen((v) => !v)}
              aria-expanded={open}
              style={{
                background: "transparent",
                border: "none",
                cursor: "pointer",
                display: "inline-flex",
                alignItems: "center",
                gap: 4,
                color: "var(--muted-fg)",
                fontSize: 11,
                fontWeight: 600,
                padding: 0,
              }}
            >
              {open ? "Hide" : "Show"} marks
              <ChevronDown
                size={12}
                style={{
                  transform: open ? "rotate(180deg)" : "none",
                  transition: "transform 0.15s",
                }}
              />
            </button>
          )}
        </div>
        {open && (
          <div style={{ display: "flex", flexDirection: "column", gap: 6, marginTop: 4 }}>
            {marks.map((m, idx) => (
              <div
                key={m.serialNumber ?? `${brand}-${idx}`}
                style={{
                  padding: "8px 10px",
                  background: "var(--card)",
                  border: "1px solid var(--border)",
                  borderRadius: 6,
                }}
              >
                <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
                  <span style={{ fontSize: 12.5, fontWeight: 700, color: "var(--fg)" }}>
                    {m.wordMark ?? "(no word mark)"}
                  </span>
                  {m.status && (
                    <span style={{ fontSize: 10.5, color: "var(--muted-fg)", textTransform: "uppercase", letterSpacing: "0.04em" }}>
                      {m.status}
                    </span>
                  )}
                </div>
                <div style={{ fontSize: 11, color: "var(--muted-fg)", marginTop: 4, lineHeight: 1.5 }}>
                  {m.owner && <>Owner: <span style={{ color: "var(--fg)" }}>{m.owner}</span> · </>}
                  {m.filingDate && <>Filed: {m.filingDate.slice(0, 10)} · </>}
                  {m.classes && m.classes.length > 0 && <>Classes: {m.classes.slice(0, 5).join(", ")}</>}
                </div>
                {m.tsdrUrl && (
                  <a
                    href={m.tsdrUrl}
                    target="_blank"
                    rel="noreferrer noopener"
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 4,
                      fontSize: 11,
                      color: ACCENT,
                      fontWeight: 600,
                      textDecoration: "none",
                      marginTop: 6,
                    }}
                  >
                    View on USPTO TSDR <ExternalLink size={10} />
                  </a>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

function RisksBlock({ risks }: { risks: string[] }) {
  return (
    <div>
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
        <AlertOctagon size={13} style={{ color: "#f59e0b" }} />
        <span style={dimLabel}>Naming risks</span>
      </div>
      <ul style={{ margin: 0, paddingLeft: 18, display: "flex", flexDirection: "column", gap: 4 }}>
        {risks.map((r, idx) => (
          <li
            key={idx}
            style={{
              fontSize: 12.5,
              color: "var(--fg)",
              lineHeight: 1.6,
            }}
          >
            {r}
          </li>
        ))}
      </ul>
    </div>
  )
}

function Callout({ tone, label, body }: { tone: "accent" | "warn"; label: string; body: string }) {
  const c = tone === "accent" ? { bg: "rgba(255,122,0,0.08)", border: "rgba(255,122,0,0.3)", fg: ACCENT } : { bg: "rgba(245,158,11,0.08)", border: "rgba(245,158,11,0.3)", fg: "#f59e0b" }
  return (
    <div
      style={{
        padding: "12px 16px",
        background: c.bg,
        border: `1px solid ${c.border}`,
        borderRadius: 10,
      }}
    >
      <div
        style={{
          fontSize: 10.5,
          fontWeight: 700,
          color: c.fg,
          textTransform: "uppercase",
          letterSpacing: "0.06em",
          marginBottom: 6,
        }}
      >
        {label}
      </div>
      <p style={{ fontSize: 13, color: "var(--fg)", margin: 0, lineHeight: 1.6 }}>{body}</p>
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
