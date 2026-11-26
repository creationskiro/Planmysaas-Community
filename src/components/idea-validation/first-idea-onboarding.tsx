"use client"

/**
 * <FirstIdeaOnboarding />
 * ───────────────────────────────────────────────────────────────────────────
 * Sprint 8.6 — first-time onboarding hint that renders ABOVE the IdeaHero
 * on a brand-new account (or a returning user who hasn't dismissed).
 *
 * Design choices:
 *   · Inline banner, not a modal — never blocks the textbox
 *   · Three numbered steps that mirror the actual user flow
 *   · localStorage-dismissed (key: `pms.firstIdeaOnboarding.dismissed.v1`)
 *   · No back-end state — so it shows once per device, not per account.
 *     That's intentional: a returning user on a new device gets a refresher.
 *   · Self-mounts: hidden until client-side hydration so SSR doesn't flash
 *     the banner for users who already dismissed it.
 *
 * Versioning: bump the localStorage key suffix when we materially change
 * the steps. Re-shows the banner once for everyone.
 */

import { useEffect, useState } from "react"
import { ArrowRight, Mail, MessageSquare, Sparkles, X } from "lucide-react"

const ACCENT      = "#FF7A00"
const ACCENT_DARK = "#E86E00"
const STORAGE_KEY = "pms.firstIdeaOnboarding.dismissed.v1"

export function FirstIdeaOnboarding() {
  // `null` = "haven't checked storage yet" — don't render anything.
  // false = should show. true = dismissed, hide.
  const [dismissed, setDismissed] = useState<boolean | null>(null)

  useEffect(() => {
    try {
      setDismissed(window.localStorage.getItem(STORAGE_KEY) === "1")
    } catch {
      // localStorage blocked (private mode, custom CSP). Show once per
      // tab — better to nudge than silently hide.
      setDismissed(false)
    }
  }, [])

  function dismiss() {
    setDismissed(true)
    try { window.localStorage.setItem(STORAGE_KEY, "1") } catch { /* see above */ }
  }

  if (dismissed !== false) return null

  return (
    <div
      role="region"
      aria-label="First-time onboarding"
      className="first-idea-card"
      style={{
        margin: "0 auto 16px",
        maxWidth: 720,
        padding: "16px 18px 14px",
        borderRadius: 14,
        background: `linear-gradient(135deg, rgba(255,122,0,0.08), rgba(255,154,53,0.03))`,
        border: `1px solid ${ACCENT}33`,
        position: "relative",
      }}
    >
      {/* Mobile responsive — desktop has 3 steps side-by-side via
          flex 1 1 200px, but on phones the steps stacked with awkward
          partial widths. Founder flagged on 2026-06-14. Below 720px
          steps go single-column full-width, title shrinks one notch,
          padding tightens. */}
      <style>{`
        @media (max-width: 720px) {
          .first-idea-card { padding: 14px 14px 12px !important; }
          .first-idea-card h3 { font-size: 14px !important; margin-bottom: 8px !important; }
          .first-idea-card .first-idea-steps {
            flex-direction: column;
            gap: 6px !important;
          }
          .first-idea-card .first-idea-steps > li {
            flex: 1 1 auto !important;
            min-width: 0 !important;
          }
          .first-idea-card .first-idea-footnote {
            font-size: 11px !important;
            line-height: 1.5 !important;
          }
        }
      `}</style>
      <button
        type="button"
        onClick={dismiss}
        aria-label="Dismiss onboarding"
        style={{
          position: "absolute",
          top: 10, right: 10,
          background: "transparent",
          border: "none",
          color: "var(--muted-fg)",
          cursor: "pointer",
          padding: 4,
          borderRadius: 6,
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <X size={14} />
      </button>

      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
        <Sparkles size={14} color={ACCENT_DARK} />
        <span
          style={{
            fontSize: 11,
            fontWeight: 700,
            color: ACCENT_DARK,
            letterSpacing: "0.06em",
            textTransform: "uppercase",
          }}
        >
          Welcome — here's how this works
        </span>
      </div>

      <h3 style={{ fontSize: 15, fontWeight: 700, color: "var(--fg)", marginBottom: 10, lineHeight: 1.4 }}>
        Validate your SaaS idea in 30–45 minutes.
      </h3>

      <ol
        className="first-idea-steps"
        style={{
          listStyle: "none",
          padding: 0,
          margin: "0 0 10px",
          display: "flex",
          gap: 10,
          flexWrap: "wrap",
        }}
      >
        <Step n={1} icon={MessageSquare} body="Paste your idea below — plain English, 40+ chars. No template." />
        <Step n={2} icon={ArrowRight}    body="Answer 3-5 follow-ups (only the ones we can't infer)." />
        <Step n={3} icon={Mail}          body="Watch sections stream in. Close the tab — we'll email you when done." />
      </ol>

      <p className="first-idea-footnote" style={{ fontSize: 11.5, color: "var(--muted-fg)", lineHeight: 1.5, margin: 0 }}>
        A Quick Check gives you a categorical verdict
        (Build Now / Pivot / Reconsider / Do Not Build), top strengths/risks,
        and a Monday-morning action — all from one paste.
      </p>
    </div>
  )
}

function Step({ n, icon: Icon, body }: { n: number; icon: React.ElementType; body: string }) {
  return (
    <li
      style={{
        flex: "1 1 200px",
        display: "flex",
        gap: 10,
        padding: "10px 12px",
        borderRadius: 10,
        background: "var(--card)",
        border: "1px solid var(--border)",
        alignItems: "flex-start",
      }}
    >
      <span
        style={{
          flexShrink: 0,
          width: 22, height: 22,
          borderRadius: 6,
          background: `${ACCENT}15`,
          color: ACCENT_DARK,
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          fontSize: 11,
          fontWeight: 800,
        }}
      >
        {n}
      </span>
      <div style={{ minWidth: 0 }}>
        <Icon size={12} color={ACCENT_DARK} style={{ marginBottom: 3 }} />
        <p style={{ fontSize: 12, color: "var(--fg)", lineHeight: 1.45, margin: 0 }}>{body}</p>
      </div>
    </li>
  )
}
