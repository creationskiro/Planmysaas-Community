"use client"

/**
 * Customer Personas view — premium persona card grid.
 * ───────────────────────────────────────────────────────────────────────────
 * Each persona renders as a card with: name + role badge, snapshot, pain
 * points with severity dots, JTBD as chips, current workaround callout,
 * buying triggers, outreach channels, and the anti-persona note.
 * Primary-persona pick gets highlighted at the top.
 */

import { Users, Target, Zap, MessageCircle, AlertCircle, UserX, Wrench } from "lucide-react"
import type { CustomerPersonasContent } from "@/lib/idea-validation/sections/customer-personas"
import type { SectionViewProps } from "./registry"
import {
  ACCENT, IV, Eyebrow, StatusPill, ChipList, Callout, Paragraph,
} from "./primitives"

type Severity = "low" | "medium" | "high" | "critical"

const SEVERITY_VISUAL: Record<Severity, { fg: string; bg: string; label: string }> = {
  low:      { fg: "#94a3b8", bg: "rgba(148,163,184,0.10)", label: "Low" },
  medium:   { fg: "#f59e0b", bg: "rgba(245,158,11,0.10)",  label: "Medium" },
  high:     { fg: "#ea580c", bg: "rgba(234,88,12,0.10)",   label: "High" },
  critical: { fg: "#dc2626", bg: "rgba(220,38,38,0.10)",   label: "Critical" },
}

export function CustomerPersonasView({ content }: SectionViewProps) {
  const c = content as CustomerPersonasContent | null
  if (!c) return null

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      {/* Primary persona pick */}
      {c.primaryPersona && (
        <Callout tone="accent" title="Primary persona to chase first" icon={Target}>
          <div style={{ fontSize: 14, fontWeight: 700, color: IV.text, marginBottom: 6 }}>
            {c.primaryPersona}
          </div>
          {c.primaryRationale && <Paragraph>{c.primaryRationale}</Paragraph>}
        </Callout>
      )}

      {/* Persona cards */}
      <div>
        <Eyebrow style={{ marginBottom: 10 }}>
          {c.personas.length} persona{c.personas.length === 1 ? "" : "s"}
        </Eyebrow>
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          {c.personas.map((p, idx) => (
            <PersonaCard key={idx} persona={p} idx={idx} isPrimary={p.name === c.primaryPersona} />
          ))}
        </div>
      </div>
    </div>
  )
}

function PersonaCard({
  persona,
  idx,
  isPrimary,
}: {
  persona: CustomerPersonasContent["personas"][number]
  idx: number
  isPrimary: boolean
}) {
  return (
    <div
      style={{
        background:   IV.card,
        border:       `1px solid ${isPrimary ? "rgba(255,122,0,0.4)" : IV.border}`,
        borderRadius: 12,
        overflow:     "hidden",
        position:     "relative",
        boxShadow:    isPrimary ? "0 0 24px -10px rgba(255,122,0,0.4)" : "none",
      }}
    >
      {isPrimary && (
        <div
          style={{
            position:      "absolute",
            top:           -30,
            right:         -30,
            width:         100,
            height:        100,
            borderRadius:  "50%",
            background:    "radial-gradient(circle, rgba(255,122,0,0.15), transparent 70%)",
            pointerEvents: "none",
          }}
        />
      )}

      {/* Header band */}
      <div
        style={{
          padding:        "14px 18px",
          borderBottom:   `1px solid ${IV.border}`,
          background:     isPrimary ? "rgba(255,122,0,0.04)" : IV.bg,
          display:        "flex",
          alignItems:     "center",
          justifyContent: "space-between",
          gap:            12,
          position:       "relative",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 12, minWidth: 0, flex: 1 }}>
          <div
            style={{
              width:           36,
              height:          36,
              borderRadius:    8,
              background:      isPrimary ? "rgba(255,122,0,0.15)" : "var(--muted)",
              color:           isPrimary ? ACCENT : IV.muted,
              display:         "flex",
              alignItems:      "center",
              justifyContent:  "center",
              flexShrink:      0,
              fontSize:        14,
              fontWeight:      800,
              letterSpacing:   "-0.02em",
            }}
          >
            <Users size={16} />
          </div>
          <div style={{ minWidth: 0 }}>
            <div
              style={{
                fontSize:      15,
                fontWeight:    700,
                color:         IV.text,
                letterSpacing: "-0.01em",
                marginBottom:  3,
              }}
            >
              {persona.name}
            </div>
            <div style={{ fontSize: 12, color: IV.sub, lineHeight: 1.4 }}>
              {persona.role}
            </div>
          </div>
        </div>
        {isPrimary && (
          <StatusPill tone="accent" size="sm">
            Primary
          </StatusPill>
        )}
      </div>

      <div style={{ padding: "16px 18px", display: "flex", flexDirection: "column", gap: 14 }}>
        {/* Snapshot */}
        {persona.snapshot && <Paragraph>{persona.snapshot}</Paragraph>}

        {/* Pain points */}
        {persona.painPoints.length > 0 && (
          <div>
            <Eyebrow style={{ marginBottom: 8 }}>
              Pain points · {persona.painPoints.length}
            </Eyebrow>
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              {persona.painPoints.map((pain, i) => {
                const sev = SEVERITY_VISUAL[pain.severity as Severity] ?? SEVERITY_VISUAL.medium
                return (
                  <div
                    key={i}
                    style={{
                      display:      "flex",
                      gap:          10,
                      alignItems:   "flex-start",
                      padding:      "10px 12px",
                      background:   IV.bg,
                      border:       `1px solid ${IV.border}`,
                      borderRadius: 8,
                    }}
                  >
                    <div
                      style={{
                        width:        6,
                        height:       6,
                        minWidth:     6,
                        borderRadius: "50%",
                        background:   sev.fg,
                        boxShadow:    `0 0 0 3px ${sev.bg}`,
                        marginTop:    7,
                      }}
                    />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
                        <span style={{ fontSize: 13, color: IV.text, lineHeight: 1.55, fontWeight: 500 }}>
                          {pain.pain}
                        </span>
                        <span style={{ fontSize: 10, fontWeight: 700, color: sev.fg, textTransform: "uppercase", letterSpacing: "0.04em" }}>
                          {sev.label}
                        </span>
                      </div>
                      {pain.evidence && (
                        <div style={{ fontSize: 11.5, color: IV.sub, marginTop: 4, lineHeight: 1.5, fontStyle: "italic" }}>
                          {pain.evidence}
                        </div>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        )}

        {/* JTBD */}
        {persona.jobsToBeDone.length > 0 && (
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
              <Target size={12} style={{ color: IV.muted }} />
              <Eyebrow>Jobs to be done</Eyebrow>
            </div>
            <ChipList items={persona.jobsToBeDone} />
          </div>
        )}

        {/* Current workaround */}
        {persona.currentWorkaround && (
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
              <Wrench size={12} style={{ color: IV.muted }} />
              <Eyebrow>What they use today (the workaround we displace)</Eyebrow>
            </div>
            <Paragraph>{persona.currentWorkaround}</Paragraph>
          </div>
        )}

        {/* Buying triggers */}
        {persona.buyingTriggers.length > 0 && (
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
              <Zap size={12} style={{ color: ACCENT }} />
              <Eyebrow color={ACCENT}>Buying triggers</Eyebrow>
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
              {persona.buyingTriggers.map((t, i) => (
                <div key={i} style={{ fontSize: 12.5, color: IV.text, lineHeight: 1.6, paddingLeft: 14, position: "relative" }}>
                  <span style={{ position: "absolute", left: 0, top: 9, width: 6, height: 1, background: ACCENT }} />
                  {t}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Channels */}
        {persona.channels.length > 0 && (
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
              <MessageCircle size={12} style={{ color: IV.muted }} />
              <Eyebrow>Where to reach them</Eyebrow>
            </div>
            <ChipList items={persona.channels} />
          </div>
        )}

        {/* Anti-persona */}
        {persona.antiPersona && (
          <Callout tone="warning" title="Anti-persona — looks similar, NOT a fit" icon={UserX}>
            {persona.antiPersona}
          </Callout>
        )}
      </div>
    </div>
  )
}
