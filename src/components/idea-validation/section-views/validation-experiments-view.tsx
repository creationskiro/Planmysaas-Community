"use client"

/**
 * Validation Experiments view — experiment cards + roadmap timeline + decision tree.
 * ───────────────────────────────────────────────────────────────────────────
 * Hero shows total runtime + cost. Below: experiments as expandable cards
 * with hypothesis, method, runtime, cost, success metric, derisks, abort
 * signal, and three-branch outcome ladder (ifPass / ifFail / ifUnclear).
 * Execution order rendered as a numbered timeline. Decision tree gets its
 * own callout for the post-experiment branching logic.
 */

import { useState } from "react"
import {
  FlaskConical, Clock, DollarSign, Target, ChevronDown, ArrowRight,
  CheckCircle2, XCircle, HelpCircle, Shield, Zap, Map,
} from "lucide-react"
import type { ValidationExperimentsContent } from "@/lib/idea-validation/sections/validation-experiments"
import type { SectionViewProps } from "./registry"
import {
  ACCENT, IV, Eyebrow, Callout, Paragraph, KPIStat,
} from "./primitives"

/** Coerce a possibly-absent numeric field to a safe number. Section content is
 *  model-generated, so any individual field can be missing or the wrong type —
 *  and a bare `.toLocaleString()` on one of those takes the whole page down. */
const num = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? v : 0)

export function ValidationExperimentsView({ content }: SectionViewProps) {
  const c = content as Partial<ValidationExperimentsContent> | null
  if (!c) return null

  // Same defence the experiments list below already has: a report that
  // arrived without this array used to take the whole section down.
  const executionOrder = Array.isArray(c.executionOrder) ? c.executionOrder : []

  // ── Totals are derived, never read from the payload ──────────────────
  // The v2 generator emitted `totalCostUsd` / `totalRuntimeWeeks` alongside
  // the experiments; the v3 generator emits only the experiments. Reading
  // them straight off the content crashed every v3 report the moment this
  // view rendered — `undefined.toLocaleString()` — which is how a real
  // customer's shared report (/r/…) died in production on 4 Sep 2026.
  //
  // Deriving is also simply more correct: both figures are sums over the
  // experiments, and a sum is not something worth asking a language model
  // for when we are holding the addends. If the generator ever supplies its
  // own totals again they are used, but nothing depends on them arriving.
  const experiments = Array.isArray(c.experiments) ? c.experiments : []

  const totalCostUsd = typeof c.totalCostUsd === "number"
    ? c.totalCostUsd
    : experiments.reduce((sum, e) => sum + num(e?.costEstimate), 0)

  const totalRuntimeWeeks = typeof c.totalRuntimeWeeks === "number"
    ? c.totalRuntimeWeeks
    : Math.max(1, Math.ceil(experiments.reduce((sum, e) => sum + num(e?.runtimeDays), 0) / 7))

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      {/* KPI hero */}
      <div
        style={{
          display:             "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
          gap:                 10,
        }}
      >
        <KPIStat
          label="Experiments"
          value={experiments.length}
          icon={FlaskConical}
        />
        <KPIStat
          label="Total runtime"
          value={`${totalRuntimeWeeks}w`}
          icon={Clock}
          sub={`Sequenced over ${totalRuntimeWeeks} week${totalRuntimeWeeks === 1 ? "" : "s"}`}
        />
        <KPIStat
          label="Total cost"
          value={totalCostUsd === 0 ? "Free" : `$${totalCostUsd.toLocaleString()}`}
          icon={DollarSign}
          sub="Money cost only — your time is extra"
        />
      </div>

      {/* Takeaway */}
      {c.takeaway && (
        <Callout tone="accent" title="Experimentation thesis" icon={Zap}>
          <Paragraph>{c.takeaway}</Paragraph>
        </Callout>
      )}

      {/* Execution order timeline */}
      {executionOrder.length > 0 && (
        <div
          style={{
            background:   IV.card,
            border:       `1px solid ${IV.border}`,
            borderRadius: 14,
            padding:      "16px 18px",
            boxShadow:    "0 1px 3px rgba(0,0,0,0.06), inset 0 1px 0 rgba(255,255,255,0.04)",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 14 }}>
            <Map size={13} style={{ color: ACCENT }} />
            <Eyebrow>Execution order · run in this sequence</Eyebrow>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 8, position: "relative" }}>
            <div
              style={{
                position:   "absolute",
                left:       14,
                top:        12,
                bottom:     12,
                width:      2,
                background: IV.border,
              }}
            />
            {executionOrder.map((name, idx) => (
              <div
                key={idx}
                style={{
                  display:    "flex",
                  gap:        14,
                  alignItems: "center",
                  position:   "relative",
                }}
              >
                <div
                  style={{
                    width:           30,
                    height:          30,
                    borderRadius:    "50%",
                    background:      "rgba(255,122,0,0.10)",
                    border:          `2px solid ${ACCENT}`,
                    display:         "flex",
                    alignItems:      "center",
                    justifyContent:  "center",
                    fontSize:        11,
                    fontWeight:      800,
                    color:           ACCENT,
                    flexShrink:      0,
                    position:        "relative",
                    zIndex:          1,
                    boxShadow:       `0 0 0 4px ${IV.card}`,
                    fontVariantNumeric: "tabular-nums",
                  }}
                >
                  {idx + 1}
                </div>
                <span style={{ fontSize: 13, fontWeight: 600, color: IV.text, lineHeight: 1.5 }}>
                  {name}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Experiment detail cards */}
      {experiments.length > 0 && (
        <div>
          <Eyebrow style={{ marginBottom: 10 }}>Experiment details</Eyebrow>
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            {experiments.map((exp, idx) => (
              <ExperimentCard key={idx} exp={exp} idx={idx} />
            ))}
          </div>
        </div>
      )}

      {/* Decision tree */}
      {c.decisionTree && (
        <Callout tone="neutral" title="Decision tree · after all experiments" icon={Target}>
          <Paragraph>{c.decisionTree}</Paragraph>
        </Callout>
      )}
    </div>
  )
}

function ExperimentCard({
  exp,
  idx,
}: {
  exp: ValidationExperimentsContent["experiments"][number]
  idx: number
}) {
  const [open, setOpen] = useState(false)
  return (
    <div
      style={{
        background:   IV.card,
        border:       `1px solid ${IV.border}`,
        borderRadius: 12,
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
          padding:    "14px 16px",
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
        <div
          style={{
            width:          30,
            height:         30,
            borderRadius:   8,
            background:     "rgba(255,122,0,0.10)",
            display:        "flex",
            alignItems:     "center",
            justifyContent: "center",
            flexShrink:     0,
          }}
        >
          <FlaskConical size={13} style={{ color: ACCENT }} />
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 13.5, fontWeight: 700, color: IV.text, lineHeight: 1.4 }}>
            {exp.name}
          </div>
          <div style={{ display: "flex", gap: 14, fontSize: 11, color: IV.muted, marginTop: 4, fontVariantNumeric: "tabular-nums" }}>
            <span>
              <Clock size={9} style={{ marginRight: 3, verticalAlign: "-1px" }} />
              {exp.runtimeDays}d
            </span>
            <span>
              <DollarSign size={9} style={{ marginRight: 3, verticalAlign: "-1px" }} />
              {num(exp.costEstimate) === 0 ? "Free" : `$${num(exp.costEstimate).toLocaleString()}`}
            </span>
            <span>
              Week <strong style={{ color: IV.text, fontWeight: 700 }}>{exp.startWeek}</strong>
            </span>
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
        <div
          style={{
            padding:      "16px 18px",
            borderTop:    `1px solid ${IV.border}`,
            background:   IV.bg,
            display:      "flex",
            flexDirection:"column",
            gap:          12,
          }}
        >
          {/* Hypothesis */}
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 4 }}>
              <Target size={11} style={{ color: ACCENT }} />
              <Eyebrow color={ACCENT}>Hypothesis · falsifiable</Eyebrow>
            </div>
            <p style={{ margin: 0, fontSize: 13, color: IV.text, lineHeight: 1.6, fontWeight: 500 }}>
              {exp.hypothesis}
            </p>
          </div>

          {/* Method + success metric grid */}
          <div
            style={{
              display:             "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))",
              gap:                 10,
            }}
          >
            <Section eyebrow="Method">{exp.method}</Section>
            <Section eyebrow="Success metric · the line">{exp.successMetric}</Section>
          </div>

          {/* Abort signal */}
          {exp.abortSignal && (
            <Section eyebrow="Abort signal · stop early if you see this">
              {exp.abortSignal}
            </Section>
          )}

          {/* Three-branch outcome ladder */}
          <div>
            <Eyebrow style={{ marginBottom: 8 }}>If outcome is…</Eyebrow>
            <div
              style={{
                display:             "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
                gap:                 8,
              }}
            >
              <OutcomeCell tone="success" icon={CheckCircle2} label="Pass">{exp.ifPass}</OutcomeCell>
              <OutcomeCell tone="error"   icon={XCircle}      label="Fail">{exp.ifFail}</OutcomeCell>
              <OutcomeCell tone="neutral" icon={HelpCircle}   label="Unclear">{exp.ifUnclear}</OutcomeCell>
            </div>
          </div>

          {/* Derisks */}
          {exp.derisks.length > 0 && (
            <div>
              <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 6 }}>
                <Shield size={11} style={{ color: IV.success }} />
                <Eyebrow color={IV.success}>Derisks · {exp.derisks.length}</Eyebrow>
              </div>
              <ul style={{ margin: 0, paddingLeft: 18, display: "flex", flexDirection: "column", gap: 4 }}>
                {exp.derisks.map((r, i) => (
                  <li key={i} style={{ fontSize: 12.5, color: IV.text, lineHeight: 1.55 }}>{r}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

function Section({ eyebrow, children }: { eyebrow: string; children: React.ReactNode }) {
  return (
    <div>
      <Eyebrow style={{ marginBottom: 4 }}>{eyebrow}</Eyebrow>
      <p style={{ margin: 0, fontSize: 12, color: IV.text, lineHeight: 1.6 }}>{children}</p>
    </div>
  )
}

function OutcomeCell({
  tone,
  icon: Icon,
  label,
  children,
}: {
  tone: "success" | "error" | "neutral"
  icon: React.ComponentType<{ size?: number; style?: React.CSSProperties }>
  label: string
  children: React.ReactNode
}) {
  const colors = {
    success: { fg: IV.success, bg: "rgba(91,184,122,0.06)",  border: "rgba(91,184,122,0.22)" },
    error:   { fg: IV.error,   bg: "rgba(224,122,122,0.06)", border: "rgba(224,122,122,0.24)" },
    neutral: { fg: IV.muted,   bg: IV.card,                  border: IV.border },
  }[tone]
  return (
    <div
      style={{
        padding:      "10px 12px",
        background:   colors.bg,
        border:       `1px solid ${colors.border}`,
        borderRadius: 8,
        display:      "flex",
        flexDirection:"column",
        gap:          6,
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
        <Icon size={11} style={{ color: colors.fg }} />
        <span
          style={{
            fontSize:      10,
            fontWeight:    800,
            color:         colors.fg,
            textTransform: "uppercase",
            letterSpacing: "0.05em",
          }}
        >
          {label}
        </span>
        <ArrowRight size={9} style={{ color: colors.fg, marginLeft: "auto" }} />
      </div>
      <div style={{ fontSize: 12, color: IV.text, lineHeight: 1.55 }}>{children}</div>
    </div>
  )
}
