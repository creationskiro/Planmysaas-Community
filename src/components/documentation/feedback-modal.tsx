"use client"

import { useState } from "react"
import { X, ThumbsDown, Loader2 } from "lucide-react"

// Structured thumbs-down feedback. We capture a category + a detailed note
// (min 20 chars) so the team can actually act on it. The category is merged
// into ratingNote as a prefix so the existing column keeps everything.
const CATEGORIES = [
  { id: "inaccurate",     label: "Inaccurate / wrong facts" },
  { id: "incomplete",     label: "Missing sections or data" },
  { id: "generic",        label: "Too generic / AI-sounding" },
  { id: "visuals",        label: "Charts / tables wrong or missing" },
  { id: "tone",           label: "Wrong tone or voice" },
  { id: "formatting",     label: "Formatting / layout broken" },
  { id: "other",          label: "Something else" },
] as const

const MIN_CHARS = 20

export function FeedbackModal({
  onClose, onSubmit,
}: {
  onClose: () => void
  onSubmit: (note: string) => Promise<void>
}) {
  const [category, setCategory] = useState<string>("")
  const [note, setNote] = useState("")
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  const valid = category && note.trim().length >= MIN_CHARS

  const submit = async () => {
    if (!valid || busy) return
    setBusy(true); setErr(null)
    try {
      const catLabel = CATEGORIES.find((c) => c.id === category)?.label ?? category
      const body = `[${catLabel}] ${note.trim()}`
      await onSubmit(body)
      onClose()
    } catch (e: any) {
      setErr(e?.message ?? "Could not save — try again.")
    } finally {
      setBusy(false)
    }
  }

  return (
    <div
      onClick={onClose}
      style={{
        position: "fixed", inset: 0, background: "rgba(0,0,0,0.6)", zIndex: 100,
        display: "flex", alignItems: "center", justifyContent: "center", padding: 16,
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: "100%", maxWidth: 520, maxHeight: "92vh", overflow: "auto",
          background: "var(--card)", borderRadius: 14,
          boxShadow: "0 24px 60px rgba(0,0,0,0.35)",
          fontFamily: "'Inter', system-ui, sans-serif",
        }}
      >
        <div style={{ padding: "18px 20px", borderBottom: "1px solid var(--border)", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <div style={{ width: 32, height: 32, borderRadius: 8, background: "#ef444420", display: "flex", alignItems: "center", justifyContent: "center" }}>
              <ThumbsDown style={{ width: 15, height: 15, color: "#ef4444" }} />
            </div>
            <div>
              <p style={{ fontSize: 14, fontWeight: 800, color: "var(--fg)", letterSpacing: "-0.01em" }}>Help us improve this document</p>
              <p style={{ fontSize: 11, color: "var(--muted-fg)", marginTop: 1 }}>Tell us what went wrong — we review every note.</p>
            </div>
          </div>
          <button onClick={onClose} style={{ background: "none", border: "none", cursor: "pointer", color: "var(--muted-fg)", padding: 4 }}>
            <X style={{ width: 18, height: 18 }} />
          </button>
        </div>

        <div style={{ padding: "18px 20px" }}>
          {/* Category chips */}
          <p style={{ fontSize: 11, fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase", color: "var(--muted-fg)", marginBottom: 10 }}>
            What's the main issue? <span style={{ color: "#ef4444" }}>*</span>
          </p>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 18 }}>
            {CATEGORIES.map((c) => {
              const active = category === c.id
              return (
                <button
                  key={c.id}
                  onClick={() => setCategory(c.id)}
                  style={{
                    padding: "7px 12px", borderRadius: 7,
                    border: `1px solid ${active ? "#FF7A00" : "var(--border)"}`,
                    background: active ? "#FF7A0015" : "var(--card)",
                    color: active ? "#FF7A00" : "var(--fg)",
                    fontSize: 12, fontWeight: 600, cursor: "pointer",
                    fontFamily: "inherit",
                  }}
                >
                  {c.label}
                </button>
              )
            })}
          </div>

          {/* Detailed note */}
          <p style={{ fontSize: 11, fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase", color: "var(--muted-fg)", marginBottom: 8 }}>
            Details <span style={{ color: "#ef4444" }}>*</span> <span style={{ textTransform: "none", fontWeight: 500, color: "var(--muted-fg)", letterSpacing: 0 }}>(minimum {MIN_CHARS} characters)</span>
          </p>
          <textarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            rows={6}
            placeholder="Be specific — e.g. 'Pricing section invented $49 tier that I never described. Remove or mark TBD.' The more concrete, the faster we fix it."
            style={{
              width: "100%", padding: "12px 14px", borderRadius: 8,
              border: "1px solid var(--border)", background: "var(--bg)",
              color: "var(--fg)", fontSize: 13, lineHeight: 1.6,
              fontFamily: "inherit", resize: "vertical", outline: "none",
              minHeight: 120,
            }}
          />
          <div style={{ display: "flex", justifyContent: "space-between", marginTop: 6 }}>
            <span style={{ fontSize: 11, color: note.length >= MIN_CHARS ? "#16a34a" : "var(--muted-fg)" }}>
              {note.length} / {MIN_CHARS}+ chars
            </span>
            {err && <span style={{ fontSize: 11, color: "#ef4444" }}>{err}</span>}
          </div>
        </div>

        <div style={{ padding: "14px 20px", borderTop: "1px solid var(--border)", display: "flex", justifyContent: "flex-end", gap: 8 }}>
          <button
            onClick={onClose}
            style={{
              padding: "8px 14px", borderRadius: 7,
              border: "1px solid var(--border)", background: "var(--card)",
              color: "var(--fg)", fontSize: 12, fontWeight: 600, cursor: "pointer",
              fontFamily: "inherit",
            }}
          >
            Cancel
          </button>
          <button
            onClick={submit}
            disabled={!valid || busy}
            style={{
              padding: "8px 16px", borderRadius: 7, border: "none",
              background: valid ? "#ef4444" : "var(--muted)",
              color: valid ? "#fff" : "var(--muted-fg)",
              fontSize: 12, fontWeight: 700, cursor: valid ? "pointer" : "not-allowed",
              display: "flex", alignItems: "center", gap: 6,
              fontFamily: "inherit",
            }}
          >
            {busy && <Loader2 className="animate-spin" style={{ width: 13, height: 13 }} />}
            Submit feedback
          </button>
        </div>
      </div>
    </div>
  )
}
