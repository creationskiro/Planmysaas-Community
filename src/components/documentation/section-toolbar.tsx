"use client"

import { useState, useEffect, useRef } from "react"
import { Pencil, MessageSquare, Sparkles, X, Save, Trash2, Send, Loader2, Check, Wand2 } from "lucide-react"

type Comment = {
  id: string
  content: string
  createdAt: string
  userId: string
  user?: { id: string; name: string | null; email: string; avatarUrl: string | null }
}

type ChatMessage = { role: "user" | "assistant"; content: string }

interface Props {
  projectId: string
  sectionId: string
  sectionTitle: string
  content: string
  onContentChange: (newContent: string, newTitle?: string) => void
  currentUserId?: string
}

const ACCENT = "#FF7A00"

export function SectionToolbar({
  projectId,
  sectionId,
  sectionTitle,
  content,
  onContentChange,
  currentUserId,
}: Props) {
  const [mode, setMode] = useState<null | "edit" | "comments" | "ai">(null)

  return (
    <>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center" }}>
        <ToolButton icon={Pencil}      label="Edit"     onClick={() => setMode("edit")} />
        <ToolButton icon={MessageSquare} label="Comments" onClick={() => setMode("comments")} />
        <ToolButton icon={Sparkles}    label="Improve with AI" accent onClick={() => setMode("ai")} />
      </div>

      {mode === "edit" && (
        <EditPanel
          projectId={projectId}
          sectionId={sectionId}
          initialTitle={sectionTitle}
          initialContent={content}
          onClose={() => setMode(null)}
          onSaved={(c, t) => { onContentChange(c, t); setMode(null) }}
        />
      )}

      {mode === "comments" && (
        <CommentsPanel
          projectId={projectId}
          sectionId={sectionId}
          sectionTitle={sectionTitle}
          currentUserId={currentUserId}
          onClose={() => setMode(null)}
        />
      )}

      {mode === "ai" && (
        <AIPanel
          projectId={projectId}
          sectionId={sectionId}
          sectionTitle={sectionTitle}
          currentContent={content}
          onClose={() => setMode(null)}
          onApplied={(newContent) => { onContentChange(newContent); setMode(null) }}
        />
      )}
    </>
  )
}

// ── Small button ─────────────────────────────────────────────────────────────
function ToolButton({
  icon: Icon, label, onClick, accent,
}: { icon: any; label: string; onClick: () => void; accent?: boolean }) {
  return (
    <button
      onClick={onClick}
      title={label}
      style={{
        display: "inline-flex", alignItems: "center", gap: 5,
        padding: "5px 9px", borderRadius: 7,
        border: `1px solid ${accent ? ACCENT : "var(--border)"}`,
        background: accent ? `${ACCENT}12` : "var(--card)",
        color: accent ? ACCENT : "var(--fg)",
        fontSize: 11, fontWeight: 600, cursor: "pointer",
        transition: "all 0.12s", whiteSpace: "nowrap",
      }}
    >
      <Icon style={{ width: 12, height: 12 }} />
      {label}
    </button>
  )
}

// ── Modal shell ──────────────────────────────────────────────────────────────
function Modal({ title, onClose, children, width = 640 }: { title: string; onClose: () => void; children: React.ReactNode; width?: number }) {
  useEffect(() => {
    const onEsc = (e: KeyboardEvent) => e.key === "Escape" && onClose()
    window.addEventListener("keydown", onEsc)
    return () => window.removeEventListener("keydown", onEsc)
  }, [onClose])

  return (
    <div
      onClick={onClose}
      style={{
        position: "fixed", inset: 0, zIndex: 1000,
        background: "rgba(0,0,0,0.5)",
        display: "flex", alignItems: "center", justifyContent: "center",
        padding: 20,
      }}
    >
      <div
        onClick={e => e.stopPropagation()}
        style={{
          width: "100%", maxWidth: width, maxHeight: "90vh",
          background: "var(--card)", border: "1px solid var(--border)",
          borderRadius: 12, display: "flex", flexDirection: "column",
          boxShadow: "0 20px 60px rgba(0,0,0,0.4)",
        }}
      >
        <div style={{
          padding: "14px 18px", borderBottom: "1px solid var(--border)",
          display: "flex", alignItems: "center", justifyContent: "space-between",
        }}>
          <h3 style={{ fontSize: 14, fontWeight: 700, color: "var(--fg)" }}>{title}</h3>
          <button onClick={onClose} style={{
            border: "none", background: "transparent", cursor: "pointer",
            color: "var(--muted-fg)", padding: 4, borderRadius: 4,
          }}>
            <X style={{ width: 16, height: 16 }} />
          </button>
        </div>
        <div style={{ flex: 1, overflow: "auto", padding: 18 }}>
          {children}
        </div>
      </div>
    </div>
  )
}

// ── Edit Panel ───────────────────────────────────────────────────────────────
function EditPanel({
  projectId, sectionId, initialTitle, initialContent, onClose, onSaved,
}: {
  projectId: string; sectionId: string; initialTitle: string; initialContent: string
  onClose: () => void
  onSaved: (content: string, title: string) => void
}) {
  const [title, setTitle] = useState(initialTitle)
  const [content, setContent] = useState(initialContent)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const save = async () => {
    setSaving(true); setError(null)
    try {
      const res = await fetch(`/api/projects/${projectId}/documentation/sections/${sectionId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title, content }),
      })
      if (!res.ok) throw new Error((await res.json()).error ?? "Save failed")
      onSaved(content, title)
    } catch (e: any) {
      setError(e.message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal title="Edit Section" onClose={onClose} width={780}>
      <label style={labelStyle}>Title</label>
      <input
        value={title}
        onChange={e => setTitle(e.target.value)}
        style={inputStyle}
      />
      <label style={{ ...labelStyle, marginTop: 14 }}>Content (markdown)</label>
      <textarea
        value={content}
        onChange={e => setContent(e.target.value)}
        rows={20}
        style={{ ...inputStyle, fontFamily: "'JetBrains Mono', ui-monospace, SFMono-Regular, monospace", fontSize: 12.5, resize: "vertical" }}
      />
      {error && <p style={{ color: "#dc2626", fontSize: 12, marginTop: 8 }}>{error}</p>}
      <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 14 }}>
        <button onClick={onClose} style={secondaryBtn}>Cancel</button>
        <button onClick={save} disabled={saving} style={primaryBtn}>
          {saving ? <Loader2 style={{ width: 12, height: 12 }} className="animate-spin" /> : <Save style={{ width: 12, height: 12 }} />}
          Save
        </button>
      </div>
    </Modal>
  )
}

// ── Comments Panel ───────────────────────────────────────────────────────────
function CommentsPanel({
  projectId, sectionId, sectionTitle, currentUserId, onClose,
}: {
  projectId: string; sectionId: string; sectionTitle: string; currentUserId?: string
  onClose: () => void
}) {
  const [comments, setComments] = useState<Comment[]>([])
  const [loading, setLoading] = useState(true)
  const [draft, setDraft] = useState("")
  const [posting, setPosting] = useState(false)

  useEffect(() => {
    fetch(`/api/projects/${projectId}/documentation/sections/${sectionId}/comments`)
      .then(r => r.json())
      .then(setComments)
      .finally(() => setLoading(false))
  }, [projectId, sectionId])

  const post = async () => {
    if (!draft.trim()) return
    setPosting(true)
    try {
      const res = await fetch(`/api/projects/${projectId}/documentation/sections/${sectionId}/comments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content: draft }),
      })
      const comment = await res.json()
      setComments(prev => [...prev, comment])
      setDraft("")
    } finally {
      setPosting(false)
    }
  }

  const remove = async (id: string) => {
    const res = await fetch(`/api/projects/${projectId}/documentation/sections/${sectionId}/comments/${id}`, { method: "DELETE" })
    if (res.ok) setComments(prev => prev.filter(c => c.id !== id))
  }

  return (
    <Modal title={`Comments — ${sectionTitle}`} onClose={onClose} width={560}>
      <div style={{ display: "flex", flexDirection: "column", gap: 10, marginBottom: 16 }}>
        {loading && <Loader2 style={{ width: 16, height: 16 }} className="animate-spin" />}
        {!loading && comments.length === 0 && (
          <p style={{ fontSize: 12, color: "var(--muted-fg)" }}>No comments yet.</p>
        )}
        {comments.map(c => (
          <div key={c.id} style={{
            padding: "10px 12px", borderRadius: 8, border: "1px solid var(--border)",
            background: "var(--bg)",
          }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 4 }}>
              <span style={{ fontSize: 11.5, fontWeight: 700, color: "var(--fg)" }}>
                {c.user?.name ?? c.user?.email ?? "User"}
              </span>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <span style={{ fontSize: 10.5, color: "var(--muted-fg)" }}>
                  {new Date(c.createdAt).toLocaleString()}
                </span>
                {c.userId === currentUserId && (
                  <button onClick={() => remove(c.id)} style={{
                    border: "none", background: "transparent", cursor: "pointer",
                    color: "var(--muted-fg)", padding: 2,
                  }} title="Delete">
                    <Trash2 style={{ width: 12, height: 12 }} />
                  </button>
                )}
              </div>
            </div>
            <p style={{ fontSize: 12.5, color: "var(--fg)", whiteSpace: "pre-wrap", lineHeight: 1.55 }}>{c.content}</p>
          </div>
        ))}
      </div>

      <div style={{ display: "flex", gap: 8 }}>
        <textarea
          value={draft}
          onChange={e => setDraft(e.target.value)}
          placeholder="Add a comment…"
          rows={2}
          style={{ ...inputStyle, flex: 1, resize: "vertical" }}
        />
        <button onClick={post} disabled={posting || !draft.trim()} style={{ ...primaryBtn, alignSelf: "flex-end" }}>
          {posting ? <Loader2 style={{ width: 12, height: 12 }} className="animate-spin" /> : <Send style={{ width: 12, height: 12 }} />}
        </button>
      </div>
    </Modal>
  )
}

// ── AI Chat Panel ────────────────────────────────────────────────────────────
function AIPanel({
  projectId, sectionId, sectionTitle, currentContent, onClose, onApplied,
}: {
  projectId: string; sectionId: string; sectionTitle: string; currentContent: string
  onClose: () => void
  onApplied: (newContent: string) => void
}) {
  const [messages, setMessages] = useState<ChatMessage[]>([
    { role: "assistant", content: "Hi — I'm Nova. Tell me what to improve, paste business details, or ask anything. When you're happy, hit Apply and I'll rewrite the section." },
  ])
  const [draft, setDraft] = useState("")
  const [sending, setSending] = useState(false)
  const [applying, setApplying] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [preview, setPreview] = useState<string | null>(null)
  const scrollRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight })
  }, [messages, preview])

  const send = async () => {
    if (!draft.trim()) return
    const userMsg: ChatMessage = { role: "user", content: draft.trim() }
    const next = [...messages, userMsg]
    setMessages(next)
    setDraft("")
    setSending(true); setError(null)
    try {
      const res = await fetch(`/api/projects/${projectId}/documentation/sections/${sectionId}/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: next, apply: false }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error ?? "AI failed")
      setMessages([...next, { role: "assistant", content: data.reply }])
    } catch (e: any) {
      setError(e.message)
    } finally {
      setSending(false)
    }
  }

  const apply = async () => {
    setApplying(true); setError(null)
    try {
      const res = await fetch(`/api/projects/${projectId}/documentation/sections/${sectionId}/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages, apply: true }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error ?? "Apply failed")
      setPreview(data.newContent)
    } catch (e: any) {
      setError(e.message)
    } finally {
      setApplying(false)
    }
  }

  const confirmApply = () => {
    if (preview) onApplied(preview)
  }

  return (
    <Modal title={`Improve with Nova — ${sectionTitle}`} onClose={onClose} width={720}>
      {/* Chat messages */}
      <div ref={scrollRef} style={{
        height: 400, overflowY: "auto",
        border: "1px solid var(--border)", borderRadius: 8,
        padding: 12, background: "var(--bg)", display: "flex", flexDirection: "column", gap: 8,
      }}>
        {messages.map((m, i) => (
          <div key={i} style={{
            alignSelf: m.role === "user" ? "flex-end" : "flex-start",
            maxWidth: "85%",
            padding: "8px 11px", borderRadius: 8,
            background: m.role === "user" ? ACCENT : "var(--card)",
            color: m.role === "user" ? "#fff" : "var(--fg)",
            border: m.role === "user" ? "none" : "1px solid var(--border)",
            fontSize: 12.5, lineHeight: 1.5, whiteSpace: "pre-wrap",
          }}>
            {m.content}
          </div>
        ))}
        {sending && (
          <div style={{ alignSelf: "flex-start", display: "flex", alignItems: "center", gap: 6, color: "var(--muted-fg)", fontSize: 11 }}>
            <Loader2 style={{ width: 12, height: 12 }} className="animate-spin" /> Nova is thinking…
          </div>
        )}

        {/* Preview inline in chat */}
        {preview && (
          <div style={{
            alignSelf: "stretch", marginTop: 6, padding: 12,
            border: `1px solid ${ACCENT}`, borderRadius: 8, background: `${ACCENT}08`,
          }}>
            <p style={{ fontSize: 11, fontWeight: 700, color: ACCENT, marginBottom: 6 }}>Proposed section content</p>
            <pre style={{ fontSize: 12, color: "var(--fg)", whiteSpace: "pre-wrap", fontFamily: "inherit", margin: 0, maxHeight: 220, overflow: "auto" }}>{preview}</pre>
            <div style={{ display: "flex", gap: 8, marginTop: 10, justifyContent: "flex-end" }}>
              <button onClick={() => setPreview(null)} style={secondaryBtn}>Discard</button>
              <button onClick={confirmApply} style={primaryBtn}>
                <Check style={{ width: 12, height: 12 }} /> Confirm &amp; Save
              </button>
            </div>
          </div>
        )}
      </div>

      {error && <p style={{ color: "#dc2626", fontSize: 12, marginTop: 8 }}>{error}</p>}

      {/* Input row */}
      <div style={{ display: "flex", gap: 8, marginTop: 10, alignItems: "flex-end" }}>
        <textarea
          value={draft}
          onChange={e => setDraft(e.target.value)}
          onKeyDown={e => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send() } }}
          placeholder="Message Nova…"
          rows={1}
          style={{ ...inputStyle, flex: 1, resize: "none", minHeight: 38 }}
        />
        <button onClick={send} disabled={sending || !draft.trim()} style={primaryBtn} title="Send (Enter)">
          {sending ? <Loader2 style={{ width: 12, height: 12 }} className="animate-spin" /> : <Send style={{ width: 12, height: 12 }} />}
        </button>
        <button
          onClick={apply}
          disabled={applying || messages.length < 2}
          style={{ ...primaryBtn, background: "#16a34a", borderColor: "#16a34a" }}
          title="Rewrite the section based on the conversation"
        >
          {applying ? <Loader2 style={{ width: 12, height: 12 }} className="animate-spin" /> : <Wand2 style={{ width: 12, height: 12 }} />}
          Apply
        </button>
      </div>
    </Modal>
  )
}

// ── Shared styles ────────────────────────────────────────────────────────────
const labelStyle: React.CSSProperties = {
  display: "block", fontSize: 11, fontWeight: 700,
  color: "var(--muted-fg)", textTransform: "uppercase", letterSpacing: "0.05em",
  marginBottom: 6,
}
const inputStyle: React.CSSProperties = {
  width: "100%", padding: "8px 10px",
  fontSize: 13, color: "var(--fg)",
  background: "var(--bg)", border: "1px solid var(--border)", borderRadius: 7,
  outline: "none", fontFamily: "inherit",
}
const primaryBtn: React.CSSProperties = {
  display: "inline-flex", alignItems: "center", gap: 6,
  padding: "7px 12px", borderRadius: 7,
  border: `1px solid ${ACCENT}`, background: ACCENT, color: "#fff",
  fontSize: 12, fontWeight: 600, cursor: "pointer",
}
const secondaryBtn: React.CSSProperties = {
  display: "inline-flex", alignItems: "center", gap: 6,
  padding: "7px 12px", borderRadius: 7,
  border: "1px solid var(--border)", background: "var(--card)", color: "var(--fg)",
  fontSize: 12, fontWeight: 600, cursor: "pointer",
}
