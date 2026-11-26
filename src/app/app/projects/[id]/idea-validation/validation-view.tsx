"use client"

/**
 * ProjectValidationView — premium inline render of an Idea's validation
 * report inside a Project's "Validation" tab.
 *
 * Reads the actual IdeaSection rows (passed from the server) and renders
 * each section using the same view components used on the standalone
 * /app/ideas/[id] report. Read-only here — the source of truth lives on
 * the Idea; "Re-validate" routes back to the standalone report flow.
 */

import { useMemo, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import {
  ArrowRight,
  ChevronDown,
  ChevronRight,
  CheckCircle2,
  ExternalLink,
  FileText,
  Loader2,
  RefreshCcw,
  Star,
} from "lucide-react"
import { PageHeader } from "@/components/layout/page-header"
import { getSectionView } from "@/components/idea-validation/section-views/registry"
import { SectionRenderBoundary } from "@/components/idea-validation/v2/section-render-boundary"

const ACCENT      = "#FF7A00"
const ACCENT_DARK = "#E86E00"

const VERDICT_TONE: Record<string, { fg: string; bg: string; label: string }> = {
  BUILD_NOW:        { fg: "#15803d", bg: "rgba(22,163,74,0.12)",  label: "Build Now" },
  BUILD_WITH_PIVOT: { fg: "#b45309", bg: "rgba(245,158,11,0.12)", label: "Build With Pivot" },
  RECONSIDER:       { fg: "#a16207", bg: "rgba(202,138,4,0.12)",  label: "Reconsider" },
  DO_NOT_BUILD:     { fg: "#b91c1c", bg: "rgba(220,38,38,0.12)",  label: "Do Not Build" },
}

const SECTION_LABEL: Record<string, string> = {
  "problem-validation":     "Problem validation",
  "tam-sam-som":            "Market sizing (TAM / SAM / SOM)",
  "competitive-landscape":  "Competitive landscape",
  "legal-regulatory":       "Legal & regulatory",
  "quick-verdict":          "Quick verdict",
  "customer-personas":      "Customer personas",
  "jtbd-analysis":          "Jobs to be done",
  "founder-market-fit":     "Founder–market fit",
  "customer-interview-plan": "Customer interview plan",
  "why-now":                "Why now",
  "demand-signals":         "Demand signals",
  "analogies-postmortems":  "Analogies & post-mortems",
  "switching-costs":        "Switching costs",
  "brand-naming-check":     "Brand & naming check",
  "willingness-to-pay":     "Willingness to pay",
  "unit-economics":         "Unit economics",
  "distribution-channels":  "Distribution channels",
  "content-seo-landscape":  "Content & SEO landscape",
  "founder-side-legal":     "Founder-side legal",
  "tech-stack-lockin":      "Tech-stack lock-in risk",
  "talent-hiring":          "Talent & hiring feasibility",
  "risk-register":          "Risk register",
  "validation-experiments": "Validation experiments",
  "roast":                  "Roast",
  "executive-summary":      "Executive summary",
}

interface ValidationSection {
  sectionKey:    string
  phase:         number
  tier:          string
  status:        string
  content:       unknown
  qualityScore:  number | null
  completedAt:   string | null
}

interface ValidationViewProps {
  projectId:   string
  projectName: string
  /** When this project's frozen validation baseline was last synced. */
  baselineUpdatedAt?: string | null
  /** True when the idea's validation was corrected AFTER the project baseline. */
  validationChangedSinceBaseline?: boolean
  idea: {
    id:           string
    rawInput:     string
    verdict:      string | null
    verdictScore: number | null
    verdictBlurb: string | null
    roastText:    string | null
    promotedAt:   string | null
    createdAt:    string
    sections:     ValidationSection[]
  }
}

export function ProjectValidationView({ projectId, projectName, validationChangedSinceBaseline, idea }: ValidationViewProps) {
  const router = useRouter()
  const [reRunning,    setReRunning]    = useState(false)
  const [reRunError,   setReRunError]   = useState<string | null>(null)
  const [syncing,      setSyncing]      = useState(false)
  const [syncError,    setSyncError]    = useState<string | null>(null)
  const [syncedNow,    setSyncedNow]    = useState(false)

  async function onRefreshBaseline() {
    if (syncing) return
    setSyncing(true)
    setSyncError(null)
    try {
      const res = await fetch(`/api/projects/${projectId}/resync-validation`, { method: "POST" })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(json?.error ?? `Refresh failed (${res.status})`)
      setSyncedNow(true)
      router.refresh()
    } catch (err) {
      setSyncError(err instanceof Error ? err.message : "Refresh failed")
    } finally {
      setSyncing(false)
    }
  }

  async function onReRun() {
    if (reRunning) return
    setReRunning(true)
    setReRunError(null)
    try {
      // Full re-validate in place — regenerate the whole report within this
      // same idea and snapshot a new "Re-validated" report version. No clone.
      const res = await fetch(`/api/ideas/${idea.id}/run-v2`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ revalidate: true }),
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) {
        throw new Error(json?.error ?? `Re-validation failed (${res.status})`)
      }
      router.push(`/app/ideas/${idea.id}`)
      router.refresh()
    } catch (err) {
      setReRunError(err instanceof Error ? err.message : "Re-validation failed")
      setReRunning(false)
    }
  }

  // Derive top-level meta
  const tier = idea.sections.length > 5 ? "full" : "quick"
  const verdictTone = idea.verdict ? VERDICT_TONE[idea.verdict] : undefined
  const completedSections = idea.sections.filter((s) => s.status === "complete")
  const verdictSection = useMemo(
    () => completedSections.find((s) => s.sectionKey === "quick-verdict") ?? null,
    [completedSections],
  )
  const otherSections = useMemo(
    () => completedSections.filter((s) => s.sectionKey !== "quick-verdict"),
    [completedSections],
  )

  return (
    <div className="app-page-body" style={{ padding: 0, background: "var(--bg)" }}>
      <PageHeader
        title="Validation"
        description={`${projectName} · ${tier === "full" ? "Full Report" : "Quick Check"} · ${completedSections.length} sections`}
      />

      <div style={{ padding: "24px 28px 80px", maxWidth: 1080, margin: "0 auto" }}>
        {/* ── Baseline sync bar ────────────────────────────────────────────
            This project's generators read a SNAPSHOT of the validation taken
            at promotion. If the founder corrected the idea's validation after
            that, the project is building on a stale baseline. Refresh pushes
            the corrected validation into the project (no delete/re-promote). */}
        {(validationChangedSinceBaseline || syncedNow || syncError) && (
          <div style={{
            display: "flex", alignItems: "center", justifyContent: "space-between",
            gap: 12, flexWrap: "wrap", marginBottom: 20,
            padding: "12px 16px", borderRadius: 10,
            background: syncedNow ? "rgba(16,185,129,0.08)" : "rgba(255,122,0,0.06)",
            border: `1px solid ${syncedNow ? "rgba(16,185,129,0.35)" : "rgba(255,122,0,0.30)"}`,
          }}>
            <span style={{ fontSize: 13, fontWeight: 500, color: syncedNow ? "#047857" : "#c2410c", lineHeight: 1.5 }}>
              {syncError
                ? syncError
                : syncedNow
                  ? <>Baseline refreshed. Now regenerate any project documents (architecture, features, phases, prompts) so they use the corrected validation.</>
                  : <><strong style={{ fontWeight: 700 }}>Validation changed since this project was built.</strong>{" "}You corrected the idea after promoting. Refresh the baseline so the project builds on the accurate validation.</>}
            </span>
            {!syncedNow && (
              <button
                onClick={onRefreshBaseline}
                disabled={syncing}
                style={{
                  display: "inline-flex", alignItems: "center", gap: 6,
                  fontSize: 12, fontWeight: 700, padding: "7px 15px", borderRadius: 99,
                  border: "1px solid #FF7A00", background: "transparent", color: "#c2410c",
                  cursor: syncing ? "default" : "pointer", opacity: syncing ? 0.6 : 1, whiteSpace: "nowrap",
                }}
              >
                {syncing ? "Refreshing…" : "Refresh baseline"}
              </button>
            )}
          </div>
        )}

        {/* ── Hero verdict + meta ──────────────────────────────────────── */}
        <div
          style={{
            borderRadius: 16,
            padding: "26px 28px",
            background: `linear-gradient(135deg, rgba(255,122,0,0.08), rgba(255,154,53,0.03))`,
            border: `1px solid ${ACCENT}33`,
            marginBottom: 22,
          }}
        >
          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 12,
              marginBottom: 14,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <span
                style={{
                  fontSize: 11,
                  fontWeight: 700,
                  color: ACCENT_DARK,
                  letterSpacing: "0.06em",
                  textTransform: "uppercase",
                }}
              >
                Validation snapshot
              </span>
              <span style={{ fontSize: 11, color: "var(--muted-fg)" }}>
                · promoted {idea.promotedAt ? new Date(idea.promotedAt).toLocaleDateString() : "—"}
              </span>
            </div>
            {verdictTone && (
              <span
                style={{
                  padding: "5px 12px",
                  borderRadius: 99,
                  background: verdictTone.bg,
                  color: verdictTone.fg,
                  fontSize: 11.5,
                  fontWeight: 800,
                  letterSpacing: "0.04em",
                  textTransform: "uppercase",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 6,
                }}
              >
                <Star size={12} /> {verdictTone.label}
                {idea.verdictScore !== null ? ` · ${idea.verdictScore}/100` : ""}
              </span>
            )}
          </div>

          {/* The verdict blurb is often a whole paragraph; at headline size it
              ran ~740px tall on a phone (2026-10-02). Short verdicts keep the
              headline, long ones read as a lead paragraph. */}
          <h2
            style={(idea.verdictBlurb?.length ?? 0) > 140 ? {
              fontSize: 15,
              fontWeight: 500,
              color: "var(--fg)",
              lineHeight: 1.6,
              marginBottom: 10,
            } : {
              fontSize: 22,
              fontWeight: 700,
              color: "var(--fg)",
              letterSpacing: "-0.02em",
              lineHeight: 1.35,
              marginBottom: 10,
            }}
          >
            {idea.verdictBlurb ?? "Your validation findings, frozen at promote time."}
          </h2>

          <p style={{ fontSize: 13.5, color: "var(--muted-fg)", lineHeight: 1.55, marginBottom: 18 }}>
            This is the full report from the source Idea. Every downstream generator
            (Architecture, Features, Phases, Pricing) is reading these findings to
            produce idea-grounded output instead of generic templates.
          </p>

          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            <Link
              href={`/app/ideas/${idea.id}`}
              style={ctaSecondary}
            >
              <FileText size={13} /> View source Idea <ExternalLink size={12} />
            </Link>
            <button
              type="button"
              onClick={onReRun}
              disabled={reRunning}
              style={{
                ...ctaSecondary,
                cursor: reRunning ? "not-allowed" : "pointer",
                opacity: reRunning ? 0.7 : 1,
              }}
            >
              {reRunning
                ? (<><Loader2 size={13} className="animate-spin" /> Creating new version…</>)
                : (<><RefreshCcw size={13} /> Re-validate (new version)</>)}
            </button>
          </div>
          {reRunError && (
            <p style={{ marginTop: 10, fontSize: 12, color: "#b91c1c", lineHeight: 1.5 }}>
              {reRunError}
            </p>
          )}
        </div>

        {/* ── Original idea text ──────────────────────────────────────── */}
        <div
          style={{
            padding: "16px 18px",
            borderRadius: 12,
            background: "var(--card)",
            border: "1px solid var(--border)",
            marginBottom: 22,
          }}
        >
          <p
            style={{
              fontSize: 11,
              fontWeight: 700,
              color: "var(--muted-fg)",
              letterSpacing: "0.06em",
              textTransform: "uppercase",
              marginBottom: 6,
            }}
          >
            Original idea
          </p>
          <p style={{ fontSize: 13.5, color: "var(--fg)", lineHeight: 1.55, whiteSpace: "pre-wrap" }}>
            {idea.rawInput}
          </p>
        </div>

        {/* ── Roast (when present) ────────────────────────────────────── */}
        {idea.roastText && (
          <div
            style={{
              padding: "18px 20px",
              borderRadius: 12,
              background: "rgba(220,38,38,0.05)",
              border: "1px solid rgba(220,38,38,0.20)",
              marginBottom: 22,
            }}
          >
            <p
              style={{
                fontSize: 11,
                fontWeight: 700,
                color: "#b91c1c",
                letterSpacing: "0.06em",
                textTransform: "uppercase",
                marginBottom: 6,
              }}
            >
              Honest roast
            </p>
            <p style={{ fontSize: 14, color: "var(--fg)", lineHeight: 1.6, whiteSpace: "pre-wrap" }}>
              {idea.roastText}
            </p>
          </div>
        )}

        {/* ── Section list ────────────────────────────────────────────── */}
        {verdictSection && (
          <SectionAccordion
            label={SECTION_LABEL["quick-verdict"] ?? "Verdict"}
            phase={verdictSection.phase}
            tier={verdictSection.tier}
            qualityScore={verdictSection.qualityScore}
            content={verdictSection.content}
            sectionKey="quick-verdict"
            defaultOpen
          />
        )}
        <div style={{ display: "flex", flexDirection: "column", gap: 10, marginTop: 14 }}>
          {otherSections.length === 0 && !verdictSection && (
            <div
              style={{
                padding: "20px 22px",
                borderRadius: 12,
                border: "1px dashed var(--border)",
                color: "var(--muted-fg)",
                fontSize: 13,
                textAlign: "center",
              }}
            >
              No validated sections found yet. View the source Idea to run validation.
            </div>
          )}
          {otherSections.map((s) => (
            <SectionAccordion
              key={s.sectionKey}
              label={SECTION_LABEL[s.sectionKey] ?? s.sectionKey}
              phase={s.phase}
              tier={s.tier}
              qualityScore={s.qualityScore}
              content={s.content}
              sectionKey={s.sectionKey}
            />
          ))}
        </div>

        {/* ── Footer link ─────────────────────────────────────────────── */}
        <Link
          href={`/app/ideas/${idea.id}`}
          style={{
            marginTop: 28,
            padding: "16px 20px",
            borderRadius: 12,
            background: "var(--card)",
            border: "1px solid var(--border)",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            textDecoration: "none",
          }}
        >
          <div>
            <div style={{ fontSize: 13, fontWeight: 700, color: "var(--fg)" }}>
              Open the full report on the Idea page
            </div>
            <div style={{ fontSize: 12, color: "var(--muted-fg)", marginTop: 2 }}>
              Includes streaming view, sources, exports, and the unlock preview for the Full Report.
            </div>
          </div>
          <span
            style={{
              padding: "8px 12px",
              borderRadius: 8,
              background: "var(--bg)",
              border: "1px solid var(--border)",
              fontSize: 12.5,
              fontWeight: 700,
              color: "var(--fg)",
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
            }}
          >
            Open <ArrowRight size={12} />
          </span>
        </Link>
      </div>
    </div>
  )
}

// ─── Sub-components ─────────────────────────────────────────────────────────

function SectionAccordion({
  label,
  phase,
  tier,
  qualityScore,
  content,
  sectionKey,
  defaultOpen = false,
}: {
  label:        string
  phase:        number
  tier:         string
  qualityScore: number | null
  content:      unknown
  sectionKey:   string
  defaultOpen?: boolean
}) {
  const [open, setOpen] = useState(defaultOpen)
  const ViewComponent = getSectionView(sectionKey)
  return (
    <div
      style={{
        borderRadius: 12,
        border: "1px solid var(--border)",
        background: "var(--card)",
        overflow: "hidden",
      }}
    >
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        style={{
          width: "100%",
          padding: "14px 18px",
          background: "transparent",
          border: "none",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 14,
          cursor: "pointer",
          color: "var(--fg)",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 12, minWidth: 0, flex: 1, textAlign: "left" }}>
          <CheckCircle2 size={15} color="#16a34a" style={{ flexShrink: 0 }} />
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 13.5, fontWeight: 700 }}>{label}</div>
            <div style={{ fontSize: 11, color: "var(--muted-fg)", marginTop: 2 }}>
              Phase {phase} · {tier === "full" ? "full" : "quick"}{qualityScore !== null ? ` · quality ${(qualityScore * 100).toFixed(0)}%` : ""}
            </div>
          </div>
        </div>
        {open ? <ChevronDown size={16} color="var(--muted-fg)" /> : <ChevronRight size={16} color="var(--muted-fg)" />}
      </button>
      {open && (
        <div style={{ padding: "0 18px 18px", borderTop: "1px solid var(--border)" }}>
          <div style={{ paddingTop: 14 }}>
            {/* The idea's own report has wrapped section views in this boundary
                for a while; this copy of the report did not, so a section whose
                saved JSON is missing an optional field took the whole project
                page down instead of degrading to "this section could not be
                displayed" with the raw research still readable. */}
            <SectionRenderBoundary sectionKey={sectionKey} sectionTitle={label} content={content}>
              <ViewComponent content={content} />
            </SectionRenderBoundary>
          </div>
        </div>
      )}
    </div>
  )
}

const ctaSecondary: React.CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  gap: 6,
  padding: "8px 12px",
  borderRadius: 8,
  background: "var(--card)",
  border: "1px solid var(--border)",
  color: "var(--fg)",
  fontSize: 12.5,
  fontWeight: 600,
  textDecoration: "none",
}
