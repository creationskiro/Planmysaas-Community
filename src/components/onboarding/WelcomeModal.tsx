"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { X, Sparkles, ArrowRight, LayoutGrid } from "lucide-react"

// Real, fully-generated demo surfaces shown to new users so they instantly see
// what the platform produces (social proof). Each card is hidden until its URL
// is set. Report = a public /r/[token] validation report; Project = a public
// /plan/[slug] build page (score + features + phases).
const DEMO_URL   = process.env.NEXT_PUBLIC_DEMO_REPORT_URL || ""
const DEMO_SCORE = process.env.NEXT_PUBLIC_DEMO_REPORT_SCORE || "38"
const DEMO_LABEL = process.env.NEXT_PUBLIC_DEMO_REPORT_LABEL || "UploadEze — a Chrome extension"
const DEMO_PROJECT_URL   = process.env.NEXT_PUBLIC_DEMO_PROJECT_URL || ""
const DEMO_PROJECT_LABEL = process.env.NEXT_PUBLIC_DEMO_PROJECT_LABEL || "UploadEze — build plan"

interface Props {
  userName?: string | null
  /** Kept for backwards-compat with callers that still pass it; ignored. */
  variant?: "dashboard" | "project"
  /** Kept for backwards-compat with callers that still pass it; ignored. */
  projectId?: string
}

/**
 * Premium one-shot welcome modal shown on first /app entry.
 *
 * 2026-06-03 rewrite — the 2-step onboarding wizard was retired and this
 * popup is now the only first-visit surface a new user sees. The job is
 * simple: tell them their 100 free credits are stamped and step out of
 * the way. Trust the user to navigate; no forced 3-step tour.
 *
 * Visibility contract:
 *   1. Parent page (app/layout.tsx) passes `userName` only when the
 *      server says `welcomeShownAt == null`. We do nothing otherwise.
 *   2. On mount we show + immediately POST to
 *      /api/onboarding/welcome-seen so a refresh doesn't re-fire it.
 *   3. Dismiss is purely local — server-side dedup is already done.
 */
export function WelcomeModal({ userName }: Props) {
  const [open, setOpen] = useState(true)

  useEffect(() => {
    // Fire-and-forget — modal UX must not wait on the flag write. A failed
    // write simply means the modal shows once more on next mount; not fatal.
    fetch("/api/onboarding/welcome-seen", { method: "POST" }).catch(() => {})
  }, [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false) }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [])

  if (!open) return null

  const firstName = (userName ?? "").split(" ")[0] || "there"

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="welcome-title"
      style={{
        position: "fixed", inset: 0, zIndex: 200,
        background: "rgba(0,0,0,0.55)", backdropFilter: "blur(8px)",
        display: "flex", alignItems: "center", justifyContent: "center",
        padding: 20, animation: "welcome-fade-in 220ms ease-out",
      }}
      onClick={() => setOpen(false)}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: "100%", maxWidth: 520,
          background: "var(--card)", border: "1px solid var(--border)",
          borderRadius: 20, padding: 36,
          boxShadow: "0 30px 90px rgba(0,0,0,0.4)",
          animation: "welcome-lift-in 280ms cubic-bezier(.2,.9,.3,1.1)",
        }}
      >
        <button
          aria-label="Close welcome"
          onClick={() => setOpen(false)}
          style={{
            position: "absolute", top: 16, right: 16,
            background: "transparent", border: "none", cursor: "pointer",
            color: "var(--muted-fg)", padding: 6, borderRadius: 6,
            display: "flex",
          }}
        >
          <X style={{ width: 16, height: 16 }} />
        </button>

        <div style={{
          width: 52, height: 52, borderRadius: 14,
          background: "linear-gradient(135deg,#FF7A00,#FF9A35)",
          display: "flex", alignItems: "center", justifyContent: "center",
          boxShadow: "0 8px 24px rgba(255,122,0,0.35)",
          marginBottom: 22,
        }}>
          <Sparkles style={{ width: 24, height: 24, color: "#fff" }} />
        </div>

        <h2 id="welcome-title" style={{
          fontSize: 22, fontWeight: 700, color: "var(--fg)",
          letterSpacing: "-0.02em", marginBottom: 10,
          fontFamily: "'Inter Tight', Inter, sans-serif",
        }}>
          Welcome, {firstName}.
        </h2>

        <p style={{
          fontSize: 13.5, lineHeight: 1.6, color: "var(--muted-fg)",
          marginBottom: DEMO_URL ? 16 : 24,
        }}>
          Your workspace is ready. Validate an idea, run research, or scaffold a
          project — every AI step runs on the provider keys set for this install.
        </p>

        {/* Sample-report preview card — a real, fully-generated validation report
            so a brand-new user sees exactly what they'll get. Hidden until a
            public demo URL is configured (NEXT_PUBLIC_DEMO_REPORT_URL). */}
        {DEMO_URL && (
          <a
            href={DEMO_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="welcome-demo"
            style={{
              display: "flex", alignItems: "center", gap: 14,
              padding: "13px 15px", marginBottom: DEMO_PROJECT_URL ? 10 : 22,
              background: "var(--bg)", border: "1px solid var(--border)",
              borderRadius: 14, textDecoration: "none",
              transition: "border-color 0.18s ease, transform 0.12s ease",
            }}
          >
            <div style={{
              width: 48, height: 48, borderRadius: "50%", flexShrink: 0,
              background: "rgba(255,122,0,0.10)", border: "2px solid rgba(255,122,0,0.35)",
              display: "flex", alignItems: "center", justifyContent: "center",
            }}>
              <span style={{ fontSize: 17, fontWeight: 800, color: "#FF7A00" }}>{DEMO_SCORE}</span>
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 10.5, fontWeight: 700, letterSpacing: "0.06em", textTransform: "uppercase", color: "var(--muted-fg)", marginBottom: 3 }}>
                See a real report
              </div>
              <div style={{ fontSize: 13.5, fontWeight: 700, color: "var(--fg)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                {DEMO_LABEL}
              </div>
              <div style={{ fontSize: 11.5, color: "var(--muted-fg)", marginTop: 2 }}>
                A full validation — tap to view what you&apos;ll get
              </div>
            </div>
            <ArrowRight style={{ width: 16, height: 16, color: "var(--muted-fg)", flexShrink: 0 }} />
          </a>
        )}

        {/* Second demo card — the built PROJECT (public /plan/[slug]): score +
            feature count + phases. Completes the story: validation → build. */}
        {DEMO_PROJECT_URL && (
          <a
            href={DEMO_PROJECT_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="welcome-demo"
            style={{
              display: "flex", alignItems: "center", gap: 14,
              padding: "13px 15px", marginBottom: 22,
              background: "var(--bg)", border: "1px solid var(--border)",
              borderRadius: 14, textDecoration: "none",
              transition: "border-color 0.18s ease, transform 0.12s ease",
            }}
          >
            <div style={{
              width: 48, height: 48, borderRadius: "50%", flexShrink: 0,
              background: "rgba(255,122,0,0.10)", border: "2px solid rgba(255,122,0,0.35)",
              display: "flex", alignItems: "center", justifyContent: "center",
            }}>
              <LayoutGrid style={{ width: 20, height: 20, color: "#FF7A00" }} />
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 10.5, fontWeight: 700, letterSpacing: "0.06em", textTransform: "uppercase", color: "var(--muted-fg)", marginBottom: 3 }}>
                And the built plan
              </div>
              <div style={{ fontSize: 13.5, fontWeight: 700, color: "var(--fg)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                {DEMO_PROJECT_LABEL}
              </div>
              <div style={{ fontSize: 11.5, color: "var(--muted-fg)", marginTop: 2 }}>
                Architecture, features &amp; phases — tap to view
              </div>
            </div>
            <ArrowRight style={{ width: 16, height: 16, color: "var(--muted-fg)", flexShrink: 0 }} />
          </a>
        )}

        <div style={{ display: "flex", gap: 10 }}>
          {/* Outline pill matching the dashboard "Generate All" / NovaButton
              outline convention — transparent fill, 1px brand-orange border
              at 32% opacity, brand-orange text. Founder explicit rule
              (2026-06-14): every button in the app reads as this outline
              style; no solid gradient fills anywhere. */}
          <Link
            href="/app/dashboard"
            onClick={() => setOpen(false)}
            className="welcome-cta"
            style={{
              flex: 1,
              padding: "12px 18px", borderRadius: 999,
              background: "transparent",
              border: "1px solid rgba(255,122,0,0.32)",
              color: "#FF7A00", fontSize: 13, fontWeight: 600,
              textDecoration: "none", textAlign: "center",
              transition: "background 0.18s ease, border-color 0.18s ease, transform 0.12s ease",
            }}
          >
            Explore
          </Link>
        </div>
        <style>{`
          .welcome-cta:hover {
            background: rgba(255,122,0,0.12) !important;
            border-color: rgba(255,122,0,0.55) !important;
            transform: translateY(-1px);
          }
          .welcome-cta:active {
            transform: translateY(0);
          }
          .welcome-demo:hover {
            border-color: rgba(255,122,0,0.5) !important;
            transform: translateY(-1px);
          }
        `}</style>
      </div>

      <style>{`
        @keyframes welcome-fade-in { from { opacity: 0 } to { opacity: 1 } }
        @keyframes welcome-lift-in {
          from { opacity: 0; transform: translateY(18px) scale(0.97) }
          to   { opacity: 1; transform: translateY(0)    scale(1) }
        }
      `}</style>
    </div>
  )
}
