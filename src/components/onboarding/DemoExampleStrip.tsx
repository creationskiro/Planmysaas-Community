"use client"

/**
 * <DemoExampleStrip> — a "See a live example" section shown to EVERY user on
 * the dashboard, ideas list, and projects list.
 *
 * The founder's ask (2026-08): a brand-new (or returning) user should be able
 * to see a real, fully-generated idea + build plan without spending a single
 * credit — so they know exactly what the platform produces before they start.
 * The showcase is UploadEze (a shipped Chrome extension), surfaced as two
 * cards, each clearly stamped "Demo" so it never reads as the user's own work.
 *
 * Fully config-driven — reuses the same public demo URLs the welcome modal
 * uses (NEXT_PUBLIC_DEMO_REPORT_URL / NEXT_PUBLIC_DEMO_PROJECT_URL). If NEITHER
 * is configured the whole strip renders nothing, so it's safe to mount
 * unconditionally on every surface.
 *
 * Cards link to the PUBLIC surfaces (/r/[token] report, /plan/[slug] project),
 * open in a new tab, so they work for any user regardless of workspace — no DB
 * row is injected into anyone's account.
 *
 *   NEXT_PUBLIC_* are BUILD-TIME. Setting them needs a Coolify REDEPLOY,
 *   not just a restart.
 */

import { ArrowUpRight, LayoutGrid } from "lucide-react"

const ACCENT = "#FF7A00"

const REPORT_URL   = process.env.NEXT_PUBLIC_DEMO_REPORT_URL || ""
const REPORT_SCORE = process.env.NEXT_PUBLIC_DEMO_REPORT_SCORE || "38"
const REPORT_LABEL = process.env.NEXT_PUBLIC_DEMO_REPORT_LABEL || "UploadEze — a Chrome extension"
const PROJECT_URL   = process.env.NEXT_PUBLIC_DEMO_PROJECT_URL || ""
const PROJECT_LABEL = process.env.NEXT_PUBLIC_DEMO_PROJECT_LABEL || "UploadEze — build plan"

interface Props {
  /** Slightly tightens vertical margins when the host page is dense. */
  compact?: boolean
}

function DemoBadge() {
  return (
    <span
      style={{
        display: "inline-flex", alignItems: "center", gap: 4,
        padding: "2px 8px", borderRadius: 99,
        background: `${ACCENT}18`, border: `1px solid ${ACCENT}40`,
        color: ACCENT, fontSize: 10, fontWeight: 700,
        textTransform: "uppercase", letterSpacing: "0.06em",
        flexShrink: 0,
      }}
    >
      Demo
    </span>
  )
}

export function DemoExampleStrip({ compact = false }: Props) {
  // Nothing configured → render nothing (safe to mount everywhere).
  if (!REPORT_URL && !PROJECT_URL) return null

  return (
    <section
      aria-label="Live example"
      style={{ margin: compact ? "0 0 16px" : "4px 0 20px" }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 10 }}>
        <h2 style={{
          fontSize: 11, fontWeight: 700, textTransform: "uppercase",
          letterSpacing: "0.08em", color: "var(--muted-fg)", margin: 0,
        }}>
          See a live example
        </h2>
        <span style={{ fontSize: 11, color: "var(--muted-fg)", opacity: 0.7 }}>
          — opens in a new tab
        </span>
      </div>

      <div className="demo-strip-grid" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
        {/* ── Card: validation report ── */}
        {REPORT_URL && (
          <a
            href={REPORT_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="demo-strip-card"
            style={{
              display: "flex", alignItems: "center", gap: 13,
              padding: "14px 16px", textDecoration: "none",
              background: "var(--card)", border: "1px solid var(--border)",
              borderRadius: 12, position: "relative",
              transition: "border-color 0.18s ease, transform 0.12s ease",
            }}
          >
            <div style={{
              width: 44, height: 44, borderRadius: "50%", flexShrink: 0,
              background: `${ACCENT}1A`, border: `2px solid ${ACCENT}59`,
              display: "flex", alignItems: "center", justifyContent: "center",
            }}>
              <span style={{ fontSize: 16, fontWeight: 800, color: ACCENT, fontVariantNumeric: "tabular-nums" }}>
                {REPORT_SCORE}
              </span>
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 3 }}>
                <span style={{ fontSize: 10, fontWeight: 700, letterSpacing: "0.06em", textTransform: "uppercase", color: "var(--muted-fg)" }}>
                  Validation report
                </span>
                <DemoBadge />
              </div>
              <div style={{ fontSize: 13.5, fontWeight: 700, color: "var(--fg)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                {REPORT_LABEL}
              </div>
              <div style={{ fontSize: 11.5, color: "var(--muted-fg)", marginTop: 1 }}>
                A full idea validation — see what you&apos;ll get
              </div>
            </div>
            <ArrowUpRight style={{ width: 16, height: 16, color: "var(--muted-fg)", flexShrink: 0 }} />
          </a>
        )}

        {/* ── Card: build plan / project ── */}
        {PROJECT_URL && (
          <a
            href={PROJECT_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="demo-strip-card"
            style={{
              display: "flex", alignItems: "center", gap: 13,
              padding: "14px 16px", textDecoration: "none",
              background: "var(--card)", border: "1px solid var(--border)",
              borderRadius: 12, position: "relative",
              transition: "border-color 0.18s ease, transform 0.12s ease",
            }}
          >
            <div style={{
              width: 44, height: 44, borderRadius: "50%", flexShrink: 0,
              background: `${ACCENT}1A`, border: `2px solid ${ACCENT}59`,
              display: "flex", alignItems: "center", justifyContent: "center",
            }}>
              <LayoutGrid style={{ width: 19, height: 19, color: ACCENT }} />
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 3 }}>
                <span style={{ fontSize: 10, fontWeight: 700, letterSpacing: "0.06em", textTransform: "uppercase", color: "var(--muted-fg)" }}>
                  Build plan
                </span>
                <DemoBadge />
              </div>
              <div style={{ fontSize: 13.5, fontWeight: 700, color: "var(--fg)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                {PROJECT_LABEL}
              </div>
              <div style={{ fontSize: 11.5, color: "var(--muted-fg)", marginTop: 1 }}>
                Architecture, features &amp; phases — tap to view
              </div>
            </div>
            <ArrowUpRight style={{ width: 16, height: 16, color: "var(--muted-fg)", flexShrink: 0 }} />
          </a>
        )}
      </div>

      <style>{`
        .demo-strip-card:hover {
          border-color: ${ACCENT}80 !important;
          transform: translateY(-1px);
        }
        @media (max-width: 720px) {
          .demo-strip-grid { grid-template-columns: 1fr !important; }
        }
      `}</style>
    </section>
  )
}
