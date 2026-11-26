"use client"

/**
 * Jobs-To-Be-Done view — job cards with 4-forces breakdown + switch interview.
 * ───────────────────────────────────────────────────────────────────────────
 * Each job renders as a card with: the JTBD statement at top, the 4-forces
 * grid (push / pull / anxiety / habit) below, then context + trigger event.
 * Dominant force gets an accent treatment so the founder sees which way the
 * adoption physics tilt. Below the jobs: the switch-interview script.
 */

import { useState } from "react"
import {
  Target, ArrowRight, ArrowLeft, AlertTriangle, Anchor, Sparkles, ChevronDown, Mic,
} from "lucide-react"
import type { JtbdAnalysisContent } from "@/lib/idea-validation/sections/jtbd-analysis"
import type { SectionViewProps } from "./registry"
import {
  ACCENT, IV, Eyebrow, StatusPill, Callout, Paragraph,
} from "./primitives"

type Force = "push" | "pull" | "anxiety" | "habit"
type Shape = "episodic" | "habitual" | "background"

interface ForceMeta {
  key: Force
  label: string
  blurb: string
  icon: React.ComponentType<{ size?: number; style?: React.CSSProperties }>
  good: boolean // true = drives ADOPTION; false = resists
}

const FORCES: ForceMeta[] = [
  { key: "push",    label: "Push",    blurb: "Pain pushing them OUT of the current state",  icon: ArrowRight,    good: true  },
  { key: "pull",    label: "Pull",    blurb: "Attraction toward your solution",             icon: Sparkles,      good: true  },
  { key: "anxiety", label: "Anxiety", blurb: "Fear of switching (FUD)",                     icon: AlertTriangle, good: false },
  { key: "habit",   label: "Habit",   blurb: "Inertia of the current state",                icon: Anchor,        good: false },
]

const SHAPE_LABEL: Record<Shape, string> = {
  episodic:   "Episodic · pulled off the shelf for a specific moment",
  habitual:   "Habitual · woven into a recurring workflow",
  background: "Background · always-on, low-frequency salience",
}

export function JtbdAnalysisView({ content }: SectionViewProps) {
  const c = content as JtbdAnalysisContent | null
  if (!c) return null
  const dominant = c.dominantForce as Force
  const dominantMeta = FORCES.find((f) => f.key === dominant) ?? FORCES[0]

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      {/* Dominant-force hero */}
      <div
        style={{
          background:   IV.card,
          border:       `1px solid ${IV.border}`,
          borderRadius: 16,
          padding:      "18px 22px",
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
          <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 10 }}>
            <Eyebrow color={ACCENT}>Dominant adoption force</Eyebrow>
            <StatusPill tone={dominantMeta.good ? "accent" : "warning"} size="md">
              {dominantMeta.label.toUpperCase()}
            </StatusPill>
          </div>
          {c.productImplication && <Paragraph>{c.productImplication}</Paragraph>}
        </div>
      </div>

      {/* Job cards */}
      {c.jobs.length > 0 && (
        <div>
          <Eyebrow style={{ marginBottom: 10 }}>Jobs · {c.jobs.length}</Eyebrow>
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            {c.jobs.map((job, idx) => (
              <JobCard key={idx} job={job} idx={idx} dominant={dominant} />
            ))}
          </div>
        </div>
      )}

      {/* Switch interview script */}
      {c.switchInterview && c.switchInterview.questions.length > 0 && (
        <SwitchInterviewBlock interview={c.switchInterview} />
      )}
    </div>
  )
}

function JobCard({
  job,
  idx,
  dominant,
}: {
  job: JtbdAnalysisContent["jobs"][number]
  idx: number
  dominant: Force
}) {
  return (
    <div
      style={{
        background:   IV.card,
        border:       `1px solid ${IV.border}`,
        borderRadius: 14,
        padding:      "16px 18px",
        boxShadow:    "0 1px 3px rgba(0,0,0,0.06), inset 0 1px 0 rgba(255,255,255,0.04)",
        display:      "flex",
        flexDirection:"column",
        gap:          14,
      }}
    >
      {/* JTBD statement */}
      <div style={{ display: "flex", gap: 14 }}>
        <div
          style={{
            width:        30,
            height:       30,
            borderRadius: 8,
            background:   "rgba(255,122,0,0.10)",
            display:      "flex",
            alignItems:   "center",
            justifyContent:"center",
            flexShrink:   0,
            color:        ACCENT,
            fontSize:     12,
            fontWeight:   800,
          }}
        >
          {idx + 1}
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <Eyebrow style={{ marginBottom: 4 }}>The job</Eyebrow>
          <p style={{ margin: 0, fontSize: 14, fontWeight: 600, color: IV.text, lineHeight: 1.55 }}>
            {job.statement}
          </p>
        </div>
      </div>

      {/* 4-forces grid */}
      <div>
        <Eyebrow style={{ marginBottom: 8 }}>4 forces of progress (Moesta frame)</Eyebrow>
        <div
          style={{
            display:             "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
            gap:                 8,
          }}
        >
          {FORCES.map((f) => (
            <ForceCell key={f.key} meta={f} value={job.forces[f.key]} isDominant={f.key === dominant} />
          ))}
        </div>
      </div>

      {/* Context + trigger */}
      <div
        style={{
          display:             "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))",
          gap:                 10,
        }}
      >
        {job.context && (
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 4 }}>
              <Target size={11} style={{ color: IV.muted }} />
              <Eyebrow>Firing context</Eyebrow>
            </div>
            <p style={{ margin: 0, fontSize: 12, color: IV.text, lineHeight: 1.6 }}>{job.context}</p>
          </div>
        )}
        {job.triggerEvent && (
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 4 }}>
              <Sparkles size={11} style={{ color: ACCENT }} />
              <Eyebrow color={ACCENT}>Trigger event</Eyebrow>
            </div>
            <p style={{ margin: 0, fontSize: 12, color: IV.text, lineHeight: 1.6 }}>{job.triggerEvent}</p>
          </div>
        )}
      </div>

      {/* Shape */}
      <div
        style={{
          fontSize:   11,
          color:      IV.muted,
          paddingTop: 8,
          borderTop:  `1px dashed ${IV.border}`,
        }}
      >
        <span style={{ fontWeight: 700, color: IV.sub }}>Shape:</span>{" "}
        {SHAPE_LABEL[job.shape as Shape] ?? job.shape}
      </div>
    </div>
  )
}

function ForceCell({
  meta,
  value,
  isDominant,
}: {
  meta: ForceMeta
  value: string
  isDominant: boolean
}) {
  const Icon = meta.icon
  return (
    <div
      style={{
        padding:      "10px 12px",
        background:   isDominant ? "rgba(255,122,0,0.06)" : IV.bg,
        border:       `1px solid ${isDominant ? "rgba(255,122,0,0.30)" : IV.border}`,
        borderRadius: 8,
        display:      "flex",
        flexDirection:"column",
        gap:          6,
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
        <Icon size={11} style={{ color: isDominant ? ACCENT : IV.muted }} />
        <span
          style={{
            fontSize:      10,
            fontWeight:    800,
            color:         isDominant ? ACCENT : IV.muted,
            textTransform: "uppercase",
            letterSpacing: "0.06em",
          }}
        >
          {meta.label}
        </span>
        {isDominant && (
          <span style={{ marginLeft: "auto", fontSize: 9, color: ACCENT, fontWeight: 700 }}>
            DOMINANT
          </span>
        )}
      </div>
      <div style={{ fontSize: 10.5, color: IV.muted, lineHeight: 1.4, fontStyle: "italic" }}>
        {meta.blurb}
      </div>
      <div style={{ fontSize: 12, color: IV.text, lineHeight: 1.55 }}>
        {value}
      </div>
    </div>
  )
}

function SwitchInterviewBlock({
  interview,
}: {
  interview: JtbdAnalysisContent["switchInterview"]
}) {
  const [open, setOpen] = useState(false)
  return (
    <div
      style={{
        background:   IV.card,
        border:       `1px solid ${IV.border}`,
        borderRadius: 14,
        overflow:     "hidden",
        boxShadow:    "0 1px 3px rgba(0,0,0,0.06), inset 0 1px 0 rgba(255,255,255,0.04)",
      }}
    >
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        style={{
          width:      "100%",
          padding:    "14px 18px",
          background: "transparent",
          border:     "none",
          cursor:     "pointer",
          textAlign:  "left",
          fontFamily: "inherit",
          display:    "flex",
          alignItems: "center",
          gap:        12,
        }}
      >
        <Mic size={14} style={{ color: ACCENT, flexShrink: 0 }} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 13, fontWeight: 700, color: IV.text }}>
            Switch interview script ({interview.questions.length} questions)
          </div>
          <div style={{ fontSize: 11, color: IV.muted, marginTop: 2 }}>
            Re-Wired Group format — uncovers the REAL switch story
          </div>
        </div>
        <ChevronDown
          size={13}
          style={{
            color:      IV.muted,
            transform:  open ? "rotate(180deg)" : "none",
            transition: "transform 0.15s",
            flexShrink: 0,
          }}
        />
      </button>
      {open && (
        <div style={{ padding: "0 18px 16px", borderTop: `1px solid ${IV.border}`, paddingTop: 14, display: "flex", flexDirection: "column", gap: 14 }}>
          {interview.recruitingBrief && (
            <Callout tone="accent" title="Recruiting brief — who + how" icon={Target}>
              {interview.recruitingBrief}
            </Callout>
          )}

          <div>
            <Eyebrow style={{ marginBottom: 8 }}>Questions · in order</Eyebrow>
            <ol style={{ margin: 0, padding: 0, listStyle: "none", display: "flex", flexDirection: "column", gap: 8 }}>
              {interview.questions.map((q, idx) => (
                <li
                  key={idx}
                  style={{
                    display:    "flex",
                    gap:        12,
                    padding:    "10px 14px",
                    background: IV.bg,
                    border:     `1px solid ${IV.border}`,
                    borderRadius: 8,
                  }}
                >
                  <span
                    style={{
                      fontSize:           11,
                      fontWeight:         800,
                      color:              ACCENT,
                      minWidth:           20,
                      fontVariantNumeric: "tabular-nums",
                    }}
                  >
                    Q{idx + 1}
                  </span>
                  <span style={{ fontSize: 12.5, color: IV.text, lineHeight: 1.6 }}>{q}</span>
                </li>
              ))}
            </ol>
          </div>

          {interview.disqualifiers.length > 0 && (
            <div>
              <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
                <ArrowLeft size={11} style={{ color: IV.warning }} />
                <Eyebrow color={IV.warning}>Disqualifying answers · skip these prospects</Eyebrow>
              </div>
              <ul style={{ margin: 0, paddingLeft: 18, display: "flex", flexDirection: "column", gap: 4 }}>
                {interview.disqualifiers.map((d, idx) => (
                  <li key={idx} style={{ fontSize: 12.5, color: IV.text, lineHeight: 1.6 }}>{d}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
