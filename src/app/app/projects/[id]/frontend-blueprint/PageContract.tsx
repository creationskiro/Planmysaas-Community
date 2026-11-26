"use client"

// ────────────────────────────────────────────────────────────────────────────
// The part of a page spec that decides whether it can actually be built.
//
// Components and data needs describe the happy path. Everything here is what a
// team discovers two weeks in: what the screen shows before data arrives, what
// it says when there is nothing, what a delete warns about, what happens at
// 390px, and which assertions prove it works.
//
// Blueprints generated before this existed have none of these fields, so every
// block renders only when its data is there and the old free-text accessibility
// and performance notes are still shown underneath as a fallback.
// ────────────────────────────────────────────────────────────────────────────

import {
  Loader2, Inbox, AlertTriangle, Trash2, Eye, Smartphone,
  MessageSquare, Gauge, CheckCircle2, Sparkles, Zap,
} from "lucide-react"

const C = {
  text: "var(--fg)",
  sub: "var(--fg-secondary, var(--muted-fg))",
  muted: "var(--muted-fg)",
  border: "var(--border)",
}

function Block({ title, icon: Icon, accent, children }: {
  title: string; icon: any; accent: string; children: React.ReactNode
}) {
  return (
    <section style={{ border: `1px solid ${C.border}`, borderRadius: 9, overflow: "hidden" }}>
      <header style={{
        display: "flex", alignItems: "center", gap: 7, padding: "8px 11px",
        borderBottom: `1px solid ${C.border}`, backgroundColor: "var(--bg)",
      }}>
        <Icon style={{ width: 13, height: 13, color: accent }} />
        <h4 style={{ fontSize: 11, fontWeight: 700, color: C.text, letterSpacing: "0.02em" }}>{title}</h4>
      </header>
      <div style={{ padding: "10px 11px", display: "flex", flexDirection: "column", gap: 8 }}>{children}</div>
    </section>
  )
}

function Row({ label, value }: { label: string; value?: string }) {
  if (!value) return null
  return (
    <div style={{ display: "flex", gap: 8, alignItems: "baseline" }}>
      <span style={{ fontSize: 10, fontWeight: 700, color: C.muted, textTransform: "uppercase", letterSpacing: "0.06em", minWidth: 72, flexShrink: 0 }}>{label}</span>
      <span style={{ fontSize: 12, color: C.sub, lineHeight: 1.55 }}>{value}</span>
    </div>
  )
}

function Bullets({ items, color }: { items?: unknown; color: string }) {
  const list = Array.isArray(items) ? items.filter(i => typeof i === "string" && i.trim()) : []
  if (!list.length) return null
  return (
    <ul style={{ margin: 0, padding: 0, listStyle: "none", display: "flex", flexDirection: "column", gap: 4 }}>
      {list.map((item, i) => (
        <li key={i} style={{ display: "flex", gap: 7, fontSize: 12, color: C.sub, lineHeight: 1.55 }}>
          <span style={{ color, flexShrink: 0 }}>•</span>{String(item)}
        </li>
      ))}
    </ul>
  )
}

/** The old blueprints stored `states` as ["loading","empty","error"]. */
function isLegacyStates(states: unknown): states is string[] {
  return Array.isArray(states)
}

function getUiUxStandards(n: any) {
  const custom = n?.uiUxStandards
  return {
    overlayProtection: custom?.overlayProtection ?? "Floating actions & navigation over media use protective glass pills (bg-background/80 backdrop-blur-md border border-border/40) for 100% legibility on all backgrounds.",
    trustPlacement: custom?.trustPlacement ?? "Ratings, verified social proof, and status signals are anchored directly adjacent to the primary title for immediate trust validation.",
    ctaDynamics: custom?.ctaDynamics ?? "Primary actions sit beside quantity/tier selectors, use sentence case, and dynamically render calculated totals inside the button (e.g. 'Action • $Total').",
    mobilePattern: custom?.mobilePattern ?? "Sticky bottom action bar on mobile viewports (<768px); scrollable card architecture where title transitions into a sticky top header on deep scroll.",
    frictionReduction: custom?.frictionReduction ?? "1-tap predefined chips for common quantities/tiers alongside custom steppers to eliminate repetitive tapping friction.",
    visualHygiene: custom?.visualHygiene ?? "Strict 24px grid alignment, single curated typeface family with body line-height >= 1.5, whisper-soft dividers (border-border/40), and zero redundant label prefixes.",
    smartDefaults: custom?.smartDefaults ?? "Pre-fills common choices and active result counts; converts blank-form intimidation into effortless 'scan and adjust'.",
    goalGradient: custom?.goalGradient ?? "Onboarding/progress never starts at 0%; initialization is counted as Step 1 (progress >= 20%) to build immediate momentum.",
    reciprocity: custom?.reciprocity ?? "Delivers a genuine utility/analysis preview first, transforming sign-up/upgrade gates into a natural 'save report' prompt.",
    ikeaEffect: custom?.ikeaEffect ?? "Lets users customize/build an initial artifact before registration, instilling psychological ownership so leaving feels like abandonment.",
    lossAversion: custom?.lossAversion ?? "Upgrade and limit alerts highlight the immediate loss of active assets/features with explicit risk dismissals ('I'll risk it').",
    contrastAnchoring: custom?.contrastAnchoring ?? "Addons and upgrades are anchored against larger reference purchases or presented as small percentages (e.g. 'Just 2.6% of order').",
  }
}

export function PageContract({ n }: { n: any }) {
  const states = n?.states
  const a11y = n?.accessibility
  const responsive = n?.responsive
  const micro = n?.microcopy
  const perf = n?.performance
  const destructive = Array.isArray(n?.destructiveActions) ? n.destructiveActions : []
  const qa = Array.isArray(n?.qaChecks) ? n.qaChecks : []
  const uiUx = getUiUxStandards(n)

  const hasStructuredStates = states && !isLegacyStates(states) && typeof states === "object"

  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))", gap: 10 }}>
      <Block title="UI/UX & Conversion Standards (System-Enforced)" icon={Sparkles} accent="#FF7A00">
        <Row label="Overlay Nav" value={uiUx.overlayProtection} />
        <Row label="Trust Signals" value={uiUx.trustPlacement} />
        <Row label="CTA Synergy" value={uiUx.ctaDynamics} />
        <Row label="Mobile Bar" value={uiUx.mobilePattern} />
        <Row label="Quick Chips" value={uiUx.frictionReduction} />
        <Row label="Visual Hygiene" value={uiUx.visualHygiene} />
      </Block>

      <Block title="UX Psychology & Retention Engine (System-Enforced)" icon={Zap} accent="#3b82f6">
        <Row label="Smart Defaults" value={uiUx.smartDefaults} />
        <Row label="Goal Gradient" value={uiUx.goalGradient} />
        <Row label="Reciprocity" value={uiUx.reciprocity} />
        <Row label="IKEA Ownership" value={uiUx.ikeaEffect} />
        <Row label="Loss Aversion" value={uiUx.lossAversion} />
        <Row label="Anchoring" value={uiUx.contrastAnchoring} />
      </Block>
      {hasStructuredStates && (
        <Block title="States" icon={Loader2} accent="#10b981">
          {states.loading && (
            <>
              <Row label="Loading" value={states.loading.shape ?? states.loading.pattern} />
              {states.loading.avoidsLayoutShift === false && (
                <p style={{ fontSize: 11, color: "#B07B1F" }}>Warning: this skeleton does not match the loaded layout, so the page will jump.</p>
              )}
            </>
          )}
          {states.empty && (
            <>
              <Row label="Empty" value={states.empty.when} />
              <div style={{ padding: "8px 10px", backgroundColor: "var(--bg)", borderRadius: 7, border: `1px solid ${C.border}` }}>
                <p style={{ fontSize: 12, fontWeight: 600, color: C.text }}>{states.empty.heading}</p>
                <p style={{ fontSize: 11.5, color: C.sub, marginTop: 2, lineHeight: 1.5 }}>{states.empty.body}</p>
                {states.empty.action && <p style={{ fontSize: 11, color: "#FF7A00", marginTop: 5, fontWeight: 600 }}>{states.empty.action}</p>}
              </div>
            </>
          )}
          {states.error && (
            <div style={{ padding: "8px 10px", backgroundColor: "rgba(196,84,75,0.07)", borderRadius: 7, border: "1px solid rgba(196,84,75,0.25)" }}>
              <p style={{ fontSize: 12, fontWeight: 600, color: C.text }}>{states.error.heading}</p>
              <p style={{ fontSize: 11.5, color: C.sub, marginTop: 2, lineHeight: 1.5 }}>{states.error.body}</p>
              <Row label="Recovery" value={states.error.recovery} />
            </div>
          )}
          <Row label="Partial" value={typeof states.partial === "string" ? states.partial : undefined} />
        </Block>
      )}

      {destructive.length > 0 && (
        <Block title={`Destructive actions (${destructive.length})`} icon={Trash2} accent="#C4544B">
          {destructive.map((d: any, i: number) => (
            <div key={i} style={{ display: "flex", flexDirection: "column", gap: 5 }}>
              <p style={{ fontSize: 12, fontWeight: 700, color: C.text }}>{d.action}</p>
              <Bullets items={d.consequences} color="#C4544B" />
              <div style={{ display: "flex", flexWrap: "wrap", gap: 5 }}>
                {d.typeToConfirm && <span style={{ fontSize: 10, fontWeight: 700, padding: "2px 7px", borderRadius: 99, backgroundColor: "rgba(196,84,75,0.14)", color: "#C4544B" }}>Type to confirm</span>}
                {d.reasonRequired && <span style={{ fontSize: 10, fontWeight: 700, padding: "2px 7px", borderRadius: 99, backgroundColor: "rgba(176,123,31,0.14)", color: "#B07B1F" }}>Reason required</span>}
                {d.undo && <span style={{ fontSize: 10, fontWeight: 700, padding: "2px 7px", borderRadius: 99, backgroundColor: "rgba(63,158,110,0.14)", color: "#3F9E6E" }}>{d.undo}</span>}
              </div>
            </div>
          ))}
        </Block>
      )}

      {a11y && (
        <Block title="Accessibility" icon={Eye} accent="#3b82f6">
          <Row label="Headings" value={a11y.headingOrder} />
          <Row label="Focus" value={a11y.focusOrder} />
          <Row label="Keyboard" value={a11y.keyboard} />
          <Row label="Targets" value={a11y.targets} />
          <Bullets items={a11y.liveRegions} color="#3b82f6" />
          {Array.isArray(a11y.landmarks) && a11y.landmarks.length > 0 && (
            <div style={{ display: "flex", flexWrap: "wrap", gap: 5 }}>
              {a11y.landmarks.map((l: string, i: number) => (
                <span key={i} style={{ fontSize: 10, fontFamily: "monospace", padding: "2px 6px", borderRadius: 4, backgroundColor: "var(--bg)", border: `1px solid ${C.border}`, color: C.muted }}>{l}</span>
              ))}
            </div>
          )}
        </Block>
      )}

      {responsive && (
        <Block title="Responsive" icon={Smartphone} accent="#a855f7">
          <Row label="Phone" value={responsive.breakpoints?.phone} />
          <Row label="Tablet" value={responsive.breakpoints?.tablet} />
          <Row label="Desktop" value={responsive.breakpoints?.desktop} />
          <Row label="Overflow" value={responsive.overflow} />
          {responsive.minWidth && <Row label="Min width" value={`${responsive.minWidth}px`} />}
        </Block>
      )}

      {micro && (
        <Block title="Microcopy" icon={MessageSquare} accent="#FF7A00">
          <Row label="Action" value={micro.primaryAction} />
          <Bullets items={micro.confirmations} color="#3F9E6E" />
          <Bullets items={micro.errors} color="#C4544B" />
          <Row label="Help" value={micro.help} />
        </Block>
      )}

      {perf && (
        <Block title="Performance" icon={Gauge} accent="#22c55e">
          {perf.budgetKb && <Row label="Budget" value={`${perf.budgetKb} KB`} />}
          <Row label="LCP" value={perf.lcpTarget} />
          <Row label="Data" value={perf.dataFetch} />
          <Row label="Images" value={perf.images} />
        </Block>
      )}

      {qa.length > 0 && (
        <Block title={`QA checks (${qa.length})`} icon={CheckCircle2} accent="#3F9E6E">
          <Bullets items={qa} color="#3F9E6E" />
        </Block>
      )}
    </div>
  )
}

/** The palette audit, shown in the Design System tab. */
export function ContrastReportCard({ report }: { report: any }) {
  if (!report || typeof report !== "object") return null
  const issues = Array.isArray(report.issues) ? report.issues : []
  const notes = Array.isArray(report.notes) ? report.notes : []
  if (!report.checked) return null

  const Line = ({ item, tone }: { item: any; tone: "fail" | "note" }) => (
    <div style={{
      display: "flex", alignItems: "center", gap: 9, padding: "8px 10px",
      backgroundColor: "var(--bg)", borderRadius: 7, border: `1px solid ${C.border}`, flexWrap: "wrap",
    }}>
      <span style={{ display: "flex", gap: 3 }}>
        <span style={{ width: 16, height: 16, borderRadius: 4, backgroundColor: item.foreground, border: `1px solid ${C.border}` }} />
        <span style={{ width: 16, height: 16, borderRadius: 4, backgroundColor: item.background, border: `1px solid ${C.border}` }} />
      </span>
      <span style={{ fontSize: 12, fontWeight: 600, color: C.text }}>{item.pair}</span>
      <span style={{ fontSize: 11, fontFamily: "monospace", color: tone === "fail" ? "#C4544B" : "#B07B1F" }}>
        {item.ratio}:1 · needs {item.required}:1
      </span>
      {item.suggestion && (
        <span style={{ fontSize: 11, color: C.muted, marginLeft: "auto", display: "flex", alignItems: "center", gap: 5 }}>
          use
          <span style={{ width: 14, height: 14, borderRadius: 3, backgroundColor: item.suggestion, border: `1px solid ${C.border}` }} />
          <code style={{ fontSize: 10.5 }}>{item.suggestion}</code>
        </span>
      )}
    </div>
  )

  return (
    <section style={{ border: `1px solid ${C.border}`, borderRadius: 9, overflow: "hidden" }}>
      <header style={{ display: "flex", alignItems: "center", gap: 7, padding: "9px 11px", borderBottom: `1px solid ${C.border}`, backgroundColor: "var(--bg)" }}>
        {report.passes
          ? <CheckCircle2 style={{ width: 13, height: 13, color: "#3F9E6E" }} />
          : <AlertTriangle style={{ width: 13, height: 13, color: "#C4544B" }} />}
        <h4 style={{ fontSize: 11, fontWeight: 700, color: C.text }}>Contrast check</h4>
        <span style={{ fontSize: 11, color: C.muted, marginLeft: "auto" }}>
          {report.checked} pair{report.checked === 1 ? "" : "s"} checked against WCAG AA
        </span>
      </header>
      <div style={{ padding: "10px 11px", display: "flex", flexDirection: "column", gap: 7 }}>
        {report.passes && notes.length === 0 && (
          <p style={{ fontSize: 12, color: C.sub }}>Every text pair in this palette reaches 4.5:1. Build it as it is.</p>
        )}
        {issues.map((i: any, k: number) => <Line key={`i${k}`} item={i} tone="fail" />)}
        {notes.map((i: any, k: number) => <Line key={`n${k}`} item={i} tone="note" />)}
        {issues.length > 0 && (
          <p style={{ fontSize: 11.5, color: C.muted, lineHeight: 1.5 }}>
            <Inbox style={{ width: 11, height: 11, display: "inline", verticalAlign: "-1px", marginRight: 4 }} />
            These pairs fail WCAG AA for body text. The suggested shade is the closest one in your own ramp that passes, so the palette keeps its character.
          </p>
        )}
      </div>
    </section>
  )
}
