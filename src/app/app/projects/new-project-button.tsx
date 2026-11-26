"use client"

/**
 * NewProjectButton — entry-point CTA + global picker modal for new Projects.
 * ───────────────────────────────────────────────────────────────────────────
 * Background (2026-05-31 upgrade): the same picker should open from EVERY
 * "New Project" surface in the app (projects page, dashboard hero, sidebar
 * link, sabha portfolio, Cmd-K palette, etc.). Instead of duplicating the
 * modal state in each call site, this file exposes a single React context:
 *
 *   <NewProjectModalProvider>            – mount once in /app/app/layout.tsx
 *   useNewProjectModal()                 – returns { openModal, closeModal }
 *
 * Any CTA — NovaButton, inline Link, kbar action, sidebar nav — just calls
 * `openModal()` instead of `href="/app/projects/new"`. The picker mounts
 * exactly once (inside the provider) so there's no double-modal risk.
 *
 * The `NewProjectButton` helper component is kept for the projects page
 * itself (renders a NovaButton trigger that calls the hook).
 */

import { createContext, useCallback, useContext, useEffect, useState } from "react"
import { createPortal } from "react-dom"
import { useRouter } from "next/navigation"
import Link from "next/link"
import {
  Plus,
  X,
  CheckCircle2,
  Loader2,
  Clock,
  ArrowRight,
  ExternalLink,
  AlertCircle,
  Sparkles,
  ChevronLeft,
  ShieldAlert,
} from "lucide-react"
import { NovaButton } from "@/components/ui/nova-button"
import { getPortalRoot } from "@/lib/portal-root"

const ACCENT = "#FF7A00"

// Verdict matrix (mirrors /api/ideas/[id]/promote/route.ts).
const PROMOTABLE_GREENFIELD = new Set(["BUILD_NOW", "BUILD_WITH_PIVOT"])
const PROMOTABLE_UPGRADE    = new Set(["MAJOR_UPGRADE", "PIVOT"])

interface IdeaSummary {
  id:           string
  kind?:        string | null
  title?:       string | null
  rawInput?:    string
  status:       string
  verdict?:     string | null
  verdictScore?: number | null
  verdictBlurb?: string | null
  promotedAt?:  string | null
  projectId?:   string | null
  updatedAt?:   string
}

type Bucket = "ready" | "incomplete" | "verdict-no" | "promoted"

function classify(idea: IdeaSummary): Bucket {
  if (idea.promotedAt && idea.projectId) return "promoted"
  const finalStatuses = new Set(["full_done", "upgrade_done"])
  if (!finalStatuses.has(idea.status)) return "incomplete"
  const verdictOk = idea.kind === "upgrade"
    ? PROMOTABLE_UPGRADE.has(idea.verdict ?? "")
    : PROMOTABLE_GREENFIELD.has(idea.verdict ?? "")
  return verdictOk ? "ready" : "verdict-no"
}

function ideaLabel(idea: IdeaSummary): string {
  if (idea.title && idea.title.trim()) return idea.title.trim()
  if (idea.rawInput) {
    const first = idea.rawInput.split("\n")[0].trim()
    return first.length > 70 ? first.slice(0, 70).trim() + "…" : first
  }
  return "Untitled idea"
}

function statusToHuman(status: string): string {
  switch (status) {
    case "draft":            return "Draft — finish intake first"
    case "intake_complete":  return "Ready to validate — click Validate on the idea"
    case "quick_running":    return "Quick check running"
    case "quick_done":       return "Quick check done — needs full validation"
    case "full_running":     return "Validation in progress"
    case "upgrade_running":  return "Upgrade analysis in progress"
    case "full_done":        return "Validation complete"
    case "upgrade_done":     return "Upgrade analysis complete"
    case "promoted":         return "Already a project"
    default:                 return status
  }
}

// ── Context + hook ──────────────────────────────────────────────────────

interface NewProjectModalCtx {
  openModal: () => void
  closeModal: () => void
}

const NewProjectModalContext = createContext<NewProjectModalCtx | null>(null)

/**
 * Hook for any CTA across the app to open the picker. Returns no-ops when
 * called outside the provider so callers never need to null-check.
 */
export function useNewProjectModal(): NewProjectModalCtx {
  const ctx = useContext(NewProjectModalContext)
  if (!ctx) return { openModal: () => {}, closeModal: () => {} }
  return ctx
}

/**
 * Provider — mount ONCE in the app shell (src/app/app/layout.tsx). Owns
 * the modal's open state and renders the picker portal globally.
 */
export function NewProjectModalProvider({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(false)
  const openModal  = useCallback(() => setOpen(true), [])
  const closeModal = useCallback(() => setOpen(false), [])
  return (
    <NewProjectModalContext.Provider value={{ openModal, closeModal }}>
      {children}
      {open && <NewProjectPickerModal onClose={closeModal} />}
    </NewProjectModalContext.Provider>
  )
}

// ── Trigger button (used on the projects page itself) ───────────────────

export function NewProjectButton({ label = "New Project" }: { label?: string }) {
  const { openModal } = useNewProjectModal()
  return (
    <NovaButton
      variant="outline"
      size="md"
      icon={Plus}
      onClick={openModal}
      title="Start a new project from a validated idea"
    >
      {label}
    </NovaButton>
  )
}

// ── Modal ────────────────────────────────────────────────────────────────

function NewProjectPickerModal({ onClose }: { onClose: () => void }) {
  const [ideas, setIdeas]   = useState<IdeaSummary[] | null>(null)
  const [error, setError]   = useState<string | null>(null)
  const [mounted, setMount] = useState(false)
  // Second screen: "I know my idea, skip validation". Deliberately a screen
  // rather than a link straight to a create call — skipping validation is the
  // decision, and the founder should see what it costs them before it happens.
  const [skipping, setSkipping] = useState(false)

  useEffect(() => { setMount(true) }, [])

  useEffect(() => {
    let cancelled = false
    fetch("/api/ideas")
      .then(async (r) => {
        const j = await r.json().catch(() => ({}))
        if (!r.ok) throw new Error(j?.error ?? `HTTP ${r.status}`)
        return Array.isArray(j?.ideas) ? (j.ideas as IdeaSummary[]) : []
      })
      .then((list) => { if (!cancelled) setIdeas(list) })
      .catch((e) => { if (!cancelled) setError(e?.message ?? "Failed to load ideas") })
    return () => { cancelled = true }
  }, [])

  // Esc to close.
  useEffect(() => {
    function onKey(e: KeyboardEvent) { if (e.key === "Escape") onClose() }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [onClose])

  if (!mounted) return null

  const ready       = (ideas ?? []).filter((i) => classify(i) === "ready")
  const incomplete  = (ideas ?? []).filter((i) => classify(i) === "incomplete")
  const verdictNo   = (ideas ?? []).filter((i) => classify(i) === "verdict-no")
  const promoted    = (ideas ?? []).filter((i) => classify(i) === "promoted")
  const hasAny      = (ideas ?? []).length > 0

  if (skipping) {
    return createPortal(
      <SkipValidationScreen onBack={() => setSkipping(false)} onClose={onClose} />,
      getPortalRoot() ?? document.body,
    )
  }

  const node = (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="iv-newproj-title"
      onClick={onClose}
      style={{
        position: "fixed", inset: 0, zIndex: 200,
        background: "rgba(15,15,15,0.55)",
        backdropFilter: "blur(2px)",
        display: "flex", alignItems: "flex-start", justifyContent: "center",
        padding: "8vh 16px 16px",
        overflowY: "auto",
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: "100%", maxWidth: 640,
          background: "var(--card)",
          border: "1px solid var(--border)",
          borderRadius: 14,
          boxShadow: "0 24px 60px -16px rgba(0,0,0,0.45)",
          overflow: "hidden",
        }}
      >
        {/* Header */}
        <div style={{
          padding: "16px 20px",
          borderBottom: "1px solid var(--border)",
          display: "flex", alignItems: "flex-start", justifyContent: "space-between",
          gap: 12,
        }}>
          <div style={{ minWidth: 0 }}>
            <h2
              id="iv-newproj-title"
              style={{
                fontSize: 17, fontWeight: 700, color: "var(--fg)",
                margin: 0, letterSpacing: "-0.01em",
              }}
            >
              Start a new project
            </h2>
            <p style={{ margin: "4px 0 0", fontSize: 12.5, color: "var(--muted-fg)", lineHeight: 1.5 }}>
              Every project on PlanMySaaS starts from a validated idea.
              Pick an idea below, or run a new validation first.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            style={{
              background: "transparent", border: "none",
              padding: 6, borderRadius: 8, cursor: "pointer",
              color: "var(--muted-fg)", flexShrink: 0,
            }}
          >
            <X size={16} />
          </button>
        </div>

        {/* Body */}
        <div style={{ padding: 20, maxHeight: "60vh", overflowY: "auto" }}>
          {ideas === null && !error && (
            <div style={{ display: "flex", alignItems: "center", gap: 8, color: "var(--muted-fg)", fontSize: 13 }}>
              <Loader2 size={14} className="animate-spin" />
              Loading your ideas…
            </div>
          )}

          {error && (
            <div style={{
              padding: "12px 14px",
              borderRadius: 10,
              background: "rgba(224,122,122,0.10)",
              border: "1px solid rgba(224,122,122,0.30)",
              color: "#b54545",
              fontSize: 12.5,
              display: "flex", alignItems: "flex-start", gap: 8,
            }}>
              <AlertCircle size={14} style={{ marginTop: 1, flexShrink: 0 }} />
              <div>Couldn&apos;t load ideas — {error}.</div>
            </div>
          )}

          {ideas !== null && !hasAny && (
            <EmptyState />
          )}

          {ready.length > 0 && (
            <BucketSection
              icon={CheckCircle2}
              tint="#15803d"
              title="Ready to build"
              hint="Validation done with a build verdict. Click to scaffold the project."
            >
              {ready.map((i) => (
                <IdeaRow
                  key={i.id}
                  idea={i}
                  ctaLabel="Build this"
                  ctaHref={`/app/ideas/${i.id}/build`}
                  ctaIcon={ArrowRight}
                  primary
                  onClose={onClose}
                />
              ))}
            </BucketSection>
          )}

          {incomplete.length > 0 && (
            <BucketSection
              icon={Clock}
              tint={ACCENT}
              title="Finish validation first"
              hint="These ideas haven't been fully validated yet. Open one to keep going — when the report is done, the Build button unlocks."
            >
              {incomplete.map((i) => (
                <IdeaRow
                  key={i.id}
                  idea={i}
                  ctaLabel="Open validation"
                  ctaHref={`/app/ideas/${i.id}`}
                  ctaIcon={ExternalLink}
                  onClose={onClose}
                />
              ))}
            </BucketSection>
          )}

          {verdictNo.length > 0 && (
            <BucketSection
              icon={AlertCircle}
              tint="#a16207"
              title="Verdict doesn't recommend building yet"
              hint="The report finished but the verdict is RECONSIDER / DO_NOT_BUILD (or INCREMENTAL / MAINTAIN on upgrades). Sharpen the idea and re-validate before building."
            >
              {verdictNo.map((i) => (
                <IdeaRow
                  key={i.id}
                  idea={i}
                  ctaLabel="Open report"
                  ctaHref={`/app/ideas/${i.id}`}
                  ctaIcon={ExternalLink}
                  subdued
                  onClose={onClose}
                />
              ))}
            </BucketSection>
          )}

          {promoted.length > 0 && (
            <BucketSection
              icon={CheckCircle2}
              tint="#5b8bf0"
              title="Already a project"
              hint="These ideas are already live as projects. Click to open."
            >
              {promoted.map((i) => (
                <IdeaRow
                  key={i.id}
                  idea={i}
                  ctaLabel="Open project"
                  ctaHref={i.projectId ? `/app/projects/${i.projectId}` : `/app/ideas/${i.id}`}
                  ctaIcon={ExternalLink}
                  subdued
                  onClose={onClose}
                />
              ))}
            </BucketSection>
          )}
        </div>

        {/* Footer */}
        <div style={{
          padding: "14px 20px",
          borderTop: "1px solid var(--border)",
          background: "var(--bg)",
          display: "flex", alignItems: "center", justifyContent: "space-between",
          gap: 12, flexWrap: "wrap",
        }}>
          <span style={{ fontSize: 12, color: "var(--muted-fg)", lineHeight: 1.5 }}>
            Don&apos;t see your idea? Start a fresh one — validation takes about 15 min.
          </span>
          {/* "Validate a new idea" CTA — matches NovaButton outline / Generate
              All visual language (transparent pill, brand-orange border at
              32% opacity, brand-orange text). Same shape and weight as the
              "New Project" trigger that opened this modal, so the founder
              feels like they're inside one consistent design system. */}
          <div style={{ display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap" }}>
            {/* Secondary on purpose: plain text, no border, no accent. It is
                the way out for a founder who has already done the thinking,
                not a second equally-weighted path. */}
            <button
              type="button"
              onClick={() => setSkipping(true)}
              className="iv-skip-link"
              style={{
                background: "none", border: "none", padding: 0, cursor: "pointer",
                fontSize: 12.5, fontWeight: 600, color: "var(--muted-fg)",
                textDecoration: "underline", textUnderlineOffset: 3,
                fontFamily: "inherit",
              }}
            >
              Skip validation
            </button>
            <NovaButton
              href="/app/ideas/new"
              onClick={onClose}
              variant="outline"
              size="sm"
              icon={Sparkles}
            >
              Validate a new idea
            </NovaButton>
          </div>
        </div>
      </div>
    </div>
  )

  return createPortal(node, getPortalRoot() ?? document.body)
}

// ── Sub-components ──────────────────────────────────────────────────────

function BucketSection({
  icon: Icon, tint, title, hint, children,
}: {
  icon: typeof Plus
  tint: string
  title: string
  hint: string
  children: React.ReactNode
}) {
  return (
    <section style={{ marginBottom: 18 }}>
      <header style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4 }}>
        <Icon size={14} style={{ color: tint }} />
        <h3 style={{ margin: 0, fontSize: 12, fontWeight: 700, color: "var(--fg)", letterSpacing: "0.02em", textTransform: "uppercase" }}>
          {title}
        </h3>
      </header>
      <p style={{ margin: "0 0 8px 22px", fontSize: 11.5, color: "var(--muted-fg)", lineHeight: 1.5 }}>
        {hint}
      </p>
      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        {children}
      </div>
    </section>
  )
}

function IdeaRow({
  idea, ctaLabel, ctaHref, ctaIcon: CtaIcon, primary, subdued, onClose,
}: {
  idea: IdeaSummary
  ctaLabel: string
  ctaHref: string
  ctaIcon: typeof ArrowRight
  primary?: boolean
  subdued?: boolean
  onClose: () => void
}) {
  const title = ideaLabel(idea)
  const isUpgrade = idea.kind === "upgrade"
  return (
    <Link
      href={ctaHref}
      onClick={onClose}
      style={{
        textDecoration: "none",
        display: "block",
        padding: "10px 12px",
        borderRadius: 10,
        background: subdued ? "var(--bg)" : "var(--card)",
        border: `1px solid ${primary ? `${ACCENT}55` : "var(--border)"}`,
        opacity: subdued ? 0.85 : 1,
        transition: "border-color 0.15s ease, transform 0.15s ease",
      }}
      onMouseEnter={(e) => {
        e.currentTarget.style.borderColor = primary ? ACCENT : "var(--fg)"
        e.currentTarget.style.transform = "translateY(-1px)"
      }}
      onMouseLeave={(e) => {
        e.currentTarget.style.borderColor = primary ? `${ACCENT}55` : "var(--border)"
        e.currentTarget.style.transform = "translateY(0)"
      }}
    >
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
        <div style={{ minWidth: 0, flex: 1 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <span style={{
              fontSize: 13.5, fontWeight: 600, color: "var(--fg)",
              overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
            }}>
              {title}
            </span>
            {isUpgrade && (
              <span style={{
                fontSize: 10, fontWeight: 700, letterSpacing: "0.04em",
                padding: "2px 6px", borderRadius: 4,
                background: "rgba(91,139,240,0.12)", color: "#5b8bf0",
              }}>
                UPGRADE
              </span>
            )}
            {idea.verdict && (
              <span style={{
                fontSize: 10, fontWeight: 700, letterSpacing: "0.02em",
                padding: "2px 6px", borderRadius: 4,
                background: "var(--muted)", color: "var(--muted-fg)",
                whiteSpace: "nowrap",
              }}>
                {idea.verdict}
                {idea.verdictScore !== null && idea.verdictScore !== undefined && (
                  <> · {idea.verdictScore}</>
                )}
              </span>
            )}
          </div>
          <div style={{
            marginTop: 2, fontSize: 11.5, color: "var(--muted-fg)",
            overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
          }}>
            {statusToHuman(idea.status)}
          </div>
        </div>
        <span style={{
          display: "inline-flex", alignItems: "center", gap: 5,
          padding: "6px 11px", borderRadius: 8, fontSize: 11.5, fontWeight: 700,
          background: primary ? ACCENT : "var(--card)",
          color: primary ? "#fff" : "var(--fg)",
          border: primary ? "none" : "1px solid var(--border)",
          whiteSpace: "nowrap", flexShrink: 0,
        }}>
          {ctaLabel}
          <CtaIcon size={12} />
        </span>
      </div>
    </Link>
  )
}

function EmptyState() {
  return (
    <div style={{
      padding: "24px 20px",
      borderRadius: 12,
      background: "var(--bg)",
      border: "1px dashed var(--border)",
      textAlign: "center",
    }}>
      <Sparkles size={20} style={{ color: ACCENT, marginBottom: 8 }} />
      <div style={{ fontSize: 14, fontWeight: 700, color: "var(--fg)", marginBottom: 4 }}>
        No ideas yet
      </div>
      <p style={{ margin: 0, fontSize: 12.5, color: "var(--muted-fg)", lineHeight: 1.5 }}>
        Start by validating an idea. A 15-min report tells you whether it&apos;s
        worth building — and that report becomes the foundation of your project.
      </p>
    </div>
  )
}


// ── Skip-validation screen ──────────────────────────────────────────────────
//
// Reached from the picker's footer. Names what validation would have produced
// before the founder gives it up, rather than after — the three bullets are
// the things a promoted project gets for free and a direct one has to earn on
// /validation, at 60 and 30 credits a run.
//
// The project is created with `origin: "direct"`, which is what turns the
// in-project Idea page and the Research/Analysis generators back on, and the
// founder is sent straight to the idea form: a project with no grounding is
// the shell the strict gate existed to prevent, so the next step is not
// optional, it is the destination.
function SkipValidationScreen({
  onBack,
  onClose,
}: {
  onBack: () => void
  onClose: () => void
}) {
  const router = useRouter()
  const [name, setName] = useState("")
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  const trimmed = name.trim()
  const canSubmit = trimmed.length >= 2 && !busy

  async function create(e: React.FormEvent) {
    e.preventDefault()
    if (!canSubmit) return
    setBusy(true)
    setErr(null)
    try {
      const res = await fetch("/api/projects", {
        method:  "POST",
        headers: { "Content-Type": "application/json" },
        body:    JSON.stringify({ name: trimmed }),
      })
      const data = await res.json().catch(() => null)
      if (!res.ok) {
        setErr(data?.error ?? `Could not create the project (${res.status}).`)
        setBusy(false)
        return
      }
      onClose()
      router.push(data?.nextUrl ?? `/app/projects/${data.id}/idea`)
    } catch {
      setErr("Could not reach the server. Check your connection and try again.")
      setBusy(false)
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="iv-skip-title"
      onClick={onClose}
      style={{
        position: "fixed", inset: 0, zIndex: 200,
        background: "rgba(15,15,15,0.55)",
        backdropFilter: "blur(2px)",
        display: "flex", alignItems: "flex-start", justifyContent: "center",
        padding: "8vh 16px 16px",
        overflowY: "auto",
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: "100%", maxWidth: 520,
          background: "var(--card)",
          border: "1px solid var(--border)",
          borderRadius: 16,
          overflow: "hidden",
          boxShadow: "0 24px 64px rgba(0,0,0,0.35)",
        }}
      >
        {/* Header */}
        <div style={{
          display: "flex", alignItems: "center", gap: 10,
          padding: "16px 20px", borderBottom: "1px solid var(--border)",
        }}>
          <button
            type="button"
            onClick={onBack}
            aria-label="Back to your ideas"
            style={{
              display: "inline-flex", alignItems: "center", justifyContent: "center",
              width: 28, height: 28, borderRadius: 8, cursor: "pointer",
              background: "var(--bg)", border: "1px solid var(--border)", color: "var(--fg)",
            }}
          >
            <ChevronLeft size={15} />
          </button>
          <h2 id="iv-skip-title" style={{
            margin: 0, fontSize: 15, fontWeight: 700, color: "var(--fg)",
            letterSpacing: "-0.01em", flex: 1,
          }}>
            Create without validation
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            style={{
              display: "inline-flex", alignItems: "center", justifyContent: "center",
              width: 28, height: 28, borderRadius: 8, cursor: "pointer",
              background: "none", border: "none", color: "var(--muted-fg)",
            }}
          >
            <X size={16} />
          </button>
        </div>

        {/* What you give up */}
        <div style={{ padding: "18px 20px 6px" }}>
          <div style={{
            display: "flex", gap: 10, alignItems: "flex-start",
            padding: "12px 14px", borderRadius: 10,
            background: "rgba(255,122,0,0.07)",
            border: "1px solid rgba(255,122,0,0.22)",
          }}>
            <ShieldAlert size={15} style={{ color: ACCENT, marginTop: 1, flexShrink: 0 }} />
            <div style={{ fontSize: 12.5, color: "var(--fg)", lineHeight: 1.6 }}>
              <strong style={{ fontWeight: 700 }}>This project starts without a verdict.</strong>
              <ul style={{ margin: "7px 0 0", paddingLeft: 16, color: "var(--muted-fg)" }}>
                <li>Validation ends in <strong style={{ fontWeight: 600 }}>Build / Reconsider / Don&apos;t build</strong> with a score and a confidence level, across 30 sections. Nothing here tells you whether the idea is worth building.</li>
                <li>Features, phases and technical design read that report. Without it they work from the idea form alone.</li>
                <li><strong style={{ fontWeight: 600 }}>Research</strong> still feeds the build — its competitors and insights reach your architecture and prompts.</li>
                <li><strong style={{ fontWeight: 600 }}>Analysis</strong> covers market size, pricing and SWOT, but as a report on the side; the build generators don&apos;t read it.</li>
              </ul>
            </div>
          </div>
        </div>

        {/* Name */}
        <form onSubmit={create} style={{ padding: "14px 20px 4px" }}>
          <label htmlFor="iv-skip-name" style={{
            display: "block", fontSize: 12, fontWeight: 700,
            color: "var(--muted-fg)", marginBottom: 6,
            textTransform: "uppercase", letterSpacing: "0.06em",
          }}>
            Project name
          </label>
          <input
            id="iv-skip-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. UploadEze"
            maxLength={80}
            autoFocus
            style={{
              width: "100%", minWidth: 0, boxSizing: "border-box",
              padding: "10px 13px", borderRadius: 9,
              border: "1px solid var(--border)", background: "var(--bg)",
              color: "var(--fg)", fontSize: 14, outline: "none",
              fontFamily: "inherit",
            }}
          />
          <p style={{ margin: "8px 0 0", fontSize: 12, color: "var(--muted-fg)", lineHeight: 1.55 }}>
            Next you&apos;ll describe the idea itself — that&apos;s what everything in the project is generated from.
          </p>

          {err && (
            <div role="alert" style={{
              marginTop: 12, padding: "9px 12px", borderRadius: 9,
              background: "rgba(239,68,68,0.10)", border: "1px solid rgba(239,68,68,0.32)",
              color: "#ef4444", fontSize: 12.5, lineHeight: 1.5,
            }}>
              {err}
            </div>
          )}

          <div style={{
            display: "flex", alignItems: "center", justifyContent: "space-between",
            gap: 12, flexWrap: "wrap", margin: "18px -20px 0",
            padding: "14px 20px", borderTop: "1px solid var(--border)", background: "var(--bg)",
          }}>
            <button
              type="button"
              onClick={onBack}
              style={{
                background: "none", border: "none", padding: 0, cursor: "pointer",
                fontSize: 12.5, fontWeight: 600, color: "var(--muted-fg)",
                textDecoration: "underline", textUnderlineOffset: 3, fontFamily: "inherit",
              }}
            >
              Validate first instead
            </button>
            <button
              type="submit"
              disabled={!canSubmit}
              style={{
                display: "inline-flex", alignItems: "center", gap: 7,
                padding: "10px 18px", borderRadius: 999, border: "none",
                background: canSubmit ? ACCENT : "var(--border)",
                color: canSubmit ? "#fff" : "var(--muted-fg)",
                fontSize: 13, fontWeight: 700,
                cursor: canSubmit ? "pointer" : "not-allowed",
                fontFamily: "inherit",
              }}
            >
              {busy ? <Loader2 size={14} className="animate-spin" /> : <ArrowRight size={14} />}
              {busy ? "Creating…" : "Create project"}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
