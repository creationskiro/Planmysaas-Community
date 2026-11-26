"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { X, Sparkles, CheckCircle, Rocket } from "lucide-react"

/**
 * Slides in from the top-right when a fresh milestone is pending on the
 * server. Reads from /api/me/milestones (see that route for the eligibility
 * logic). Clicking the CTA or the X acknowledges it server-side so it
 * never fires again for the same milestone. Self-dismisses after 10s.
 *
 * Mount once at /app layout so every page shares the same single-flight
 * toast regardless of route. Keeps the toast out of the shell (respects
 * AppShell's internal scrolling).
 */
interface Milestone {
  key:        "first-project" | "first-research" | "first-export"
  title:      string
  body:       string
  ctaLabel:   string
  ctaHref:    string
}

export function MilestoneToast() {
  const [milestone, setMilestone] = useState<Milestone | null>(null)
  const [visible, setVisible]     = useState(false)

  useEffect(() => {
    fetch("/api/me/milestones")
      .then(r => r.ok ? r.json() : null)
      .then((data: { pending: Milestone | null } | null) => {
        if (data?.pending) {
          setMilestone(data.pending)
          setVisible(true)
        }
      })
      .catch(() => {})
  }, [])

  useEffect(() => {
    if (!visible) return
    const t = setTimeout(() => setVisible(false), 10_000)
    return () => clearTimeout(t)
  }, [visible])

  const ack = () => {
    if (!milestone) return
    setVisible(false)
    fetch("/api/me/milestones", {
      method:  "POST",
      headers: { "Content-Type": "application/json" },
      body:    JSON.stringify({ key: milestone.key }),
    }).catch(() => {})
  }

  if (!milestone || !visible) return null

  const Icon = milestone.key === "first-research" ? CheckCircle
             : milestone.key === "first-project"  ? Rocket
             : Sparkles

  return (
    <div
      role="status"
      aria-live="polite"
      style={{
        position: "fixed", top: 16, right: 16, zIndex: 150,
        width: 360, maxWidth: "calc(100vw - 32px)",
        background: "var(--card)", border: "1px solid var(--border)",
        borderRadius: 14,
        boxShadow: "0 20px 50px rgba(0,0,0,0.25)",
        padding: 16,
        display: "flex", gap: 12, alignItems: "flex-start",
        animation: "mt-slide-in 240ms cubic-bezier(.2,.9,.3,1.1)",
        fontFamily: "'Inter Tight', Inter, sans-serif",
      }}
    >
      <div style={{
        width: 36, height: 36, borderRadius: 10,
        background: "linear-gradient(135deg,#FF7A00,#FF9A35)",
        display: "flex", alignItems: "center", justifyContent: "center",
        flexShrink: 0,
      }}>
        <Icon style={{ width: 18, height: 18, color: "#fff" }} />
      </div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 13, fontWeight: 700, color: "var(--fg)" }}>{milestone.title}</div>
        <div style={{ fontSize: 12, color: "var(--muted-fg)", marginTop: 2, lineHeight: 1.45 }}>{milestone.body}</div>
        <div style={{ marginTop: 10 }}>
          <Link className="btn-std"
            href={milestone.ctaHref}
            onClick={ack}
            style={{
              display: "inline-block", padding: "7px 12px",
              fontSize: 12, fontWeight: 700,
              textDecoration: "none" }}
          >
            {milestone.ctaLabel} →
          </Link>
        </div>
      </div>
      <button
        aria-label="Dismiss"
        onClick={ack}
        style={{
          background: "transparent", border: "none", cursor: "pointer",
          color: "var(--muted-fg)", padding: 4, borderRadius: 6,
          display: "flex",
        }}
      >
        <X style={{ width: 14, height: 14 }} />
      </button>
      <style>{`
        @keyframes mt-slide-in {
          from { opacity: 0; transform: translateY(-12px) translateX(12px); }
          to   { opacity: 1; transform: translateY(0)     translateX(0); }
        }
      `}</style>
    </div>
  )
}
