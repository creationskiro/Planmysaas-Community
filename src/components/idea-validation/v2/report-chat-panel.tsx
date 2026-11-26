"use client"

/**
 * ReportChatPanel — report-level "discuss" (discuss-mode Phase 2).
 * A floating launcher + slide-in chat where the founder asks questions about
 * THIS validation report; answers are grounded in the report data server-side
 * (POST /api/ideas/[id]/chat). Non-streaming v1. The "improve" half lives on
 * each section page ("Refine this section").
 */

import { useState, useRef, useEffect, useCallback } from "react"
import { Sparkles, X, Send, Loader2 } from "lucide-react"

const ACCENT = "#FF7A00"

interface Msg { role: "user" | "assistant"; content: string }

const STARTERS = [
  "What's the single biggest risk here?",
  "Is the market big enough to matter?",
  "What should I validate first this week?",
  "Why did it get this verdict?",
]

// Controlled by the report (opened from the main header + each section header,
// not a floating button — that overlapped the feedback widget bottom-right).
export function ReportChatPanel({ ideaId, open, onClose }: { ideaId: string; open: boolean; onClose: () => void }) {
  const [messages, setMsgs]   = useState<Msg[]>([])
  const [input, setInput]     = useState("")
  const [loading, setLoading] = useState(false)
  const [err, setErr]         = useState<string | null>(null)
  const scrollRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" })
  }, [messages, loading])

  const send = useCallback(async (text: string) => {
    const q = text.trim()
    if (!q || loading) return
    setErr(null)
    const next = [...messages, { role: "user" as const, content: q }]
    setMsgs(next)
    setInput("")
    setLoading(true)
    try {
      const res = await fetch(`/api/ideas/${ideaId}/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: next }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        setErr(data?.error ?? `Something went wrong (HTTP ${res.status}).`)
        setLoading(false)
        return
      }
      setMsgs((m) => [...m, { role: "assistant", content: data.message ?? "" }])
    } catch {
      setErr("Network error. Try again.")
    } finally {
      setLoading(false)
    }
  }, [ideaId, messages, loading])

  if (!open) return null

  return (
    <div
      style={{
        position: "fixed", bottom: 0, right: 0, zIndex: 55,
        width: "min(420px, 100vw)", height: "min(640px, 100vh)",
        margin: 16, borderRadius: 16, overflow: "hidden",
        display: "flex", flexDirection: "column",
        background: "var(--card)", border: "1px solid var(--border)",
        boxShadow: "0 24px 60px -12px rgba(0,0,0,0.45)",
      }}
      role="dialog" aria-label="Report chat"
    >
      {/* Header */}
      <div style={{
        display: "flex", alignItems: "center", gap: 10, padding: "13px 16px",
        borderBottom: "1px solid var(--border)",
        background: `linear-gradient(135deg, ${ACCENT}12, transparent)`,
      }}>
        <span style={{ width: 30, height: 30, borderRadius: 8, background: `${ACCENT}1A`, border: `1px solid ${ACCENT}40`, color: ACCENT, display: "inline-flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
          <Sparkles style={{ width: 15, height: 15 }} />
        </span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 13.5, fontWeight: 700, color: "var(--fg)" }}>Ask about this report</div>
          <div style={{ fontSize: 11, color: "var(--muted-fg)" }}>Answers from your validation data</div>
        </div>
        <button onClick={onClose} aria-label="Close" style={{ border: "none", background: "transparent", color: "var(--muted-fg)", cursor: "pointer", padding: 4, flexShrink: 0 }}>
          <X style={{ width: 16, height: 16 }} />
        </button>
      </div>

      {/* Messages */}
      <div ref={scrollRef} style={{ flex: 1, overflowY: "auto", padding: "14px 16px", display: "flex", flexDirection: "column", gap: 12 }}>
        {messages.length === 0 && (
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <p style={{ fontSize: 13, color: "var(--muted-fg)", margin: "2px 0 6px", lineHeight: 1.5 }}>
              Ask anything about your validation — risks, market, next steps, or why it scored the way it did.
            </p>
            {STARTERS.map((s) => (
              <button
                key={s}
                onClick={() => send(s)}
                style={{
                  textAlign: "left", fontSize: 12.5, color: "var(--fg)", cursor: "pointer",
                  padding: "9px 12px", borderRadius: 10, border: "1px solid var(--border)",
                  background: "var(--bg)", transition: "border-color 0.15s",
                }}
                onMouseEnter={(e) => { e.currentTarget.style.borderColor = `${ACCENT}55` }}
                onMouseLeave={(e) => { e.currentTarget.style.borderColor = "var(--border)" }}
              >
                {s}
              </button>
            ))}
          </div>
        )}
        {messages.map((m, i) => (
          <div key={i} style={{ display: "flex", justifyContent: m.role === "user" ? "flex-end" : "flex-start" }}>
            <div style={{
              maxWidth: "88%", fontSize: 13, lineHeight: 1.55, whiteSpace: "pre-wrap", wordBreak: "break-word",
              padding: "9px 13px", borderRadius: 12,
              background: m.role === "user" ? ACCENT : "var(--bg)",
              color: m.role === "user" ? "#fff" : "var(--fg)",
              border: m.role === "user" ? "none" : "1px solid var(--border)",
            }}>
              {m.content}
            </div>
          </div>
        ))}
        {loading && (
          <div style={{ display: "flex", justifyContent: "flex-start" }}>
            <div style={{ display: "inline-flex", alignItems: "center", gap: 7, fontSize: 12.5, color: "var(--muted-fg)", padding: "9px 13px", borderRadius: 12, border: "1px solid var(--border)", background: "var(--bg)" }}>
              <Loader2 style={{ width: 13, height: 13 }} className="animate-spin" /> Thinking…
            </div>
          </div>
        )}
        {err && <p style={{ fontSize: 12, color: "#e07a7a", margin: 0 }}>{err}</p>}
      </div>

      {/* Composer */}
      <div style={{ borderTop: "1px solid var(--border)", padding: "10px 12px", display: "flex", gap: 8, alignItems: "flex-end" }}>
        <textarea
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(input) } }}
          placeholder="Ask about your report…"
          rows={1}
          disabled={loading}
          style={{
            flex: 1, resize: "none", maxHeight: 120, minHeight: 38,
            padding: "9px 12px", borderRadius: 10,
            background: "var(--bg)", border: "1px solid var(--border)", color: "var(--fg)",
            fontSize: 13, fontFamily: "inherit", outline: "none", lineHeight: 1.4,
          }}
        />
        <button className="btn-std"
          onClick={() => send(input)}
          disabled={loading || input.trim().length === 0}
          aria-label="Send"
          style={{
            flexShrink: 0, width: 38, height: 38,
            display: "inline-flex", alignItems: "center", justifyContent: "center" }}
        >
          <Send style={{ width: 15, height: 15 }} />
        </button>
      </div>
    </div>
  )
}
