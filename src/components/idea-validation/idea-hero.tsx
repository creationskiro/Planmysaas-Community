"use client"

/**
 * <IdeaHero />
 * ───────────────────────────────────────────────────────────────────────────
 * The dashboard's primary CTA when a workspace has no validated idea yet.
 *
 * UX flow (per docs/idea-validation/03-UX-FLOWS.md Flow A):
 *   1. User types an idea (>= 40 chars enables button)
 *   2. Click "Run Quick Check" → POST /api/ideas with rawInput
 *   3. Redirect to /app/ideas/[id]/intake to answer 5 follow-up questions
 *
 * Design notes:
 *   • Brand-colored border + soft glow makes this the visual focus
 *   • Skip link is intentionally subtle — discouraged but available
 *   • Min 40 chars enforced both client + server (intake.ts)
 *   • Auto-grows the textarea up to ~8 lines, scrolls beyond
 */

import { useRouter } from "next/navigation"
import { IdeaAttachments, type IdeaAttachment } from "@/components/shared/idea-attachments"
import { useState } from "react"
import Link from "next/link"
import { Sparkles, ArrowRight, Lightbulb, Loader2 } from "lucide-react"

const ACCENT = "#FF7A00"
const ACCENT_DARK = "#E86E00"
const RAW_INPUT_MIN = 40
// Keep in sync with RAW_INPUT_MAX_CHARS in lib/idea-validation/intake.ts.
const RAW_INPUT_MAX = 5000

interface Props {
  /** Unused in Community Edition (nothing is charged); kept for callers. */
  creditsAvailable?: number
  /** Optional skip target — defaults to ?skip=1 anchor on dashboard */
  skipHref?: string
  /**
   * Which kind of Idea to create. Defaults to "new" (greenfield SaaS).
   * "upgrade" is the existing-product v2/v3 path — the same hero textarea
   * is fine to capture the user's "why v2?" rationale; the conversational
   * intake step that follows will branch by kind (Stage G.6).
   */
  kind?: "new" | "upgrade"
  /**
   * Active workspace. Needed because attachments are uploaded straight from
   * here, and /api/nova/files scopes every file to a workspace rather than
   * inferring one. No workspace id, no attach control — the surface still
   * works, it just cannot take files.
   */
  workspaceId?: string | null
}

export function IdeaHero({ skipHref = "?skip=1", kind = "new", workspaceId = null }: Props) {
  const router = useRouter()
  const [text, setText] = useState("")
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [files, setFiles] = useState<IdeaAttachment[]>([])

  const trimmedLen = text.trim().length
  const canSubmit = trimmedLen >= RAW_INPUT_MIN && !submitting

  async function submit() {
    if (!canSubmit) return
    setError(null)
    setSubmitting(true)
    try {
      const res = await fetch("/api/ideas", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          rawInput: text.trim(),
          kind,
          // Ids only — the files already live in the workspace. The report
          // reads them back server-side rather than trusting anything the
          // browser says about their contents.
          attachmentIds: files.map(f => f.id),
        }),
      })
      const body = await res.json().catch(() => ({}))
      if (!res.ok) {
        setError(body?.error ?? "Couldn't save the idea — try again.")
        setSubmitting(false)
        return
      }
      // Idea created → off to the intake flow.
      router.push(`/app/ideas/${body.id}/intake`)
    } catch {
      setError("Network error — check your connection and try again.")
      setSubmitting(false)
    }
  }

  return (
    <div
      className="idea-hero-card"
      style={{
        marginTop: 18,
        padding: "32px 36px",
        borderRadius: 16,
        background: `linear-gradient(135deg, rgba(255,122,0,0.08), rgba(255,154,53,0.04))`,
        border: `1.5px solid rgba(255,122,0,0.28)`,
        boxShadow: `0 12px 36px -8px rgba(255,122,0,0.18)`,
        position: "relative",
        overflow: "hidden",
      }}
    >
      {/* Mobile responsive — desktop padding too generous for phones,
          h2 too big, and the bottom row (counter + button) overlapped
          on narrow screens. Founder flagged on 2026-06-14. */}
      <style>{`
        @media (max-width: 720px) {
          .idea-hero-card { padding: 20px 18px !important; border-radius: 14px !important; }
          .idea-hero-card h2 { font-size: 19px !important; line-height: 1.25 !important; }
          .idea-hero-card .idea-hero-subtitle { font-size: 13px !important; margin-bottom: 16px !important; }
          .idea-hero-card .idea-hero-actions {
            flex-direction: column;
            align-items: stretch !important;
            gap: 8px !important;
          }
          .idea-hero-card .idea-hero-actions > div:first-child {
            text-align: left;
          }
          .idea-hero-card .idea-hero-validate {
            width: 100% !important;
            justify-content: center !important;
          }
        }
      `}</style>
      {/* Subtle accent badge */}
      <div
        style={{
          display: "inline-flex",
          alignItems: "center",
          gap: 6,
          padding: "5px 11px",
          borderRadius: 99,
          background: `${ACCENT}15`,
          border: `1px solid ${ACCENT}40`,
          fontSize: 11,
          fontWeight: 700,
          color: ACCENT,
          letterSpacing: "0.06em",
          textTransform: "uppercase",
          marginBottom: 14,
        }}
      >
        <Sparkles style={{ width: 11, height: 11 }} />
        {kind === "upgrade"
          ? "Upgrade Mode · plan v2 from your current build"
          : "Start here · pro validation in 30–45 minutes"}
      </div>

      <h2
        style={{
          fontSize: 24,
          fontWeight: 700,
          color: "var(--fg)",
          letterSpacing: "-0.02em",
          marginBottom: 8,
          lineHeight: 1.2,
        }}
      >
        {kind === "upgrade"
          ? "Plan a v2 of your existing product"
          : "Validate your SaaS idea in 30–45 minutes"}
      </h2>
      <p
        className="idea-hero-subtitle"
        style={{
          fontSize: 14,
          color: "var(--muted-fg)",
          lineHeight: 1.55,
          marginBottom: 22,
          maxWidth: 580,
        }}
      >
        {kind === "upgrade"
          ? "Describe your current product and what v2 needs to do. In the next step you'll connect your GitHub repo so we can read your stack and propose an honest upgrade path — keep, deepen, drop, or rebuild."
          : "Describe what you're building — we'll generate the data consultancies charge $40k for: market sizing, competitor analysis, legal checks, validation experiments, and an honest verdict."}
      </p>

      <div
        style={{
          background: "var(--bg)",
          border: `1px solid var(--border)`,
          borderRadius: 12,
          padding: "4px 4px 4px 0",
          display: "flex",
          flexDirection: "column",
          gap: 4,
        }}
      >
        <textarea
          value={text}
          onChange={(e) => {
            const next = e.target.value
            // Surface a friendly note when paste/typing crosses the cap.
            // Without this the textarea silently truncates and the user
            // wonders why their long description got chopped.
            if (next.length > RAW_INPUT_MAX) {
              setError(`Trimmed to ${RAW_INPUT_MAX} chars — keep your idea to the core thesis; the report digs into details from there.`)
            }
            setText(next.slice(0, RAW_INPUT_MAX))
          }}
          onKeyDown={(e) => {
            if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
              e.preventDefault()
              submit()
            }
          }}
          placeholder={
            kind === "upgrade"
              ? "e.g. We run a Notion-style note app for product teams (Next.js + Postgres, ~2k MAUs). For v2 we want to add team-tier billing and AI block suggestions; the existing free-only flow is hurting retention. Open to a partial rewrite of the auth layer if it speeds this up..."
              : "e.g. An AI tool that helps freelance writers build a personal brand on LinkedIn by drafting 5 posts a week from their existing blog/podcast content..."
          }
          rows={4}
          disabled={submitting}
          style={{
            width: "100%",
            minHeight: 110,
            maxHeight: 260,
            padding: "14px 16px 8px",
            background: "transparent",
            border: "none",
            outline: "none",
            color: "var(--fg)",
            fontSize: 14.5,
            fontFamily: "inherit",
            lineHeight: 1.55,
            resize: "vertical",
          }}
        />

        {/* Attachments sit inside the composer, between the text and the
            action row, so they read as part of the same input rather than a
            separate step the founder might not connect to this idea. */}
        {workspaceId && (
          <div style={{ padding: "0 12px 4px" }}>
            <IdeaAttachments
              workspaceId={workspaceId}
              value={files}
              onChange={setFiles}
              disabled={submitting}
            />
          </div>
        )}

        <div
          className="idea-hero-actions"
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "6px 10px 6px 16px",
            borderTop: `1px solid var(--border)`,
            gap: 12,
          }}
        >
          <div
            style={{
              fontSize: 11,
              color: trimmedLen < RAW_INPUT_MIN ? "var(--muted-fg)" : "#22c55e",
              fontWeight: 500,
            }}
          >
            {trimmedLen < RAW_INPUT_MIN
              ? `${trimmedLen} / ${RAW_INPUT_MIN} chars min · don't worry about format`
              : `${trimmedLen} chars · ready to validate`}
          </div>
          <button
            type="button"
            onClick={submit}
            disabled={!canSubmit}
            className="idea-hero-validate"
            style={{
              // Outline pill — same visual language as the dashboard
              // "Generate All" / NovaButton outline (transparent fill,
              // brand-orange border at 32% opacity, brand-orange text).
              // Founder rule (2026-06-14): every button in the app reads
              // as this outline, never solid gradient.
              display: "inline-flex",
              alignItems: "center",
              gap: 7,
              padding: "10px 18px",
              borderRadius: 999,
              background: canSubmit
                ? "transparent"
                : "var(--muted)",
              color: canSubmit ? ACCENT : "var(--muted-fg)",
              border: canSubmit
                ? `1px solid rgba(255,122,0,0.32)`
                : "1px solid var(--border)",
              fontSize: 13,
              fontWeight: 600,
              cursor: canSubmit ? "pointer" : "not-allowed",
              transition: "background 0.18s ease, border-color 0.18s ease, transform 0.12s ease",
            }}
            onMouseEnter={(e) => {
              if (!canSubmit) return
              e.currentTarget.style.background = "rgba(255,122,0,0.12)"
              e.currentTarget.style.borderColor = "rgba(255,122,0,0.55)"
              e.currentTarget.style.transform = "translateY(-1px)"
            }}
            onMouseLeave={(e) => {
              if (!canSubmit) return
              e.currentTarget.style.background = "transparent"
              e.currentTarget.style.borderColor = "rgba(255,122,0,0.32)"
              e.currentTarget.style.transform = "translateY(0)"
            }}
          >
            {submitting ? (
              <>
                <Loader2
                  style={{
                    width: 13,
                    height: 13,
                    animation: "spin 1s linear infinite",
                  }}
                />
                Saving…
              </>
            ) : (
              <>
                <Lightbulb style={{ width: 13, height: 13 }} />
                Validate idea
                <ArrowRight style={{ width: 12, height: 12 }} />
              </>
            )}
          </button>
        </div>
      </div>

      {error && (
        <p
          style={{
            marginTop: 10,
            fontSize: 12,
            color: "#ef4444",
            fontWeight: 500,
          }}
        >
          {error}
        </p>
      )}

      <div
        style={{
          marginTop: 14,
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 16,
          flexWrap: "wrap",
        }}
      >
        <p style={{ fontSize: 11.5, color: "var(--muted-fg)", margin: 0 }}>
          {kind === "upgrade"
            ? <>Upgrade analysis runs <strong style={{ color: "var(--fg)" }}>5 sections</strong> in 15–25 minutes on your AI provider keys.</>
            : <>Validation runs <strong style={{ color: "var(--fg)" }}>30 sections</strong> in 30–45 minutes on your AI provider keys.</>}
          {" "}⌘+Enter to submit
        </p>
        <Link
          href={skipHref}
          style={{
            fontSize: 12,
            color: "var(--muted-fg)",
            textDecoration: "underline",
            opacity: 0.7,
          }}
        >
          skip for now
        </Link>
      </div>

      <style>{`@keyframes spin { to { transform: rotate(360deg) } }`}</style>
    </div>
  )
}
