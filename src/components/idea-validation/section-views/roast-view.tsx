"use client"

/**
 * Roast view — brutal narrative + tone toggle + punches.
 * ───────────────────────────────────────────────────────────────────────────
 * The headline output is the prose narrative. A tone toggle flips between
 * brutal and kind-alternative; the founder picks based on mood. Below: the
 * specific brutal points as numbered cards with severity bars + cited
 * sections.
 */

import { useState } from "react"
import { Flame, Heart, Crosshair, ArrowRight } from "lucide-react"
import type { RoastContent } from "@/lib/idea-validation/sections/roast"
import type { SectionViewProps } from "./registry"
import { ACCENT, IV, Eyebrow, StatusPill, Paragraph } from "./primitives"

type Severity = "minor" | "moderate" | "major"

const SEVERITY_PCT: Record<Severity, number> = {
  minor:    33,
  moderate: 66,
  major:    100,
}

export function RoastView({ content }: SectionViewProps) {
  const c = content as RoastContent | null
  const [tone, setTone] = useState<"brutal" | "kind">("brutal")
  if (!c) return null

  const body = tone === "brutal" ? c.text : c.kindAlternative

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      {/* Hero: thesis + tone toggle */}
      <div
        style={{
          background:   IV.card,
          border:       `1px solid ${IV.border}`,
          borderRadius: 16,
          padding:      "20px 24px",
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
            width:         110,
            height:        110,
            borderRadius:  "50%",
            background:    "radial-gradient(circle, rgba(255,122,0,0.10), transparent 70%)",
            pointerEvents: "none",
          }}
        />
        <div style={{ position: "relative" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, marginBottom: 10, flexWrap: "wrap" }}>
            <div style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
              {tone === "brutal" ? (
                <Flame size={14} style={{ color: ACCENT }} />
              ) : (
                <Heart size={14} style={{ color: ACCENT }} />
              )}
              <Eyebrow color={ACCENT}>{tone === "brutal" ? "The brutal read" : "The kind alternative"}</Eyebrow>
            </div>
            <ToneToggle tone={tone} onChange={setTone} />
          </div>
          {/* One-line thesis */}
          {c.oneLineThesis && (
            <div
              style={{
                fontSize:      18,
                fontWeight:    700,
                color:         IV.text,
                letterSpacing: "-0.02em",
                lineHeight:    1.4,
                marginBottom:  14,
              }}
            >
              &ldquo;{c.oneLineThesis}&rdquo;
            </div>
          )}
          {/* Body */}
          <div style={{ fontSize: 14, color: IV.text, lineHeight: 1.75 }}>
            <Paragraph>{body}</Paragraph>
          </div>
        </div>
      </div>

      {/* Brutal points */}
      {c.brutalPoints.length > 0 && (
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 12 }}>
            <Crosshair size={13} style={{ color: ACCENT }} />
            <Eyebrow>The specific punches · {c.brutalPoints.length}</Eyebrow>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            {c.brutalPoints.map((p, idx) => (
              <PunchCard key={idx} point={p} idx={idx} />
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

function ToneToggle({ tone, onChange }: { tone: "brutal" | "kind"; onChange: (t: "brutal" | "kind") => void }) {
  return (
    <div
      role="tablist"
      style={{
        display:      "inline-flex",
        padding:      2,
        background:   IV.bg,
        border:       `1px solid ${IV.border}`,
        borderRadius: 99,
        gap:          2,
      }}
    >
      {(["brutal", "kind"] as const).map((opt) => {
        const active = tone === opt
        return (
          <button
            key={opt}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(opt)}
            style={{
              padding:      "5px 12px",
              fontSize:     11,
              fontWeight:   700,
              border:       "none",
              borderRadius: 99,
              background:   active ? "rgba(255,122,0,0.12)" : "transparent",
              color:        active ? ACCENT : IV.muted,
              cursor:       "pointer",
              textTransform:"uppercase",
              letterSpacing:"0.05em",
              fontFamily:   "inherit",
              transition:   "all 0.15s ease",
            }}
          >
            {opt}
          </button>
        )
      })}
    </div>
  )
}

function PunchCard({
  point,
  idx,
}: {
  point: RoastContent["brutalPoints"][number]
  idx: number
}) {
  const sev = SEVERITY_PCT[point.severity as Severity] ?? 66
  return (
    <div
      style={{
        padding:      "14px 18px",
        background:   IV.card,
        border:       `1px solid ${IV.border}`,
        borderRadius: 12,
        display:      "flex",
        gap:          14,
        boxShadow:    "0 1px 3px rgba(0,0,0,0.06), inset 0 1px 0 rgba(255,255,255,0.04)",
      }}
    >
      <div
        style={{
          fontSize:           18,
          fontWeight:         800,
          color:              ACCENT,
          letterSpacing:      "-0.02em",
          minWidth:           24,
          fontVariantNumeric: "tabular-nums",
          lineHeight:         1,
          paddingTop:         2,
        }}
      >
        {idx + 1}
      </div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div
          style={{
            display:        "flex",
            alignItems:     "baseline",
            justifyContent: "space-between",
            gap:            10,
            flexWrap:       "wrap",
          }}
        >
          <span style={{ fontSize: 13.5, color: IV.text, lineHeight: 1.6, fontWeight: 500 }}>
            {point.point}
          </span>
          <StatusPill
            tone={point.severity === "major" ? "error" : point.severity === "moderate" ? "warning" : "neutral"}
            size="sm"
          >
            {point.severity}
          </StatusPill>
        </div>
        {/* Severity bar */}
        <div
          style={{
            marginTop:    8,
            height:       3,
            background:   IV.bg,
            borderRadius: 99,
            overflow:     "hidden",
          }}
        >
          <div
            style={{
              height:     "100%",
              width:      `${sev}%`,
              background: ACCENT,
              opacity:    point.severity === "minor" ? 0.35 : point.severity === "moderate" ? 0.6 : 1,
            }}
          />
        </div>
        {point.citedSection && (
          <div
            style={{
              fontSize:    10.5,
              color:       IV.muted,
              marginTop:   8,
              display:     "inline-flex",
              alignItems:  "center",
              gap:         4,
              fontStyle:   "italic",
            }}
          >
            From <ArrowRight size={9} style={{ color: ACCENT }} />
            <span style={{ color: IV.sub, fontWeight: 600, fontStyle: "normal" }}>{point.citedSection}</span>
          </div>
        )}
      </div>
    </div>
  )
}
