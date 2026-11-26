"use client"

/**
 * <DepErrorBanner> — premium error surface for per-page generate failures.
 *
 * Sits below the page header on every generate-capable page. Renders
 * differently per error kind so users always know:
 *   - WHY it failed
 *   - WHAT to do next (deep-link CTA, not just text)
 *   - HOW to dismiss
 *
 * Designed for the billion-dollar-platform polish bar:
 *   - No raw error strings ever leak to the user
 *   - Missing-dep variant lists each upstream with a "Generate now →" link
 *     that navigates to that stage's page
 *   - Credits variant deep-links to /app/billing
 *   - Forbidden variant tells the user which role gates the action
 *   - Conflict variant explains "another run is in flight" without scaring
 *
 * Pairs with useGenerateStage() — drop the returned `error` here and
 * everything else is automatic.
 */

import Link from "next/link"
import { useParams } from "next/navigation"
import {
  AlertTriangle, ArrowRight, Coins, Lock, Loader2,
  RefreshCw, X, Sparkles, ChevronRight,
} from "lucide-react"
import type { GenerateError, MissingDep } from "@/hooks/use-generate-stage"

const A = "#FF7A00"

// Map our internal stage keys → the URL slug under /app/projects/[id]/.
const STAGE_TO_ROUTE: Record<string, string> = {
  research:           "research",
  analysis:           "analysis",
  product_definition: "idea",                 // product def lives on idea page (Improve flow) for now
  architecture:       "architecture",
  features:           "features",
  tech_design:        "technical-design",
  phases:             "phases",
  event_flows:        "event-flows",
  decisions:          "decisions",
  initiatives:        "initiatives",
  release_planning:   "release-planning",
  frontend_blueprint: "frontend-blueprint",
  prompts:            "prompts",
  documentation:      "documentation",
}

interface Props {
  error:        GenerateError | null
  onClearError: () => void
  /**
   * Optional callback the variant-specific CTA can fire — e.g. credits
   * variant calls this after the user comes back from /app/billing to
   * retry the generate. Most pages can omit.
   */
  onRetry?:     () => void
}

export function DepErrorBanner({ error, onClearError, onRetry }: Props) {
  const params    = useParams<{ id: string }>()
  const projectId = params?.id ?? ""

  if (!error) return null

  // ── Variant: missing upstream deps ──────────────────────────────────
  if (error.kind === "missing-deps" && error.missing && error.missing.length > 0) {
    return (
      <Frame
        accent={A}
        icon={<Sparkles style={{ width: 18, height: 18 }} />}
        title="Generate upstream stages first"
        subtitle={
          error.missing.length === 1
            ? `This page needs ${error.missing[0].label} before it can generate.`
            : `This page needs ${error.missing.length} upstream stages before it can generate.`
        }
        onClose={onClearError}
      >
        <div style={{ display: "flex", flexDirection: "column", gap: 6, marginTop: 10 }}>
          {error.missing.map((m: MissingDep, i) => {
            const route = STAGE_TO_ROUTE[m.stage]
            const href  = route && projectId ? `/app/projects/${projectId}/${route}` : null
            return (
              <div
                key={m.stage}
                style={{
                  display: "flex", alignItems: "center", gap: 10,
                  padding: "10px 12px", borderRadius: 8,
                  backgroundColor: "var(--card)",
                  border: "1px solid var(--border)",
                }}
              >
                <span style={{
                  width: 22, height: 22, borderRadius: "50%",
                  backgroundColor: `${A}15`, color: A,
                  display: "flex", alignItems: "center", justifyContent: "center",
                  fontSize: 11, fontWeight: 700, flexShrink: 0,
                }}>
                  {i + 1}
                </span>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <p style={{ margin: 0, fontSize: 13, fontWeight: 600, color: "var(--fg)" }}>
                    {m.label}
                  </p>
                  <p style={{ margin: "1px 0 0 0", fontSize: 11, color: "var(--muted-fg)" }}>
                    Required upstream — generates real context for this stage
                  </p>
                </div>
                {href ? (
                  <Link className="btn-std"
                    href={href}
                    style={{
                      display: "inline-flex", alignItems: "center", gap: 6,
                      padding: "6px 12px",
                      fontSize: 12, fontWeight: 600, textDecoration: "none",
                      whiteSpace: "nowrap" }}
                  >
                    Generate now <ArrowRight style={{ width: 12, height: 12 }} />
                  </Link>
                ) : (
                  <span style={{ fontSize: 11, color: "var(--muted-fg)" }}>—</span>
                )}
              </div>
            )
          })}
        </div>

        {error.missing.length > 1 && (
          <p style={{ marginTop: 12, fontSize: 11, color: "var(--muted-fg)", lineHeight: 1.5 }}>
            <ChevronRight style={{ width: 11, height: 11, display: "inline", verticalAlign: "middle" }} />
            Or click <b>Generate All</b> (sidebar or Overview) to run all stages in
            dependency order automatically (skips already-generated ones).
          </p>
        )}
      </Frame>
    )
  }

  // ── Variant: regeneration cap reached (a PLAN limit, NOT a credit shortage) ──
  // Distinct from "credits" so we never tell a user with a full balance to
  // "top up" — the fix is an upgrade (or waiting), not more credits.
  if (error.kind === "regen-limit") {
    return (
      <Frame
        accent="#8b5cf6"
        icon={<Sparkles style={{ width: 18, height: 18 }} />}
        title="Regeneration limit reached"
        subtitle={error.message}
        onClose={onClearError}
      >
        <Link className="btn-std"
          href="/app/billing"
          style={{
            display: "inline-flex", alignItems: "center", gap: 6,
            marginTop: 10,
            padding: "8px 14px",
            fontSize: 13, fontWeight: 600, textDecoration: "none" }}
        >
          Upgrade to Pro <ArrowRight style={{ width: 13, height: 13 }} />
        </Link>
      </Frame>
    )
  }

  // ── Variant: insufficient credits ───────────────────────────────────
  if (error.kind === "credits") {
    return (
      <Frame
        accent="#f59e0b"
        icon={<Coins style={{ width: 18, height: 18 }} />}
        title="Not enough credits"
        subtitle={error.message}
        onClose={onClearError}
      >
        <Link className="btn-std"
          href="/app/billing"
          style={{
            display: "inline-flex", alignItems: "center", gap: 6,
            marginTop: 10,
            padding: "8px 14px",
            fontSize: 13, fontWeight: 600, textDecoration: "none" }}
        >
          Top up credits <ArrowRight style={{ width: 13, height: 13 }} />
        </Link>
      </Frame>
    )
  }

  // ── Variant: role / permission denied ────────────────────────────────
  if (error.kind === "forbidden") {
    return (
      <Frame
        accent="#dc2626"
        icon={<Lock style={{ width: 18, height: 18 }} />}
        title="Permission required"
        subtitle={error.message}
        onClose={onClearError}
      >
        <p style={{ margin: "8px 0 0 0", fontSize: 12, color: "var(--muted-fg)", lineHeight: 1.5 }}>
          Ask the workspace owner to grant you the <b>canRunAI</b> capability,
          or switch to a project where you have editor access.
        </p>
      </Frame>
    )
  }

  // ── Variant: pipeline-lock conflict ──────────────────────────────────
  if (error.kind === "conflict") {
    return (
      <Frame
        accent="#3b82f6"
        icon={<Loader2 style={{ width: 18, height: 18, animation: "spin 1s linear infinite" }} />}
        title="Already running"
        subtitle={error.message}
        onClose={onClearError}
      >
        <p style={{ margin: "8px 0 0 0", fontSize: 12, color: "var(--muted-fg)", lineHeight: 1.5 }}>
          Wait for the current run to finish (typically 60-120 seconds), then retry.
          Track active tasks on the <Link href={projectId ? `/app/projects/${projectId}/tasks` : "#"} style={{ color: A, textDecoration: "underline" }}>Tasks page</Link>.
        </p>
        <style>{`@keyframes spin { from { transform: rotate(0deg) } to { transform: rotate(360deg) } }`}</style>
      </Frame>
    )
  }

  // ── Variant: validation / network / server (generic with retry) ─────
  return (
    <Frame
      accent="#dc2626"
      icon={<AlertTriangle style={{ width: 18, height: 18 }} />}
      title={error.kind === "network" ? "Connection problem" : "Generation failed"}
      subtitle={error.message}
      onClose={onClearError}
    >
      {onRetry && (
        <button className="btn-std"
          onClick={onRetry}
          style={{
            display: "inline-flex", alignItems: "center", gap: 6,
            marginTop: 10,
            padding: "8px 14px",
            fontSize: 13, fontWeight: 600 }}
        >
          <RefreshCw style={{ width: 13, height: 13 }} /> Try again
        </button>
      )}
    </Frame>
  )
}

// ─── Internal Frame ────────────────────────────────────────────────────

function Frame({
  accent, icon, title, subtitle, children, onClose,
}: {
  accent:   string
  icon:     React.ReactNode
  title:    string
  subtitle: string
  children?: React.ReactNode
  onClose:  () => void
}) {
  return (
    <div
      role="alert"
      style={{
        display: "flex", gap: 12, alignItems: "flex-start",
        padding: 14,
        borderRadius: 12,
        border: `1px solid ${accent}40`,
        backgroundColor: "var(--card)",
        // Subtle gradient — premium polish without the screaming-banner
        // anti-pattern. Tints the accent into the card surface.
        backgroundImage: `linear-gradient(135deg, ${accent}10 0%, transparent 60%)`,
        marginBottom: 16,
      }}
    >
      <div style={{
        width: 36, height: 36, borderRadius: 8, flexShrink: 0,
        backgroundColor: `${accent}18`, color: accent,
        display: "flex", alignItems: "center", justifyContent: "center",
      }}>
        {icon}
      </div>

      <div style={{ flex: 1, minWidth: 0 }}>
        <p style={{ margin: 0, fontSize: 14, fontWeight: 700, color: "var(--fg)" }}>{title}</p>
        <p style={{ margin: "2px 0 0 0", fontSize: 12, color: "var(--muted-fg)", lineHeight: 1.5 }}>{subtitle}</p>
        {children}
      </div>

      <button
        onClick={onClose}
        aria-label="Dismiss"
        style={{
          background: "transparent", border: "none",
          color: "var(--muted-fg)", cursor: "pointer",
          padding: 4, flexShrink: 0,
        }}
      >
        <X style={{ width: 14, height: 14 }} />
      </button>
    </div>
  )
}
